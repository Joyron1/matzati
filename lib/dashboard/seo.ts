// The dashboard's view of the SEO pages (owner request 2026-11-15), pure: how many published pages
// have fresh results, which wait for the nightly refresh, which need the admin, and when the next
// refresh runs (vercel.json: /api/cron/seo-refresh at 01:00 and 03:00 UTC).
import type { SeoPage, SnapshotStatusRow } from "@/lib/seo/db";
import { readSnapshot, refreshNoteText, STALE_AFTER_MS } from "@/lib/seo/snapshot";

/** The refresh cron's hours, UTC (vercel.json). */
export const SEO_CRON_HOURS_UTC = [1, 3] as const;

export interface SeoAttention {
  slug: string;
  query: string;
  title: string;
  /** Whole days since its results were fetched; null without results. */
  ageDays: number | null;
  /** Why, in Hebrew. */
  reason: string;
}

export interface SeoHealth {
  published: number;
  /** Published pages with results younger than the refresh age. */
  fresh: number;
  /** Published pages due for the nightly refresh (old results or none). */
  due: number;
  /** The latest refresh attempt of any page. */
  lastAttempt: string | null;
  nextRun: Date;
  attention: SeoAttention[];
}

/** The cron's next run after `now`. */
export function nextSeoRun(now: Date, hours: readonly number[] = SEO_CRON_HOURS_UTC): Date {
  for (let d = 0; d <= 1; d++) {
    for (const h of hours) {
      const at = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d, h, 0),
      );
      if (at.getTime() > now.getTime()) return at;
    }
  }
  return new Date(now.getTime() + 86_400_000);
}

export function seoHealth(
  pages: readonly SeoPage[],
  statuses: ReadonlyMap<string, SnapshotStatusRow>,
  now: Date,
  limit = 5,
): SeoHealth {
  const published = pages.filter((p) => p.published);
  let fresh = 0;
  let due = 0;
  let lastAttempt: string | null = null;
  const attention: (SeoAttention & { rank: number })[] = [];
  for (const page of published) {
    const status = statuses.get(page.slug);
    if (status?.attemptedAt && (!lastAttempt || status.attemptedAt > lastAttempt)) {
      lastAttempt = status.attemptedAt;
    }
    const snapshot = status ? readSnapshot(status, page.query) : null;
    const age = snapshot ? now.getTime() - Date.parse(snapshot.resultsAt) : null;
    const stale = age === null || age >= STALE_AFTER_MS;
    if (stale) due++;
    else fresh++;
    if (!stale && !status?.note) continue;
    const ageDays = age === null ? null : Math.floor(age / 86_400_000);
    const reason = status?.note
      ? refreshNoteText(status.note, snapshot !== null)
      : snapshot
        ? "התוצאות ישנות וממתינות לרענון הלילי."
        : "עוד אין תוצאות שמורות. הרענון הלילי יאסוף אותן.";
    attention.push({
      slug: page.slug,
      query: page.query,
      title: page.title_he || page.query,
      ageDays,
      reason,
      // No results first, then the oldest.
      rank: ageDays === null ? Number.POSITIVE_INFINITY : ageDays,
    });
  }
  attention.sort((a, b) => b.rank - a.rank || a.slug.localeCompare(b.slug));
  return {
    published: published.length,
    fresh,
    due,
    lastAttempt,
    nextRun: nextSeoRun(now),
    attention: attention.slice(0, limit).map((a) => ({
      slug: a.slug,
      query: a.query,
      title: a.title,
      ageDays: a.ageDays,
      reason: a.reason,
    })),
  };
}
