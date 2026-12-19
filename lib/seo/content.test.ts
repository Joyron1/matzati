import { describe, expect, it } from "vitest";
import {
  parseFaq,
  parseGuide,
  priceRange,
  relatedPages,
  SEO_CHECK_LIMITS,
  seoChecks,
} from "./content";

describe("parseGuide", () => {
  it("reads headings, paragraphs and lists", () => {
    const guide = parseGuide(
      "פתיחה בלי כותרת\n\n## מה לבדוק\nשורה אחת\n- גודל\n- חומר\n\n## משלוח\r\nכמה זמן זה לוקח",
    );
    expect(guide).toEqual([
      { heading: null, blocks: [{ type: "p", text: "פתיחה בלי כותרת" }] },
      {
        heading: "מה לבדוק",
        blocks: [
          { type: "p", text: "שורה אחת" },
          { type: "ul", items: ["גודל", "חומר"] },
        ],
      },
      { heading: "משלוח", blocks: [{ type: "p", text: "כמה זמן זה לוקח" }] },
    ]);
  });

  it("drops a heading without text and gives nothing for empty text", () => {
    expect(parseGuide("## רק כותרת")).toEqual([]);
    expect(parseGuide(null)).toEqual([]);
    expect(parseGuide("  \n\n")).toEqual([]);
  });
});

describe("parseFaq", () => {
  it("reads a question and its answer per block, without the prefixes", () => {
    expect(
      parseFaq("ש: כמה זמן המשלוח?\nת: בדרך כלל כמה שבועות.\n\nיש אחריות?\nתלוי במוכר.\nבדקו בדף."),
    ).toEqual([
      { q: "כמה זמן המשלוח?", a: "בדרך כלל כמה שבועות." },
      { q: "יש אחריות?", a: "תלוי במוכר. בדקו בדף." },
    ]);
  });

  it("skips a question without an answer", () => {
    expect(parseFaq("שאלה בלי תשובה?\n\nשאלה?\nתשובה.")).toEqual([{ q: "שאלה?", a: "תשובה." }]);
    expect(parseFaq(undefined)).toEqual([]);
  });
});

describe("priceRange", () => {
  it("gives the lowest and highest price of the priced products", () => {
    expect(
      priceRange([
        { price_ils: 30, price_is_approx: false },
        { price_ils: 12.5, price_is_approx: true },
        { price_ils: 0, price_is_approx: false },
      ]),
    ).toEqual({ min: 12.5, max: 30, count: 2, approx: true });
  });

  it("is null without a priced product", () => {
    expect(priceRange([])).toBeNull();
    expect(priceRange([{ price_ils: 0, price_is_approx: false }])).toBeNull();
  });
});

describe("relatedPages", () => {
  const all = [
    { slug: "a", query: "אוזניות לריצה", title_he: "א" },
    { slug: "b", query: "מטען לרכב", title_he: "ב" },
    { slug: "c", query: "אוזניות בלוטות לילדים", title_he: "ג" },
    { slug: "d", query: "מחזיק טלפון לרכב", title_he: "ד" },
  ];

  it("puts pages that share words first, never the page itself, within the limit", () => {
    expect(relatedPages("a", "אוזניות לריצה", all, 2).map((p) => p.slug)).toEqual(["c", "b"]);
    expect(relatedPages("b", "מטען לרכב", all).map((p) => p.slug)).toEqual(["d", "a", "c"]);
  });
});

describe("seoChecks", () => {
  const words = (n: number) => Array.from({ length: n }, () => "מילה").join(" ");
  const good = {
    query: "אוזניות לריצה",
    title_he: "אוזניות לריצה מאלי אקספרס, מדורגות לפי אמינות",
    intro_he: "א".repeat(SEO_CHECK_LIMITS.introMin),
    guide_he: `## ראשון\n${words(50)}\n## שני\n${words(40)}`,
    faq_he: "א?\nכן.\n\nב?\nכן.\n\nג?\nכן.",
  };

  it("passes a page with a title, intro, guide, questions and products", () => {
    const checks = seoChecks(good, 20);
    expect(checks.map((c) => c.id)).toEqual([
      "title",
      "keyword",
      "intro",
      "guide",
      "faq",
      "products",
    ]);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("names what is missing", () => {
    const failed = seoChecks(
      {
        query: "אוזניות לריצה",
        title_he: "כותרת אחרת",
        intro_he: null,
        guide_he: null,
        faq_he: "א?\nכן.",
      },
      3,
    )
      .filter((c) => !c.ok)
      .map((c) => c.id);
    expect(failed).toEqual(["keyword", "intro", "guide", "faq", "products"]);
  });

  it("flags a title longer than Google shows", () => {
    const title = `אוזניות לריצה ${"א".repeat(SEO_CHECK_LIMITS.titleMax)}`;
    expect(seoChecks({ ...good, title_he: title }, 20).find((c) => c.id === "title")?.ok).toBe(
      false,
    );
  });
});
