// What /go answers when a site link arrives without the mark of a person's press
// (lib/guard/human.ts): a page with one button. The button is a POST to the same address, which
// logs the click and moves on; the page itself holds no affiliate link, logs nothing and resolves
// nothing. A person sees it only without scripts, or from a link copied more than two days ago.
import { AFFILIATE_NOTE, BUY_LABEL } from "@/lib/copy";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** `action` and `back.href` are paths built by the route from validated parts. */
export function confirmResponse({
  action,
  back,
}: {
  action: string;
  back: { href: string; label: string };
}): Response {
  const html = `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex, nofollow">
<title>המשך לאלי אקספרס</title>
</head>
<body style="font-family: system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem; text-align: center; line-height: 1.6">
<h1>ממשיכים לאלי אקספרס?</h1>
<form method="post" action="${escapeHtml(action)}">
<button type="submit" style="font: inherit; font-weight: 700; min-height: 3rem; padding: 0.75rem 1.5rem; border-radius: 999px; cursor: pointer">${escapeHtml(BUY_LABEL)}</button>
</form>
<p><a href="${escapeHtml(AFFILIATE_NOTE.href)}">${escapeHtml(AFFILIATE_NOTE.label)}</a></p>
<p><a href="${escapeHtml(back.href)}">${escapeHtml(back.label)}</a></p>
</body>
</html>
`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

/** The same address without the token, keeping only /go's own parameters. */
export function confirmAction(path: string, params: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const name of ["src", "s", "pos"]) {
    const value = params.get(name);
    if (value) kept.set(name, value);
  }
  const query = kept.toString();
  return query ? `${path}?${query}` : path;
}

/** A form POST is answered with 303, so the browser fetches AliExpress with GET. */
export function afterPost(res: Response): Response {
  if (res.status !== 302) return res;
  return new Response(null, { status: 303, headers: res.headers });
}
