"use server";
// Hide a search from the public recent-searches page (/searches), or bring it back. Every action
// checks requireAdmin() itself: actions are reachable by a direct POST, so the guarded /admin
// layout is not enough. The bound query_norm comes from the client, so it is validated here.
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { hideRecentSearch, queryNormSchema, restoreRecentSearch } from "@/lib/recent/queries";
import { cleanRecentText } from "@/lib/recent/params";
import { RECENT_TAG } from "@/lib/recent/types";
import { BULK_HIDE_MAX } from "./bulk-form";

const UNKNOWN_SEARCH = "לא זיהינו את החיפוש הזה. רעננו את הדף ונסו שוב.";

function logError(where: string, err: unknown) {
  // Name and message only. Our errors name missing env keys, never their values.
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[admin-searches] ${where}: ${text.slice(0, 300)}`);
}

/**
 * Everything that shows recent searches: /searches, the home strip and the admin list. The home
 * strip reads through RECENT_TAG, so no revalidatePath("/"): the home page renders per visit, and
 * expiring its path would drop the cached hot lists it reads too.
 */
function revalidateRecent() {
  updateTag(RECENT_TAG);
  revalidatePath("/searches");
  revalidatePath("/admin/searches");
}

export interface SearchActionState {
  error: string | null;
}

/**
 * Hides every search with this normalized text, for useActionState (bound with the query_norm;
 * the state and form data it also receives are not needed).
 */
export async function hideSearchAction(queryNorm: string): Promise<SearchActionState> {
  await requireAdmin();
  const parsed = queryNormSchema.safeParse(queryNorm);
  if (!parsed.success) return { error: UNKNOWN_SEARCH };
  try {
    await hideRecentSearch(parsed.data);
  } catch (err) {
    logError("hide", err);
    return { error: "לא הצלחנו להסתיר את החיפוש. נסו שוב בעוד רגע." };
  }
  revalidateRecent();
  redirect("/admin/searches?status=hidden");
}

/** Lists a hidden search again. Bound with the query_norm, like above. */
export async function restoreSearchAction(queryNorm: string): Promise<SearchActionState> {
  await requireAdmin();
  const parsed = queryNormSchema.safeParse(queryNorm);
  if (!parsed.success) return { error: UNKNOWN_SEARCH };
  try {
    await restoreRecentSearch(parsed.data);
  } catch (err) {
    logError("restore", err);
    return { error: "לא הצלחנו להחזיר את החיפוש. נסו שוב בעוד רגע." };
  }
  revalidateRecent();
  redirect("/admin/searches?status=restored");
}

/**
 * Hides every marked search (the rows' checkboxes, name "norm"), for a plain form action. Each
 * value is validated like a single hide; unknown ones are dropped. Returns to the list with the
 * same text filter.
 */
export async function bulkHideSearchesAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const norms = [
    ...new Set(formData.getAll("norm").filter((v): v is string => typeof v === "string")),
  ]
    .flatMap((v) => {
      const parsed = queryNormSchema.safeParse(v);
      return parsed.success ? [parsed.data] : [];
    })
    .slice(0, BULK_HIDE_MAX);
  const q = formData.get("q");
  const text = cleanRecentText(typeof q === "string" ? q : "");
  const back = (status: string) =>
    `/admin/searches?status=${status}${text ? `&q=${encodeURIComponent(text)}` : ""}`;
  if (norms.length === 0) redirect(back("none"));
  let failed = false;
  try {
    await Promise.all(norms.map((n) => hideRecentSearch(n)));
  } catch (err) {
    logError("bulk-hide", err);
    failed = true;
  }
  // Some may have been hidden before the failure, so the lists are refreshed either way.
  revalidateRecent();
  redirect(back(failed ? "bulkFailed" : "hiddenMany"));
}
