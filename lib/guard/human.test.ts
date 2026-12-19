import { describe, expect, it } from "vitest";
import {
  HUMAN_LINKS_SCRIPT,
  HUMAN_MAX_AGE_MS,
  humanToken,
  isFreshHumanToken,
  needsHumanToken,
  passesHumanCheck,
} from "./human";

const NOW = Date.parse("2026-12-19T10:00:00Z");

describe("human token", () => {
  it("accepts a token of this minute and of the allowed age, either way", () => {
    expect(isFreshHumanToken(humanToken(NOW), NOW)).toBe(true);
    expect(isFreshHumanToken(humanToken(NOW - HUMAN_MAX_AGE_MS + 60_000), NOW)).toBe(true);
    expect(isFreshHumanToken(humanToken(NOW + HUMAN_MAX_AGE_MS - 60_000), NOW)).toBe(true);
  });

  it("rejects a missing, malformed or old token", () => {
    for (const bad of [null, undefined, "", "1", "ABC", "a-b", "zzzzzzzzz", "<script>"]) {
      expect(isFreshHumanToken(bad, NOW)).toBe(false);
    }
    expect(isFreshHumanToken(humanToken(NOW - HUMAN_MAX_AGE_MS - 120_000), NOW)).toBe(false);
    expect(isFreshHumanToken(humanToken(NOW + HUMAN_MAX_AGE_MS + 120_000), NOW)).toBe(false);
  });

  it("asks every link of the site for the token, and no link we post elsewhere", () => {
    for (const src of ["product", "reviews", "seo", "search_featured", "coupons", "other", ""]) {
      expect(needsHumanToken(src)).toBe(true);
    }
    for (const src of ["telegram", "telegram_group", "whatsapp", "whatsapp_hot", "story"]) {
      expect(needsHumanToken(src)).toBe(false);
    }
  });

  it("passes an off-site link, and a site link only with a fresh token", () => {
    expect(passesHumanCheck(new URLSearchParams("src=telegram"), NOW)).toBe(true);
    expect(passesHumanCheck(new URLSearchParams("src=product"), NOW)).toBe(false);
    expect(passesHumanCheck(new URLSearchParams(""), NOW)).toBe(false);
    expect(passesHumanCheck(new URLSearchParams(`src=product&h=${humanToken(NOW)}`), NOW)).toBe(
      true,
    );
  });
});

describe("HUMAN_LINKS_SCRIPT", () => {
  function run(target: unknown, trusted: boolean, nowMs = NOW) {
    const listeners = new Map<string, (e: unknown) => void>();
    const document = {
      addEventListener: (name: string, fn: (e: unknown) => void) => listeners.set(name, fn),
    };
    const realNow = Date.now;
    Date.now = () => nowMs;
    try {
      new Function("document", "location", HUMAN_LINKS_SCRIPT)(document, {
        origin: "https://www.matzati-il.com",
      });
      listeners.get("pointerdown")?.({ isTrusted: trusted, target });
    } finally {
      Date.now = realNow;
    }
    return listeners;
  }
  const link = (href: string) => {
    const a = { href, closest: () => a };
    return a;
  };

  it("listens for touch, mouse, keyboard, context menu and click", () => {
    expect([...run(null, true).keys()].sort()).toEqual(
      ["click", "contextmenu", "keydown", "pointerdown", "touchstart"].sort(),
    );
  });

  it("adds the minute to a /go link a person pressed, keeping its parameters", () => {
    const a = link("https://www.matzati-il.com/go/1005001?src=seo&s=abc&pos=3");
    run(a, true);
    expect(a.href).toBe(`/go/1005001?src=seo&s=abc&pos=3&h=${humanToken(NOW)}`);
    expect(passesHumanCheck(new URLSearchParams(a.href.split("?")[1]), NOW)).toBe(true);
  });

  it("leaves the link alone for a scripted event, another page or another site", () => {
    const scripted = link("https://www.matzati-il.com/go/1005001?src=seo");
    run(scripted, false);
    expect(scripted.href).toBe("https://www.matzati-il.com/go/1005001?src=seo");
    const page = link("https://www.matzati-il.com/p/1005001");
    run(page, true);
    expect(page.href).toBe("https://www.matzati-il.com/p/1005001");
    const other = link("https://example.com/go/1");
    run(other, true);
    expect(other.href).toBe("https://example.com/go/1");
  });
});
