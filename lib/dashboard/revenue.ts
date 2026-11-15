// The admin dashboard's revenue (owner request 2026-11-15): yesterday by hour, the last 7 and 30
// Israel days by day, from AliExpress's orders for our links (lib/revenue/queries.ts). Pure.
import type { AffiliateOrder } from "@/lib/aliexpress/orders";
import { isoToIsraelLocal, PACIFIC_TIME_ZONE, zonedLocalToIso } from "@/lib/deals/time";
import { toIls } from "@/lib/fx/boi";
import { addDays, israelToday } from "@/lib/revenue/range";
import { isCounted } from "@/lib/revenue/report";

export type PeriodKey = "yesterday" | "week" | "month";
export const PERIOD_KEYS: readonly PeriodKey[] = ["yesterday", "week", "month"];

export interface ChartBar {
  /** Under the bar ("14", "ד׳", "12.11"); empty when the axis skips it. */
  label: string;
  /** The bar's full name, for the tooltip and screen readers ("יום ד׳ 12.11"). */
  name: string;
  commissionIls: number;
  orders: number;
}

export interface PeriodData {
  key: PeriodKey;
  title: string;
  /** Israel days, "YYYY-MM-DD". */
  from: string;
  to: string;
  commissionIls: number;
  salesIls: number;
  orders: number;
  bars: ChartBar[];
}

const WEEKDAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

/** AliExpress's paid time ("2026-11-12 08:30:00", US Pacific) as an instant; null if unreadable. */
export function paidAt(paidTime: string | null): Date | null {
  if (!paidTime) return null;
  const iso = zonedLocalToIso(paidTime.trim(), PACIFIC_TIME_ZONE);
  return iso ? new Date(iso) : null;
}

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const shortDate = (day: string) => `${Number(day.slice(8, 10))}.${Number(day.slice(5, 7))}`;

interface Line {
  day: string;
  hour: number;
  commissionIls: number;
  salesIls: number;
}

function linesOf(orders: readonly AffiliateOrder[], usdIls: number): Line[] {
  return orders.filter(isCounted).flatMap((o) => {
    const at = paidAt(o.paidTime);
    if (!at) return [];
    const local = isoToIsraelLocal(at.toISOString());
    const currency = o.currency ?? "USD";
    const commission = o.finishedCommission ?? o.estimatedCommission ?? 0;
    return [
      {
        day: local.slice(0, 10),
        hour: Number(local.slice(11, 13)),
        commissionIls: toIls(commission, currency, usdIls)?.ils ?? 0,
        salesIls: toIls(o.paidAmount ?? 0, currency, usdIls)?.ils ?? 0,
      },
    ];
  });
}

const round = (n: number) => Math.round(n * 100) / 100;

function period(
  key: PeriodKey,
  title: string,
  from: string,
  to: string,
  lines: Line[],
  bars: ChartBar[],
): PeriodData {
  const inside = lines.filter((l) => l.day >= from && l.day <= to);
  return {
    key,
    title,
    from,
    to,
    commissionIls: round(inside.reduce((s, l) => s + l.commissionIls, 0)),
    salesIls: round(inside.reduce((s, l) => s + l.salesIls, 0)),
    orders: inside.length,
    bars,
  };
}

/** Each day of `from`..`to` as a bar, labelled every `every` days and on the last. */
function dayBars(lines: Line[], from: string, to: string, every: number, weekday: boolean) {
  const bars: ChartBar[] = [];
  for (let day = from, i = 0; day <= to; day = addDays(day, 1), i++) {
    const own = lines.filter((l) => l.day === day);
    const name = `יום ${WEEKDAYS[weekdayOf(day)]} ${shortDate(day)}`;
    const labelled = i % every === 0 || day === to;
    bars.push({
      label: labelled ? (weekday ? WEEKDAYS[weekdayOf(day)] : shortDate(day)) : "",
      name,
      commissionIls: round(own.reduce((s, l) => s + l.commissionIls, 0)),
      orders: own.length,
    });
  }
  return bars;
}

/**
 * The three periods of the dashboard: yesterday (24 hourly bars), the last 7 days and the last
 * 30 days with today (daily bars). Counted orders only (not "Invalid"), by the Israel time they
 * were paid; amounts in shekels at `usdIls` (AliExpress's estimate until settlement).
 */
export function dashboardPeriods(
  orders: readonly AffiliateOrder[],
  now: Date,
  usdIls: number,
): Record<PeriodKey, PeriodData> {
  const lines = linesOf(orders, usdIls);
  const today = israelToday(now);
  const yesterday = addDays(today, -1);
  const hours: ChartBar[] = Array.from({ length: 24 }, (_, h) => {
    const own = lines.filter((l) => l.day === yesterday && l.hour === h);
    return {
      label: h % 3 === 0 ? String(h).padStart(2, "0") : "",
      name: `אתמול ${String(h).padStart(2, "0")}:00–${String(h + 1).padStart(2, "0")}:00`,
      commissionIls: round(own.reduce((s, l) => s + l.commissionIls, 0)),
      orders: own.length,
    };
  });
  const weekFrom = addDays(today, -6);
  const monthFrom = addDays(today, -29);
  return {
    yesterday: period("yesterday", "אתמול", yesterday, yesterday, lines, hours),
    week: period(
      "week",
      "7 ימים",
      weekFrom,
      today,
      lines,
      dayBars(lines, weekFrom, today, 1, true),
    ),
    month: period(
      "month",
      "30 יום",
      monthFrom,
      today,
      lines,
      dayBars(lines, monthFrom, today, 5, false),
    ),
  };
}

/** A round top for the chart's scale: 1, 2, 2.5 or 5 times a power of ten, at least `max`. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * power >= max) return step * power;
  }
  return 10 * power;
}
