// The admin list of SEO landing pages as plain rows (owner request 2026-12-19: one list to search,
// filter, sort and act on in bulk). Pure: built on the server from the pages and their stored
// results, filtered and sorted in the browser.
import { seoChecks, type SeoCheck } from "./content";
import type { SeoPage, SnapshotStatusRow } from "./db";
import { canContinue, shownCount } from "./results";
import { readSnapshot, refreshNoteText, STALE_AFTER_MS } from "./snapshot";

/**
 * draft: not public. empty: published without stored results (not indexed yet). attention: its
 * last refresh left a note or groups without lines. stale: results older than the refresh age.
 */
export type SeoRowState = "draft" | "empty" | "attention" | "stale" | "fresh";

export interface SeoAdminRow {
  slug: string;
  title: string;
  query: string;
  published: boolean;
  state: SeoRowState;
  /** The admin's last save (ISO). */
  updatedAt: string;
  /** Products the page shows, and all it stores (the rest wait for their lines). */
  shown: number;
  total: number;
  /** When the stored results were fetched (ISO); null without any. */
  resultsAt: string | null;
  /** A run waiting beside the shown results, in Hebrew; null without one. */
  preparing: string | null;
  /** The last refresh's note in Hebrew and when it ran; null without a note. */
  note: string | null;
  attemptedAt: string | null;
  /** The refresh button continues a run instead of searching again. */
  incomplete: boolean;
  checks: SeoCheck[];
  /** How many checks pass. */
  passed: number;
}

export function seoAdminRows(
  pages: readonly SeoPage[],
  statuses: ReadonlyMap<string, SnapshotStatusRow> | null,
  now: Date,
): SeoAdminRow[] {
  return pages.map((page) => {
    const status = statuses?.get(page.slug);
    const snapshot = status ? readSnapshot(status, page.query) : null;
    const shown = snapshot ? shownCount(snapshot.results) : 0;
    const total = snapshot?.results.results.length ?? 0;
    const incomplete =
      snapshot !== null && (snapshot.next !== null || canContinue(snapshot.results));
    const age = snapshot ? now.getTime() - Date.parse(snapshot.resultsAt) : null;
    const state: SeoRowState = !page.published
      ? "draft"
      : !snapshot
        ? "empty"
        : status?.note || incomplete
          ? "attention"
          : age !== null && age >= STALE_AFTER_MS
            ? "stale"
            : "fresh";
    const checks = seoChecks(page, shown);
    return {
      slug: page.slug,
      title: page.title_he,
      query: page.query,
      published: page.published,
      state,
      updatedAt: page.updated_at,
      shown,
      total,
      resultsAt: snapshot?.resultsAt ?? null,
      preparing: snapshot?.next
        ? `${snapshot.next.results.length} מוצרים, ${shownCount(snapshot.next)} כבר עם הסברים. יוצגו כשיהיו מוכנים.`
        : null,
      note: status?.note ? refreshNoteText(status.note, snapshot !== null) : null,
      attemptedAt: status?.attemptedAt ?? null,
      incomplete,
      checks,
      passed: checks.filter((c) => c.ok).length,
    };
  });
}

export const SEO_FILTERS = [
  "all",
  "published",
  "draft",
  "attention",
  "stale",
  "content",
] as const;
export type SeoFilter = (typeof SEO_FILTERS)[number];

export const SEO_SORTS = ["saved", "results", "title", "products", "checks"] as const;
export type SeoSort = (typeof SEO_SORTS)[number];

/** A page whose written content (everything but its products) fails a check. */
export function lacksContent(row: SeoAdminRow): boolean {
  return row.checks.some((c) => !c.ok && c.id !== "products");
}

export function matchesFilter(row: SeoAdminRow, filter: SeoFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "published":
      return row.published;
    case "draft":
      return !row.published;
    case "attention":
      return row.state === "attention" || row.state === "empty";
    case "stale":
      return row.state === "stale";
    case "content":
      return lacksContent(row);
  }
}

export function countByFilter(rows: readonly SeoAdminRow[]): Record<SeoFilter, number> {
  const counts = Object.fromEntries(SEO_FILTERS.map((f) => [f, 0])) as Record<SeoFilter, number>;
  for (const row of rows) for (const f of SEO_FILTERS) if (matchesFilter(row, f)) counts[f]++;
  return counts;
}

const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);

/** The rows of a filter whose title, query or address holds the text, in the chosen order. */
export function visibleRows(
  rows: readonly SeoAdminRow[],
  opts: { text: string; filter: SeoFilter; sort: SeoSort },
): SeoAdminRow[] {
  const text = opts.text.trim().toLowerCase();
  const kept = rows.filter(
    (r) =>
      matchesFilter(r, opts.filter) &&
      (!text ||
        r.title.toLowerCase().includes(text) ||
        r.query.toLowerCase().includes(text) ||
        r.slug.includes(text)),
  );
  const by: Record<SeoSort, (a: SeoAdminRow, b: SeoAdminRow) => number> = {
    saved: (a, b) => time(b.updatedAt) - time(a.updatedAt),
    // Oldest results first: what a refresh helps most.
    results: (a, b) => time(a.resultsAt) - time(b.resultsAt),
    title: (a, b) => a.title.localeCompare(b.title, "he"),
    products: (a, b) => a.shown - b.shown,
    checks: (a, b) => a.passed - b.passed,
  };
  return [...kept].sort((a, b) => by[opts.sort](a, b) || a.slug.localeCompare(b.slug));
}
