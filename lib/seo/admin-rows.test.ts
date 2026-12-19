import { describe, expect, it } from "vitest";
import {
  countByFilter,
  lacksContent,
  matchesFilter,
  visibleRows,
  type SeoAdminRow,
} from "./admin-rows";

function row(over: Partial<SeoAdminRow>): SeoAdminRow {
  return {
    slug: "a",
    title: "כותרת",
    query: "חיפוש",
    published: true,
    state: "fresh",
    updatedAt: "2026-12-01T00:00:00.000Z",
    shown: 20,
    total: 20,
    resultsAt: "2026-12-18T00:00:00.000Z",
    preparing: null,
    note: null,
    attemptedAt: null,
    incomplete: false,
    checks: [
      { id: "title", ok: true, text: "" },
      { id: "products", ok: true, text: "" },
    ],
    passed: 2,
    ...over,
  };
}

const rows = [
  row({ slug: "fresh", title: "אוזניות לריצה", query: "אוזניות לריצה" }),
  row({
    slug: "draft",
    title: "מטען לרכב",
    published: false,
    state: "draft",
    shown: 0,
    resultsAt: null,
    updatedAt: "2026-12-10T00:00:00.000Z",
  }),
  row({
    slug: "stale",
    title: "כבל טעינה",
    state: "stale",
    shown: 8,
    resultsAt: "2026-11-01T00:00:00.000Z",
  }),
  row({
    slug: "attention",
    title: "מנורת לילה",
    state: "attention",
    shown: 12,
    resultsAt: "2026-10-15T00:00:00.000Z",
  }),
  row({
    slug: "empty",
    title: "שעון חכם",
    state: "empty",
    shown: 0,
    resultsAt: null,
    checks: [
      { id: "guide", ok: false, text: "" },
      { id: "products", ok: false, text: "" },
    ],
    passed: 0,
  }),
];

describe("filters", () => {
  it("counts every filter", () => {
    expect(countByFilter(rows)).toEqual({
      all: 5,
      published: 4,
      draft: 1,
      attention: 2,
      stale: 1,
      content: 1,
    });
  });

  it("counts missing products as attention, not as missing content", () => {
    const onlyProducts = row({ checks: [{ id: "products", ok: false, text: "" }], passed: 0 });
    expect(lacksContent(onlyProducts)).toBe(false);
    expect(matchesFilter(onlyProducts, "content")).toBe(false);
  });
});

describe("visibleRows", () => {
  const slugs = (opts: Parameters<typeof visibleRows>[1]) =>
    visibleRows(rows, opts).map((r) => r.slug);

  it("searches the title, the query and the address", () => {
    expect(slugs({ text: " אוזניות ", filter: "all", sort: "title" })).toEqual(["fresh"]);
    expect(slugs({ text: "STALE", filter: "all", sort: "title" })).toEqual(["stale"]);
    expect(slugs({ text: "אין כזה", filter: "all", sort: "title" })).toEqual([]);
  });

  it("sorts by the last save, the oldest results, the fewest products and the checks", () => {
    expect(slugs({ text: "", filter: "all", sort: "saved" })[0]).toBe("draft");
    expect(slugs({ text: "", filter: "published", sort: "results" })).toEqual([
      "empty",
      "attention",
      "stale",
      "fresh",
    ]);
    expect(slugs({ text: "", filter: "published", sort: "products" })).toEqual([
      "empty",
      "stale",
      "attention",
      "fresh",
    ]);
    expect(slugs({ text: "", filter: "all", sort: "checks" })[0]).toBe("empty");
  });
});
