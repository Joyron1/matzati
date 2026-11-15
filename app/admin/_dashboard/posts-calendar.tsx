"use client";

// The dashboard's calendar of Telegram posts (owner request 2026-11-15): a month of Israel days,
// Sunday first, each day with its posts (scheduled in the accent color, already posted faded with
// a check); a click on a day with posts opens them in a modal <dialog> (focus in and back, Escape
// and the backdrop close it) with the time, photo, title and the post as stored. The deal lines
// (price, coupons) are rebuilt from AliExpress at posting time, and the dialog says so.
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductImage } from "@/components/product-image";
import { addMonths, monthGrid, monthOf, monthTitle } from "@/lib/dashboard/calendar";
import type { CalendarPost } from "@/lib/dashboard/server";

const WEEKDAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

function dayTitle(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return `יום ${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
}

export function PostsCalendar({
  posts,
  today,
  openDay: initialDay = null,
}: {
  posts: CalendarPost[];
  today: string;
  /** A day whose dialog is open on load (the dev preview's ?day=). */
  openDay?: string | null;
}) {
  const [month, setMonth] = useState(monthOf(initialDay ?? today));
  const [open, setOpen] = useState<string | null>(initialDay);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (initialDay && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [initialDay]);
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarPost[]>();
    for (const p of posts) m.set(p.day, [...(m.get(p.day) ?? []), p]);
    return m;
  }, [posts]);
  const months = posts.map((p) => monthOf(p.day));
  const first = [monthOf(today), ...months].sort()[0];
  const last = [monthOf(today), ...months].sort().at(-1)!;
  const weeks = monthGrid(month);
  const shown = open ? (byDay.get(open) ?? []) : [];

  const openDay = (day: string) => {
    setOpen(day);
    dialog.current?.showModal();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, -1))}
          disabled={month <= first}
          aria-label="החודש הקודם"
          className="grid size-11 place-items-center rounded-full border border-line hover:bg-surface-2 disabled:opacity-40"
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
        <p className="text-lg font-bold" aria-live="polite">
          {monthTitle(month)}
        </p>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          disabled={month >= last}
          aria-label="החודש הבא"
          className="grid size-11 place-items-center rounded-full border border-line hover:bg-surface-2 disabled:opacity-40"
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
      </div>
      <table className="w-full table-fixed border-separate border-spacing-1">
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col" className="pb-1 text-xs font-semibold text-muted">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((day, i) => {
                if (!day) return <td key={i} />;
                const list = byDay.get(day) ?? [];
                const scheduled = list.filter((p) => p.status === "scheduled").length;
                const posted = list.length - scheduled;
                const isToday = day === today;
                const label = `${dayTitle(day)}${list.length ? `: ${scheduled ? `${scheduled} מתוזמנים` : ""}${scheduled && posted ? ", " : ""}${posted ? `${posted} פורסמו` : ""}` : ", אין פוסטים"}`;
                const inner = (
                  <>
                    <span
                      className={`grid size-7 place-items-center rounded-full text-sm tabular-nums ${
                        isToday ? "bg-ink font-bold text-invert-ink" : ""
                      }`}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {list.length > 0 && (
                      <span className="mt-auto flex flex-wrap items-center justify-center gap-1">
                        {scheduled > 0 && (
                          <span className="rounded-full bg-accent px-1.5 text-[11px] leading-5 font-bold text-on-accent">
                            {scheduled}
                          </span>
                        )}
                        {posted > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-2 px-1.5 text-[11px] leading-5 font-semibold text-muted">
                            <CheckCircle2 aria-hidden className="size-3" />
                            {posted}
                          </span>
                        )}
                      </span>
                    )}
                  </>
                );
                return (
                  <td key={day} className="h-16 align-top sm:h-20">
                    {list.length ? (
                      <button
                        type="button"
                        onClick={() => openDay(day)}
                        aria-label={label}
                        className={`flex h-full w-full flex-col items-center gap-1 rounded-lg border p-1 hover:border-muted hover:bg-surface-2 ${
                          scheduled ? "border-accent/40 bg-accent-soft/50" : "border-line"
                        }`}
                      >
                        {inner}
                      </button>
                    ) : (
                      <div className="flex h-full w-full flex-col items-center gap-1 rounded-lg p-1 text-muted">
                        {inner}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-accent" /> מתוזמנים
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 aria-hidden className="size-3.5" /> פורסמו
        </span>
        <span>לחיצה על יום פותחת את הפוסטים שלו.</span>
      </p>

      <dialog
        ref={dialog}
        aria-label={open ? `פוסטים, ${dayTitle(open)}` : "פוסטים"}
        onClose={() => setOpen(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[85dvh] w-[min(40rem,94vw)] overflow-y-auto rounded-card border border-line bg-bg p-0 text-ink shadow-soft backdrop:bg-ink/45"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
          <p className="font-bold">
            {open ? dayTitle(open) : ""} · {shown.length} פוסטים
          </p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="סגירה"
            className="grid size-11 place-items-center rounded-full hover:bg-surface-2"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <ol className="divide-y divide-line">
          {shown.map((p) => (
            <li key={`${p.id}-${p.status}`} className="space-y-3 p-4">
              <div className="flex gap-3">
                <ProductImage
                  src={p.image ?? undefined}
                  alt=""
                  className="size-20 shrink-0 rounded-lg border border-line"
                  iconClassName="size-6"
                  sizes="80px"
                />
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="inline-flex items-center gap-1 font-bold tabular-nums">
                      <Clock aria-hidden className="size-4" />
                      <bdi dir="ltr">{p.time}</bdi>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        p.status === "scheduled"
                          ? "bg-accent-soft text-accent-ink"
                          : "bg-trust-soft text-trust"
                      }`}
                    >
                      {p.status === "scheduled" ? "מתוזמן" : "פורסם"}
                    </span>
                  </p>
                  <Link
                    href={`/p/${encodeURIComponent(p.productId)}`}
                    target="_blank"
                    className="line-clamp-2 font-semibold underline-offset-4 hover:underline"
                  >
                    {p.title}
                  </Link>
                  <p className="text-sm text-muted">
                    <bdi dir="ltr">₪{p.price}</bdi>
                  </p>
                </div>
              </div>
              <p className="rounded-[10px] bg-surface-2 p-3 text-sm leading-relaxed whitespace-pre-line">
                {p.post}
              </p>
            </li>
          ))}
        </ol>
        <p className="border-t border-line px-4 py-3 text-xs text-muted">
          המחיר, הקופונים והמכירות בפוסט נבדקים שוב מול אלי אקספרס ברגע הפרסום.{" "}
          <Link
            href="/admin/agents?tab=schedule"
            className="font-semibold text-accent-ink underline"
          >
            ללוח הפרסום
          </Link>
        </p>
      </dialog>
    </div>
  );
}
