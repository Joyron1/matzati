// The admin dashboard's view (owner request 2026-11-15), rendered by app/admin/page.tsx with the
// real data and by /dev/dashboard-preview with made-up data.
import Link from "next/link";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CloudOff,
  FileSearch,
  Inbox,
  Send,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { card } from "@/components/styles";
import type { DashboardData } from "@/lib/dashboard/server";
import { isoToIsraelLocal } from "@/lib/deals/time";
import { formatDateTime } from "@/lib/format";
import { israelToday } from "@/lib/revenue/range";
import { formatIsraelDay } from "@/lib/stats/format";
import { PostsCalendar } from "./posts-calendar";
import { RevenueChart } from "./revenue-chart";
import { FxNote } from "../stats/sections";

const ORDERS_ERROR: Record<string, string> = {
  rate_limit: "אלי אקספרס ביקשה להאט. נסו לרענן בעוד דקה.",
  auth: "אלי אקספרס דחתה את פרטי החיבור של האתר.",
  network: "אלי אקספרס לא ענתה בזמן. נסו לרענן.",
  other: "לא הצלחנו לקרוא את ההזמנות מאלי אקספרס. נסו לרענן.",
};

function SectionHead({
  id,
  title,
  Icon,
  href,
  linkText,
}: {
  id: string;
  title: string;
  Icon: LucideIcon;
  href: string;
  linkText: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={id} className="flex items-center gap-2 font-display text-2xl">
        <Icon aria-hidden className="size-6 text-accent" />
        {title}
      </h2>
      <Link
        href={href}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent-ink underline-offset-4 hover:underline"
      >
        {linkText}
        <ArrowLeft aria-hidden className="size-4" />
      </Link>
    </div>
  );
}

/** One of the "at a glance" tiles: a number or a line, and where it leads. */
function Glance({
  href,
  label,
  value,
  note,
  Icon,
  warn = false,
}: {
  href: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  Icon: LucideIcon;
  warn?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`${card} group flex min-h-11 flex-col gap-1.5 p-4 transition-shadow hover:border-muted hover:shadow-soft`}
    >
      <span className="flex items-center justify-between gap-2 text-sm font-semibold text-muted">
        {label}
        <Icon aria-hidden className={`size-5 ${warn ? "text-accent" : "text-muted"}`} />
      </span>
      <span className="line-clamp-2 text-xl leading-tight font-bold">{value}</span>
      {note && <span className="text-xs text-muted">{note}</span>}
    </Link>
  );
}

const dayAndTime = (day: string, time: string) => `${formatIsraelDay(day)} ${time}`;

