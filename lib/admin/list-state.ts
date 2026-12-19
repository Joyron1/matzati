// The admin lists of deals and coupons: which state a row is in, the filter tiles' counts, and
// the filter itself (state from "?show=", text from "?q="). Pure: tested without a database.
import { hasEnded, hasStarted } from "@/lib/deals/time";

export const LIST_STATES = ["all", "live", "scheduled", "draft", "ended"] as const;
export type ListState = (typeof LIST_STATES)[number];
export type RowState = Exclude<ListState, "all">;

export const LIST_STATE_LABELS: Record<ListState, string> = {
  all: "הכול",
  live: "באתר עכשיו",
  scheduled: "עתידיים",
  draft: "טיוטות",
  ended: "הסתיימו",
};

export const LIST_TEXT_MAX = 80;

export interface Listed {
  published: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

/** Ended wins over everything (it is off the site either way), then draft, then not yet started. */
export function rowState(item: Listed, now: Date): RowState {
  if (hasEnded(item, now)) return "ended";
  if (!item.published) return "draft";
  return hasStarted(item, now) ? "live" : "scheduled";
}

/** Own values only, so "?show=__proto__" falls back to "all". */
export function parseListState(value: string): ListState {
  return (LIST_STATES as readonly string[]).includes(value) ? (value as ListState) : "all";
}

export function cleanListText(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, LIST_TEXT_MAX);
}

export function countStates(items: readonly Listed[], now: Date): Record<ListState, number> {
  const counts: Record<ListState, number> = {
    all: items.length,
    live: 0,
    scheduled: 0,
    draft: 0,
    ended: 0,
  };
  for (const item of items) counts[rowState(item, now)] += 1;
  return counts;
}

/**
 * The rows to show. Text matches any of `fields` without regard to case. Under "all" the ended
 * rows go last (in their own order), so what is on the site and what waits comes first.
 */
export function filterList<T extends Listed>(
  items: readonly T[],
  opts: { state: ListState; text: string; now: Date },
  fields: (item: T) => (string | null | undefined)[],
): T[] {
  const needle = opts.text.toLocaleLowerCase("he");
  const kept = items.filter((item) => {
    if (opts.state !== "all" && rowState(item, opts.now) !== opts.state) return false;
    if (!needle) return true;
    return fields(item).some((f) => f?.toLocaleLowerCase("he").includes(needle));
  });
  if (opts.state !== "all") return kept;
  const ended = (item: T) => rowState(item, opts.now) === "ended";
  return [...kept.filter((i) => !ended(i)), ...kept.filter(ended)];
}

/** The list's address for a state and a text; the defaults leave no parameter. */
export function listHref(path: string, state: ListState, text: string): string {
  const params = new URLSearchParams();
  if (state !== "all") params.set("show", state);
  if (text) params.set("q", text);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
