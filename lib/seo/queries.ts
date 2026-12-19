// Reads for public pages and writes for the admin (service role, after requireAdmin()).
// Public reads use the anon key on purpose: RLS ("anon may only select published seo pages") then
// guards them too, so a bug in a filter here can never publish a draft. The query builders live
// in lib/seo/db.ts and are tested with a fake client.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { serviceClient } from "@/lib/supabase/server";
import {
  existingSlugs,
  insertSeoPage,
  isMissingColumnError,
  removeSeoPage,
  removeSeoPages,
  selectAllSeoPages,
  selectPublishedSeoPage,
  selectPublishedSeoPages,
  selectPublishedSnapshot,
  selectSeoPage,
  selectSnapshotStatuses,
  setSeoPagesPublished,
  updateSeoPage,
  type SeoPage,
  type SeoPageInput,
  type SnapshotStatusRow,
  type StoredSnapshot,
} from "./db";
import type { RelatedPage } from "./content";
import { validateSeoInput, type SeoFieldErrors } from "./schema";

export {
  SeoDbError,
  SeoPageNotFoundError,
  SeoSlugTakenError,
  type SeoPage,
  type SeoPageInput,
  type SnapshotStatusRow,
} from "./db";

/** saveSeoPage was given input that fails validation. `errors` are Hebrew, per field. */
export class SeoValidationError extends Error {
  constructor(readonly errors: SeoFieldErrors) {
    super(`invalid seo page input: ${Object.keys(errors).join(", ")}`);
    this.name = "SeoValidationError";
  }
}

/** Cache tag for everything derived from published landing pages (the home list). */
export const SEO_TAG = "seo-pages";
/** How many landing pages the home page links to. */
export const POPULAR_LIMIT = 8;

let anonClient: SupabaseClient | undefined;

/** Anon-key client for public reads: RLS applies, no session is stored or refreshed. */
function publicClient(): SupabaseClient {
  if (anonClient) return anonClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  anonClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return anonClient;
}

function logError(where: string, err: unknown) {
  // Name and message only: no stack traces, and our errors never carry secret values.
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[seo] ${where}: ${text.slice(0, 300)}`);
}

// Public reads.

/** The published landing page for this slug, or null. Throws when the database fails. */
export async function getPublishedSeoPage(slug: string): Promise<SeoPage | null> {
  return selectPublishedSeoPage(publicClient(), slug);
}

/** Every published landing page, newest first (sitemap). Throws when the database fails. */
export async function listPublishedSeoPages(): Promise<SeoPage[]> {
  return selectPublishedSeoPages(publicClient());
}

export interface PopularSearch {
  slug: string;
  title_he: string;
}

// Errors are thrown inside, so a failure is never cached; popularSearches() turns it into [].
const cachedPopular = unstable_cache(
  async (): Promise<PopularSearch[]> =>
    (await selectPublishedSeoPages(publicClient(), POPULAR_LIMIT)).map(({ slug, title_he }) => ({
      slug,
      title_he,
    })),
  ["popular-seo-pages"],
  // An hour (2026-10-14): read by the home page, cached an hour; the admin's saves expire it.
  { revalidate: 3600, tags: [SEO_TAG] },
);

/**
 * Up to 8 published landing pages for the home "חיפושים פופולריים" list. Cached for 10 minutes
 * and refreshed at once when an admin changes a page. A failure reads as "none", so the home page
 * simply hides the section.
 */
export async function popularSearches(): Promise<PopularSearch[]> {
  try {
    return await cachedPopular();
  } catch (err) {
    logError("popular", err);
    return [];
  }
}

/**
 * The stored results of a published landing page (lib/seo/snapshot.ts), or null. Throws when the
 * database fails, so a hiccup is never rendered as a page without its results; before the
 * snapshot migration is applied (no such columns) it reads as "nothing stored".
 */
export async function getPublishedSnapshot(slug: string): Promise<StoredSnapshot | null> {
  try {
    return await selectPublishedSnapshot(publicClient(), slug);
  } catch (err) {
    if (!isMissingColumnError(err)) throw err;
    logError("snapshot", err);
    return null;
  }
}

// Thrown inside, so a failure is never cached; publishedSeoIndex() turns it into [].
const cachedIndex = unstable_cache(
  async (): Promise<RelatedPage[]> =>
    (await selectPublishedSeoPages(publicClient())).map(({ slug, query, title_he }) => ({
      slug,
      query,
      title_he,
    })),
  ["published-seo-index"],
  { revalidate: 3600, tags: [SEO_TAG] },
);

/**
 * Every published landing page (slug, query, title), newest first, for the "חיפושים דומים" links
 * under a page. Cached an hour and expired by the admin's saves; a failure reads as none.
 */
export async function publishedSeoIndex(): Promise<RelatedPage[]> {
  try {
    return await cachedIndex();
  } catch (err) {
    logError("index", err);
    return [];
  }
}

// Admin (callers must have passed requireAdmin()).

export async function listAllSeoPages(): Promise<SeoPage[]> {
  return selectAllSeoPages(serviceClient());
}

/** Every page's stored results and last refresh, by slug. Throws when the database fails. */
export async function listSnapshotStatuses(): Promise<Map<string, SnapshotStatusRow>> {
  return selectSnapshotStatuses(serviceClient());
}

export async function getSeoPage(slug: string): Promise<SeoPage | null> {
  return selectSeoPage(serviceClient(), slug);
}

/**
 * Creates (originalSlug undefined) or updates the page stored under originalSlug, which the input
 * may rename. Returns the saved page.
 */
export async function saveSeoPage(input: SeoPageInput, originalSlug?: string): Promise<SeoPage> {
  // Validated again here: this is the last stop before the service-role write.
  const checked = validateSeoInput(input);
  if (!checked.ok) throw new SeoValidationError(checked.errors);
  const db = serviceClient();
  return originalSlug === undefined
    ? insertSeoPage(db, checked.input)
    : updateSeoPage(db, originalSlug, checked.input);
}

export async function deleteSeoPage(slug: string): Promise<void> {
  return removeSeoPage(serviceClient(), slug);
}

/** Deletes several pages; returns how many went. */
export async function deleteSeoPages(slugs: readonly string[]): Promise<number> {
  return removeSeoPages(serviceClient(), slugs);
}

/** Publishes or unpublishes several pages; returns the slugs it changed. */
export async function publishSeoPages(
  slugs: readonly string[],
  published: boolean,
): Promise<string[]> {
  return setSeoPagesPublished(serviceClient(), slugs, published);
}

/** The slugs of a list that are already taken. */
export async function takenSlugs(slugs: readonly string[]): Promise<string[]> {
  return existingSlugs(serviceClient(), slugs);
}
