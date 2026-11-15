"use client";

// The dashboard's revenue (owner request 2026-11-15: yesterday, the last week and the last month in
// a chart that rises as an animation). Three tiles are the period switch (a real tablist); the
// chart under them draws the chosen period's bars, which grow from the axis each time (CSS,
// `.dash-bar` in globals.css, none under reduced motion), and the tiles' sums count up.
import { MousePointerClick, Search, ShoppingBag } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { PeriodCounts } from "@/lib/dashboard/server";
import { niceMax, PERIOD_KEYS, type PeriodData, type PeriodKey } from "@/lib/dashboard/revenue";

const ils = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const whole = new Intl.NumberFormat("he-IL");
const money = (n: number) => `₪${ils.format(n)}`;

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/**
 * `value`, counted up from 0 over `ms` once mounted; the value itself in the server HTML, under
 * reduced motion and once the count is done.
 */
function useCountUp(value: number, ms = 900): number {
  const [counting, setCounting] = useState<number | null>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setCounting(k < 1 ? value * (1 - (1 - k) ** 3) : null);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return counting ?? value;
}

function PeriodTile({
  period,
  counts,
  selected,
  onSelect,
  id,
  panelId,
  buttonRef,
}: {
  buttonRef: (el: HTMLButtonElement | null) => void;
  period: PeriodData;
  counts: PeriodCounts;
  selected: boolean;
  onSelect: () => void;
  id: string;
  panelId: string;
}) {
  const sum = useCountUp(period.commissionIls);
  return (
    <button
      ref={buttonRef}
      type="button"
      role="tab"
      id={id}
      aria-selected={selected}
      aria-controls={panelId}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
      className={`flex min-h-11 flex-col gap-2 rounded-card border p-4 text-start transition-shadow ${
        selected
          ? "border-accent bg-accent-soft shadow-soft"
          : "border-line bg-surface hover:border-muted"
      }`}
    >
      <span className="text-sm font-semibold text-muted">{period.title}</span>
      <span className="text-2xl leading-none font-bold tabular-nums sm:text-3xl">
        <bdi dir="ltr">{money(sum)}</bdi>
      </span>
      <span className="text-xs text-muted">עמלה משוערת</span>
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <ShoppingBag aria-hidden className="size-3.5" />
          {whole.format(period.orders)} הזמנות
        </span>
        {counts.clicks !== null && (
          <span className="inline-flex items-center gap-1">
            <MousePointerClick aria-hidden className="size-3.5" />
            {whole.format(counts.clicks)} קליקים
          </span>
        )}
        {counts.searches !== null && (
          <span className="inline-flex items-center gap-1">
            <Search aria-hidden className="size-3.5" />
            {whole.format(counts.searches)} חיפושים
          </span>
        )}
      </span>
    </button>
  );
}

function Chart({ period }: { period: PeriodData }) {
  const top = niceMax(Math.max(0, ...period.bars.map((b) => b.commissionIls)));
  const many = period.bars.length > 12;
  return (
    <figure className="space-y-2">
      <figcaption className="sr-only">
        עמלה משוערת לפי {period.key === "yesterday" ? "שעה" : "יום"}, {period.title}. סך הכול{" "}
        {money(period.commissionIls)} מ־{period.orders} הזמנות.
      </figcaption>
      <div className="flex gap-2" dir="ltr">
        {/* The scale: top, half, zero. */}
        <div
          aria-hidden
          className="flex h-48 w-14 shrink-0 flex-col justify-between text-end text-[11px] text-muted tabular-nums sm:h-56"
        >
          <span>{money(top)}</span>
          <span>{money(top / 2)}</span>
          <span>₪0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48 sm:h-56">
            <div aria-hidden className="absolute inset-0 flex flex-col justify-between">
              <span className="border-t border-dashed border-line" />
              <span className="border-t border-dashed border-line" />
              <span className="border-t border-line" />
            </div>
            <ol className={`relative flex h-full items-end ${many ? "gap-0.5" : "gap-2"}`}>
              {period.bars.map((b, i) => {
                const pct = (b.commissionIls / top) * 100;
                return (
                  <li
                    key={b.name}
                    tabIndex={0}
                    aria-label={`${b.name}: ${money(b.commissionIls)}, ${b.orders} הזמנות`}
                    className="group relative flex h-full flex-1 items-end justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <span
                      className="dash-bar block w-full max-w-10 rounded-t-md bg-gradient-to-t from-cta-from to-cta-to group-hover:brightness-110"
                      style={{
                        height: b.commissionIls > 0 ? `max(${pct}%, 3px)` : "2px",
                        opacity: b.commissionIls > 0 ? undefined : 0.25,
                        animationDelay: `${i * (many ? 18 : 45)}ms`,
                      }}
                    />
                    <span
                      role="presentation"
                      className="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-44 rounded-lg bg-invert-bg px-2.5 py-1.5 text-center text-xs text-invert-ink shadow-soft group-hover:block group-focus-visible:block"
                      dir="rtl"
                    >
                      <span className="block font-semibold">{b.name}</span>
                      <bdi dir="ltr">{money(b.commissionIls)}</bdi> · {b.orders} הזמנות
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
          <ol aria-hidden className={`mt-1.5 flex ${many ? "gap-0.5" : "gap-2"}`}>
            {period.bars.map((b) => (
              <li
                key={b.name}
                className="flex-1 overflow-visible text-center text-[11px] whitespace-nowrap text-muted"
              >
                {b.label}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </figure>
  );
}

export function RevenueChart({
  periods,
  counts,
}: {
  periods: Record<PeriodKey, PeriodData>;
  counts: Record<PeriodKey, PeriodCounts>;
}) {
  const [key, setKey] = useState<PeriodKey>("week");
  const base = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelId = `${base}-panel`;
  const period = periods[key];

  // Arrow keys move between the tiles (RTL: right is the previous one).
  const onKeyDown = (e: KeyboardEvent) => {
    const i = PERIOD_KEYS.indexOf(key);
    const step = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = PERIOD_KEYS[(i + step + PERIOD_KEYS.length) % PERIOD_KEYS.length];
    setKey(next);
    tabs.current[PERIOD_KEYS.indexOf(next)]?.focus();
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="תקופה"
        onKeyDown={onKeyDown}
        className="grid gap-3 sm:grid-cols-3"
      >
        {PERIOD_KEYS.map((k, i) => (
          <PeriodTile
            key={k}
            buttonRef={(el) => {
              tabs.current[i] = el;
            }}
            period={periods[k]}
            counts={counts[k]}
            selected={k === key}
            onSelect={() => setKey(k)}
            id={`${base}-${k}`}
            panelId={panelId}
          />
        ))}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={`${base}-${key}`}
        className="rounded-card border border-line bg-surface p-4 sm:p-5"
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-bold">
            עמלה לפי {key === "yesterday" ? "שעה, אתמול" : `יום, ${period.title}`}
          </p>
          <p className="text-sm text-muted">
            מכירות דרכנו: <bdi dir="ltr">{money(period.salesIls)}</bdi>
          </p>
        </div>
        {/* Keyed by the period: the bars grow again on every switch. */}
        <Chart key={key} period={period} />
      </div>
    </div>
  );
}