/** The whole dashboard for the data read at `now`. */
export function DashboardView({
  d,
  now,
  openDay = null,
}: {
  d: DashboardData;
  now: Date;
  /** The calendar day whose posts open on load (the dev preview only). */
  openDay?: string | null;
}) {
  const today = israelToday(now);
  const nowLocal = isoToIsraelLocal(now.toISOString()).replace("T", " ");
  const scheduled = (d.posts ?? []).filter((p) => p.status === "scheduled");
  const next = scheduled.find((p) => `${p.day} ${p.time}` >= nowLocal.slice(0, 16)) ?? null;
  const lastScheduled = scheduled.at(-1) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <div className="space-y-1">
        <h1 className="font-display text-4xl">לוח בקרה</h1>
        <p className="text-muted">
          {formatIsraelDay(today)}. ההכנסות, הפרסומים ועמודי ה־SEO במקום אחד.
        </p>
      </div>

      <section aria-labelledby="glance" className="space-y-3">
        <h2 id="glance" className="sr-only">
          במבט אחד
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Glance
            href="/admin/agents"
            label="ממתינים לאישור"
            Icon={Inbox}
            warn={(d.pending ?? 0) > 0}
            value={d.pending === null ? "-" : d.pending}
            note={d.pending ? "מוצרים שהסוכן מצא" : "אין מוצרים שממתינים"}
          />
          <Glance
            href="/admin/agents?tab=schedule"
            label="הפוסט הבא בטלגרם"
            Icon={Send}
            warn={d.posts !== null && !next}
            value={next ? dayAndTime(next.day, next.time) : "אין פוסט מתוזמן"}
            note={next?.title}
          />
          <Glance
            href="/admin/agents?tab=schedule"
            label="פוסטים מתוזמנים"
            Icon={CalendarDays}
            value={d.posts === null ? "-" : scheduled.length}
            note={
              lastScheduled ? `עד ${dayAndTime(lastScheduled.day, lastScheduled.time)}` : undefined
            }
          />
          <Glance
            href="/admin/seo"
            label="עמודי SEO מעודכנים"
            Icon={FileSearch}
            warn={(d.seo?.attention.length ?? 0) > 0}
            value={d.seo ? `${d.seo.fresh} מתוך ${d.seo.published}` : "-"}
            note={
              d.seo?.due ? `${d.seo.due} ממתינים לרענון` : d.seo ? "כולם בני פחות משבוע" : undefined
            }
          />
        </div>
      </section>

      <section aria-labelledby="revenue" className="space-y-3">
        <SectionHead
          id="revenue"
          title="הכנסות"
          Icon={Wallet}
          href="/admin/revenue"
          linkText="לדוח המלא"
        />
        {d.periods ? (
          <RevenueChart periods={d.periods} counts={d.counts} />
        ) : (
          <p className={`${card} flex items-center gap-2 p-5 text-muted`}>
            <CloudOff aria-hidden className="size-5 shrink-0" />
            {ORDERS_ERROR[d.ordersError ?? "other"]}
          </p>
        )}
        <div className="space-y-1">
          <p className="text-sm text-muted">
            העמלה היא ההערכה של אלי אקספרס לפי זמן התשלום, עד שהיא מאושרת לתשלום (בערך חודש וחצי
            אחרי שההזמנה מסתיימת). הזמנות שבוטלו לא נספרות. הקליקים הם דרך האתר בלבד: קליקים מפוסטים
            בטלגרם הולכים ישר לאלי אקספרס ולא נספרים כאן.
          </p>
          {d.fx && <FxNote fx={d.fx} />}
        </div>
      </section>

      <section aria-labelledby="calendar" className="space-y-3">
        <SectionHead
          id="calendar"
          title="לוח הפוסטים בטלגרם"
          Icon={CalendarDays}
          href="/admin/agents?tab=schedule"
          linkText="ללוח הפרסום"
        />
        <div className={`${card} p-3 sm:p-5`}>
          {d.posts === null ? (
            <p className="p-2 text-muted">לא הצלחנו לטעון את הפוסטים. נסו לרענן.</p>
          ) : (
            <PostsCalendar posts={d.posts} today={today} openDay={openDay} />
          )}
        </div>
      </section>

      <section aria-labelledby="seo" className="space-y-3">
        <SectionHead
          id="seo"
          title="עמודי SEO"
          Icon={FileSearch}
          href="/admin/seo"
          linkText="לכל העמודים"
        />
        {!d.seo ? (
          <p className={`${card} p-5 text-muted`}>לא הצלחנו לטעון את עמודי ה־SEO.</p>
        ) : (
          <div className={`${card} space-y-4 p-4 sm:p-5`}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { k: "עמודים מפורסמים", v: d.seo.published },
                { k: "עם תוצאות מהשבוע", v: d.seo.fresh },
                { k: "ממתינים לרענון", v: d.seo.due },
                {
                  k: "הרענון הבא",
                  v: formatDateTime(d.seo.nextRun.toISOString()),
                },
              ].map((x) => (
                <div key={x.k} className="rounded-[10px] bg-surface-2 p-3">
                  <dt className="text-xs font-semibold text-muted">{x.k}</dt>
                  <dd className="text-lg font-bold">{x.v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted">
              הרענון רץ פעמיים בלילה ומרענן כ־3 עמודים בכל ריצה, הישנים קודם. עמוד מתרענן בערך פעם
              בשבוע.
              {d.seo.lastAttempt && (
                <> ניסיון הרענון האחרון: {formatDateTime(d.seo.lastAttempt)}.</>
              )}
            </p>
            {d.seo.attention.length > 0 ? (
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 font-bold">
                  <AlertTriangle aria-hidden className="size-5 text-accent" />
                  דורשים תשומת לב
                </h3>
                <ul className="divide-y divide-line rounded-[10px] border border-line">
                  {d.seo.attention.map((a) => (
                    <li
                      key={a.slug}
                      className="flex flex-wrap items-start justify-between gap-2 p-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <Link
                          href={`/s/${encodeURIComponent(a.slug)}`}
                          target="_blank"
                          className="font-semibold underline-offset-4 hover:underline"
                        >
                          {a.title}
                        </Link>
                        <p className="text-sm text-muted">{a.reason}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-muted">
                        {a.ageDays === null ? "אין תוצאות" : `לפני ${a.ageDays} ימים`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm font-semibold text-trust">כל העמודים המפורסמים מעודכנים.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
