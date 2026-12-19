// /go never sends a crawler or script to the affiliate link, and logs no click for it.
import { beforeEach, describe, expect, it, vi } from "vitest";

const clickOut = vi.fn();
vi.mock("@/lib/search/server", () => ({
  clickOut: (...args: unknown[]) => clickOut(...args),
  clickRefFrom: () => ({ searchUid: null, position: null }),
}));
vi.mock("@/lib/settings/queries", () => ({
  publicSettings: async () => ({ measurementId: null, metaPixelId: null }),
}));

const { GET, POST } = await import("./route");
const { humanToken } = await import("@/lib/guard/human");

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

function request(userAgent: string, query = `src=seo&h=${humanToken(Date.now())}`) {
  const url = new URL(`https://www.matzati-il.com/go/1005001?${query}`);
  return {
    nextUrl: url,
    headers: new Headers({ "user-agent": userAgent }),
  } as unknown as Parameters<typeof GET>[0];
}
const ctx = { params: Promise.resolve({ productId: "1005001" }) } as Parameters<typeof GET>[1];

describe("GET /go/[productId]", () => {
  beforeEach(() => {
    clickOut.mockReset();
    clickOut.mockResolvedValue("https://s.click.aliexpress.com/e/_abc");
  });

  it("gives a crawler a page without the affiliate link, and logs no click", async () => {
    for (const ua of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)",
      "python-requests/2.32",
      "",
    ]) {
      const res = await GET(request(ua), ctx);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      const html = await res.text();
      expect(html).not.toContain("aliexpress.com");
      expect(html).toContain('href="/p/1005001"');
      expect(res.headers.get("x-robots-tag")).toContain("noindex");
    }
    expect(clickOut).not.toHaveBeenCalled();
  });

  it("sends a person who pressed the link to the affiliate link and logs the click", async () => {
    const res = await GET(request(CHROME), ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://s.click.aliexpress.com/e/_abc");
    expect(clickOut).toHaveBeenCalledOnce();
  });

  it("gives a site link followed without a press a button, and logs no click", async () => {
    // The crawler of 2026-12-17/18: a browser's user agent, the links exactly as in the HTML.
    for (const query of ["src=product", "src=reviews", "src=seo&s=abc&pos=2", "src=seo&h=1", ""]) {
      const res = await GET(request(CHROME, query), ctx);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-robots-tag")).toContain("noindex");
      const html = await res.text();
      expect(html).not.toContain("aliexpress.com");
      expect(html).toContain('<form method="post" action="/go/1005001');
      expect(html).not.toMatch(/[?;]h=/);
    }
    expect(clickOut).not.toHaveBeenCalled();
  });

  it("keeps the click's own parameters in the button's address", async () => {
    const html = await (await GET(request(CHROME, "src=seo&s=abc&pos=2&x=1"), ctx)).text();
    expect(html).toContain('action="/go/1005001?src=seo&amp;s=abc&amp;pos=2"');
  });

  it("moves a link we posted outside the site on without a press mark", async () => {
    for (const src of ["telegram", "telegram_group", "whatsapp", "whatsapp_hot", "story"]) {
      const res = await GET(request(CHROME, `src=${src}`), ctx);
      expect(res.status).toBe(302);
    }
    expect(clickOut).toHaveBeenCalledTimes(5);
  });

  it("answers the button's POST with a 303 to the affiliate link, and logs the click", async () => {
    const res = await POST(request(CHROME, "src=product"), ctx);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://s.click.aliexpress.com/e/_abc");
    expect(clickOut).toHaveBeenCalledOnce();
  });

  it("never moves a crawler on from a POST", async () => {
    const res = await POST(request("python-requests/2.32", "src=product"), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(clickOut).not.toHaveBeenCalled();
  });
});
