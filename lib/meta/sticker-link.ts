/** An AliExpress product id in a pasted link (AliExpress or our /p page) or on its own. */
export function productIdIn(input: string): string | null {
  const m =
    input.match(/aliexpress\.[a-z.]+\/item\/(?:[^/?#]*?)(\d{6,20})\.html/i) ??
    input.match(/matzati[a-z.-]*\/p\/(\d{6,20})/i) ??
    input.trim().match(/^(\d{6,20})$/);
  return m ? m[1] : null;
}

/** Our affiliate redirect (/go/<id>), the only sticker link that needs "קישור שותפים" on it. */
export function isAffiliateLink(url: string | null | undefined): boolean {
  return Boolean(url && /^https:\/\/[^/]+\/go\//i.test(url));
}

/**
 * What the owner does with a manual story (owner request 2026-11-15): "קישור שותפים" only on an
 * affiliate link, never on a link to the site itself; no sticker when there is no link.
 */
export function manualStoryHint(url: string | null | undefined): string {
  if (!url) return "העלו סטורי מהאפליקציה.";
  if (isAffiliateLink(url)) return "העלו סטורי מהאפליקציה, הוסיפו מדבקת קישור וכתבו עליו ״קישור שותפים״.";
  return "העלו סטורי מהאפליקציה והוסיפו מדבקת קישור.";
}
