// The admin dashboard's data (owner request 2026-11-15), each part read on its own so one failure
// leaves the others: the orders of the last 30 days (lib/revenue/queries.ts, cached an hour, the
// same entry /admin/revenue's default range reads), the clicks and searches per period, the
// Telegram posts for the calendar, the queue's size, and the SEO pages' state. Server-only.
import "server-only";
import { listCandidates, postedTelegramPosts, queuedTelegramPosts } from "@/lib/agents/store";
import type { Candidate } from "@/lib/agents/store";
import { hotTitle } from "@/lib/product-title";
import { loadRevenue, type OrdersError } from "@/lib/revenue/queries";
import { addDays, israelToday, rangeInstants } from "@/lib/revenue/range";
import { listAllSeoPages, listSnapshotStatuses } from "@/lib/seo/queries";
import { serviceClient } from "@/lib/supabase/server";
import type { UsdIlsRate } from "@/lib/fx/boi";
import { isoToIsraelLocal } from "@/lib/deals/time";
import { dashboardPeriods, PERIOD_KEYS, type PeriodData, type PeriodKey } from "./revenue";
import { seoHealth, type SeoHealth } from "./seo";

export interface PeriodCounts {
  clicks: number | null;
  searches: number | null;
}

export interface CalendarPost {
  id: string;
  productId: string;
  /** Israel day "YYYY-MM-DD" and time "20:00". */
  day: string;
  time: string;
  status: "scheduled" | "posted";
  title: string;
  image: string | null;
  post: string;
  price: number;
}

export interface DashboardData {
  periods: Record<PeriodKey, PeriodData> | null;
  ordersError: OrdersError | null;
  fx: UsdIlsRate | null;
  counts: Record<PeriodKey, PeriodCounts>;
  posts: CalendarPost[] | null;
  pending: number | null;
  seo: SeoHealth | null;
}

function logError(where: string, err: unknown) {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[dashboard] ${where}: ${text.slice(0, 300)}`);
}

/** Rows of the live site's visitors (not the owner's) in [start, end); null on error. */
async function countRows(
  table: "clicks" | "search_log",
  start: Date,
  end: Date,
): Promise<number | null> {
  let q = serviceClient()
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("env", "production")
    .eq("owner", false)
    .gte("created_at", start.toISOString())
    .lt("created_at", end.toISOString());
  // Searches as the stats count them: the site's own, never a crawler served from the cache.
  if (table === "search_log") q = q.eq("source", "search").or("origin.is.null,origin.neq.bot");
  const { count, error } = await q;
  if (error) {
    logError(`${table} count`, error.message);
    return null;
  }
  return count ?? 0;
}

function periodRange(key: PeriodKey, now: Date): { from: string; to: string } {
  const today = israelToday(now);
  if (key === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  return { from: addDays(today, key === "week" ? -6 : -29), to: today };
}

function calendarPost(c: Candidate, status: CalendarPost["status"]): CalendarPost | null {
  const at = status === "posted" ? c.telegram_posted_at : c.telegram_due_at;
  if (!at) return null;
  const local = isoToIsraelLocal(at);
  return {
    id: c.id,
    productId: c.product_id,
    day: local.slice(0, 10),
    time: local.slice(11, 16),
    status,
    title: hotTitle(c.product.title),
    image: c.product.imageUrls[0] ?? c.product.mainImageUrl ?? null,
    post: c.post_he,
    price: c.product.price,
  };
}

export async function loadDashboard(now = new Date()): Promise<DashboardData> {
  const db = serviceClient();
  const revenue = loadRevenue(periodRange("month", now), now)
    .then((r) => ({
      periods: r.orders ? dashboardPeriods(r.orders, now, r.fx.rate) : null,
      ordersError: r.ordersError,
      fx: r.fx,
    }))
    .catch((err: unknown) => {
      logError("revenue", err);
      return { periods: null, ordersError: "other" as const, fx: null };
    });
  const counts = Promise.all(
    PERIOD_KEYS.map(async (key) => {
      const { start, end } = rangeInstants(periodRange(key, now), now);
      const [clicks, searches] = await Promise.all([
        countRows("clicks", start, end),
        countRows("search_log", start, end),
      ]);
      return [key, { clicks, searches }] as const;
    }),
  ).then((pairs) => Object.fromEntries(pairs) as Record<PeriodKey, PeriodCounts>);
  const posts = Promise.all([queuedTelegramPosts(db), postedTelegramPosts(db, 200)])
    .then(([queued, posted]) =>
      [
        ...queued.map((c) => calendarPost(c, "scheduled")),
        ...posted.map((c) => calendarPost(c, "posted")),
      ]
        .filter((p): p is CalendarPost => p !== null)
        .sort((a, b) => `${a.day}${a.time}`.localeCompare(`${b.day}${b.time}`)),
    )
    .catch((err: unknown) => {
      logError("posts", err);
      return null;
    });
  const pending = listCandidates(db, "pending", 200)
    .then((l) => l.length)
    .catch((err: unknown) => {
      logError("pending", err);
      return null;
    });
  const seo = Promise.all([listAllSeoPages(), listSnapshotStatuses()])
    .then(([pages, statuses]) => seoHealth(pages, statuses, now))
    .catch((err: unknown) => {
      logError("seo", err);
      return null;
    });
  const [r, c, p, n, s] = await Promise.all([revenue, counts, posts, pending, seo]);
  return { ...r, counts: c, posts: p, pending: n, seo: s };
}
