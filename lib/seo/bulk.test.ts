import { describe, expect, it } from "vitest";
import { BULK_CREATE_MAX, defaultSeoTitle, planBulkCreate } from "./bulk";
import { TITLE_MAX } from "./schema";
import { slugFromQuery } from "./slug";

describe("defaultSeoTitle", () => {
  it("names the search and what the page is, within the title limit", () => {
    expect(defaultSeoTitle(" מטהר אוויר לבית ")).toBe(
      "מטהר אוויר לבית מאלי אקספרס, מדורגים לפי אמינות",
    );
    const long = "מילה ".repeat(12).trim();
    expect(defaultSeoTitle(long).length).toBeLessThanOrEqual(TITLE_MAX);
    expect(defaultSeoTitle(long).startsWith(long)).toBe(true);
    expect(defaultSeoTitle("א".repeat(TITLE_MAX + 20))).toHaveLength(TITLE_MAX);
  });
});

describe("planBulkCreate", () => {
  it("makes a draft per line, with the admin's title after a bar", () => {
    const plan = planBulkCreate(
      "מטהר אוויר לבית\r\n\n  מסחטת מיץ ניידת | מסחטות מיץ ניידות שכדאי להכיר \n",
    );
    expect(plan.skipped).toEqual([]);
    expect(plan.pages).toEqual([
      {
        slug: slugFromQuery("מטהר אוויר לבית"),
        query: "מטהר אוויר לבית",
        title_he: defaultSeoTitle("מטהר אוויר לבית"),
        intro_he: null,
        guide_he: null,
        faq_he: null,
        published: false,
      },
      {
        slug: slugFromQuery("מסחטת מיץ ניידת"),
        query: "מסחטת מיץ ניידת",
        title_he: "מסחטות מיץ ניידות שכדאי להכיר",
        intro_he: null,
        guide_he: null,
        faq_he: null,
        published: false,
      },
    ]);
  });

  it("skips a repeated line, a line without a search and lines past the limit", () => {
    const plan = planBulkCreate("מטען לרכב\nמטען  לרכב\n| רק כותרת");
    expect(plan.pages.map((p) => p.query)).toEqual(["מטען לרכב"]);
    expect(plan.skipped).toHaveLength(2);
    const many = planBulkCreate(
      Array.from({ length: BULK_CREATE_MAX + 3 }, (_, i) => `מוצר מספר ${"א".repeat(i + 1)}`).join(
        "\n",
      ),
    );
    expect(many.pages).toHaveLength(BULK_CREATE_MAX);
    expect(many.skipped).toHaveLength(3);
  });

  it("gives nothing for empty text", () => {
    expect(planBulkCreate(" \n\n")).toEqual({ pages: [], skipped: [] });
  });
});
