// A buy link moves on to AliExpress only for a person who pressed it (owner request 2026-12-19).
// On 2026-12-17/18 a crawler with a browser's user agent read 7,661 /p pages in under five hours
// and followed both /go links of each (14,046 logged "clicks"; a normal day has about 44 of
// those), past robots.txt and the user-agent list of ./bots.ts. AliExpress's agreement counts
// clicks made by robots or scripts as fraud (1.7).
//
// The guard: the links in the HTML never work by themselves. A small script (HUMAN_LINKS_SCRIPT,
// in the root layout) adds `h=<the minute now>` to a /go link at the moment a real pointer, touch
// or key event reaches it; /go asks for a fresh `h` and otherwise shows a page with one button
// (a POST) instead of redirecting, with no click logged and no link resolved. A program that
// collects links from the HTML never has `h`. A person without scripts presses once more. Links we
// post outside the site (OFF_SITE_SOURCES) are not in any page a crawler reads, and pass as before.
// `h` is a time stamp only: nothing about the visitor. This stops link followers, not a program
// that drives a real browser and presses the buttons. Pure; tested in ./human.test.ts.

export const HUMAN_PARAM = "h";

/** How far a token may be from the server's clock, either way (old tabs, wrong device clocks). */
export const HUMAN_MAX_AGE_MS = 48 * 60 * 60 * 1000;

/** The minute, base 36. The script below builds the same value in the browser. */
export function humanToken(now: number): string {
  return Math.floor(now / 60_000).toString(36);
}

export function isFreshHumanToken(value: string | null | undefined, now: number): boolean {
  if (!value || !/^[0-9a-z]{1,8}$/.test(value)) return false;
  return Math.abs(now - parseInt(value, 36) * 60_000) <= HUMAN_MAX_AGE_MS;
}

/** The `src` of the links we post in Telegram, WhatsApp and Meta stories: opened from an app. */
const OFF_SITE_SOURCES: ReadonlySet<string> = new Set([
  "telegram",
  "telegram_group",
  "whatsapp",
  "whatsapp_hot",
  "story",
]);

/** Every link of the site's own pages needs the token; an unknown `src` does too. */
export function needsHumanToken(src: string): boolean {
  return !OFF_SITE_SOURCES.has(src);
}

/** Whether /go may move this request on: an off-site link, or a link a person pressed. */
export function passesHumanCheck(params: URLSearchParams, now: number): boolean {
  return (
    !needsHumanToken(params.get("src") ?? "") || isFreshHumanToken(params.get(HUMAN_PARAM), now)
  );
}

/**
 * Inline in the root layout, so it works before the page hydrates. Capture phase: it runs before
 * the browser reads the link's address, for a tap, any mouse button, the context menu, the
 * keyboard and assistive technology's click. Events made by scripts (isTrusted false) are ignored.
 */
export const HUMAN_LINKS_SCRIPT = `(function(){function mark(e){if(!e.isTrusted)return;var t=e.target;var a=t&&t.closest?t.closest("a[href]"):null;if(!a)return;try{var u=new URL(a.href);if(u.origin!==location.origin||u.pathname.indexOf("/go/")!==0)return;u.searchParams.set("${HUMAN_PARAM}",Math.floor(Date.now()/60000).toString(36));a.href=u.pathname+u.search}catch(_){}}["pointerdown","touchstart","keydown","contextmenu","click"].forEach(function(n){document.addEventListener(n,mark,{capture:true,passive:true})})})();`;
