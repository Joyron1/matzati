// Creating several SEO landing pages at once from the admin list (owner request 2026-12-19): one
// draft per line of text. Pure and client-safe; the action validates every page again on save.
import type { SeoPageInput } from "./db";
import { QUERY_MAX, TITLE_MAX } from "./schema";
import { slugFromQuery } from "./slug";

/** The most pages one bulk action touches. */
export const BULK_MAX = 100;
/** The most drafts one paste creates. */
export const BULK_CREATE_MAX = 50;

const TITLE_TAILS = [" מאלי אקספרס, מדורגים לפי אמינות", " מאלי אקספרס", ""];

/** The title pages get by default: the query and what the page is, within the title limit. */
export function defaultSeoTitle(query: string): string {
  const q = query.trim();
  for (const tail of TITLE_TAILS) {
    if (q.length + tail.length <= TITLE_MAX) return `${q}${tail}`;
  }
  return q.slice(0, TITLE_MAX);
}

export interface BulkCreatePlan {
  pages: SeoPageInput[];
  /** Lines left out, each with why (Hebrew). */
  skipped: string[];
}

/**
 * A draft per line: "חיפוש", or "חיפוש | כותרת" for a title of the admin's own. Empty lines are
 * ignored; a line too long, without a usable address, or repeating an earlier line is skipped.
 */
export function planBulkCreate(text: string): BulkCreatePlan {
  const pages: SeoPageInput[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  const rows = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (const row of rows) {
    const [rawQuery, ...rest] = row.split("|");
    const query = rawQuery.replace(/\s+/g, " ").trim();
    const title = rest.join("|").replace(/\s+/g, " ").trim();
    const label = query.slice(0, 40) || row.slice(0, 40);
    if (!query || query.length > QUERY_MAX) {
      skipped.push(`${label} (חיפוש ריק או ארוך מדי)`);
      continue;
    }
    const slug = slugFromQuery(query);
    if (!slug) {
      skipped.push(`${label} (אי אפשר ליצור ממנו כתובת)`);
      continue;
    }
    if (seen.has(slug)) {
      skipped.push(`${label} (מופיע פעמיים)`);
      continue;
    }
    if (pages.length >= BULK_CREATE_MAX) {
      skipped.push(`${label} (אפשר עד ${BULK_CREATE_MAX} בפעם אחת)`);
      continue;
    }
    seen.add(slug);
    pages.push({
      slug,
      query,
      title_he: title ? title.slice(0, TITLE_MAX) : defaultSeoTitle(query),
      intro_he: null,
      guide_he: null,
      faq_he: null,
      published: false,
    });
  }
  return { pages, skipped };
}
