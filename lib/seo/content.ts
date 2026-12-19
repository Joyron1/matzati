// The written content of an SEO landing page (owner request 2026-12-19: H2 sections, texts and
// keywords by the rules of organic SEO): the admin's buying guide and questions, the price range
// of the products shown, the pages linked as similar searches, and the admin list's checks.
// Pure and client-safe. Every number comes from the page's stored products; the guide and the
// answers are the admin's words and state no price.
import type { ResultProduct } from "@/lib/types";

export const GUIDE_MAX = 4000;
export const FAQ_MAX = 3000;
/** Similar searches linked under a page. */
export const RELATED_LIMIT = 8;

export type GuideBlock = { type: "p"; text: string } | { type: "ul"; items: string[] };

export interface GuideSection {
  /** Null for text written before the first "## " line: the page gives it its own heading. */
  heading: string | null;
  blocks: GuideBlock[];
}

const lines = (text: string | null | undefined) =>
  (text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim());

/**
 * The guide's simple markup: a line "## כותרת" starts a section (an H2 on the page), lines
 * starting with "- " are a list, every other line is a paragraph. Empty sections are dropped.
 */
export function parseGuide(text: string | null | undefined): GuideSection[] {
  const sections: GuideSection[] = [];
  let current: GuideSection = { heading: null, blocks: [] };
  const push = () => {
    if (current.blocks.length) sections.push(current);
  };
  for (const line of lines(text)) {
    if (!line) continue;
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      push();
      current = { heading: heading[1].trim(), blocks: [] };
      continue;
    }
    const item = line.match(/^[-*•]\s+(.+)$/);
    if (item) {
      const last = current.blocks.at(-1);
      if (last?.type === "ul") last.items.push(item[1].trim());
      else current.blocks.push({ type: "ul", items: [item[1].trim()] });
      continue;
    }
    current.blocks.push({ type: "p", text: line });
  }
  push();
  return sections;
}

export interface FaqItem {
  q: string;
  a: string;
}

/**
 * Questions and answers: blocks separated by an empty line, the first line of a block the
 * question, the rest its answer ("ש:" / "ת:" prefixes are allowed and removed). A block without
 * an answer is dropped.
 */
export function parseFaq(text: string | null | undefined): FaqItem[] {
  const items: FaqItem[] = [];
  let block: string[] = [];
  const push = () => {
    const [first, ...rest] = block;
    block = [];
    if (!first || rest.length === 0) return;
    const q = first.replace(/^(ש|שאלה|q)\s*[:：]\s*/i, "").trim();
    const a = rest
      .join(" ")
      .replace(/^(ת|תשובה|a)\s*[:：]\s*/i, "")
      .trim();
    if (q && a) items.push({ q, a });
  };
  for (const line of lines(text)) {
    if (line) block.push(line);
    else push();
  }
  push();
  return items;
}

export interface PriceRange {
  min: number;
  max: number;
  count: number;
  /** A price converted from USD by us is among them. */
  approx: boolean;
}

/** The lowest and highest price among the products shown; null without a positive price. */
export function priceRange(
  products: Pick<ResultProduct, "price_ils" | "price_is_approx">[],
): PriceRange | null {
  const priced = products.filter((p) => Number.isFinite(p.price_ils) && p.price_ils > 0);
  if (priced.length === 0) return null;
  const prices = priced.map((p) => p.price_ils);
  return {
    min: Math.min(...prices),
    max: Math.max(...prices),
    count: priced.length,
    approx: priced.some((p) => p.price_is_approx),
  };
}

// Words that say nothing about the product: two pages sharing only these are not similar.
const STOP = new Set([
  "של", "עם", "בלי", "על", "עד", "או", "גם", "לא", "כל", "מאלי", "אקספרס", "אלי", "מדורגים",
  "לפי", "אמינות", "בן", "בת", "בני", "לילד", "לילדה", "לילדים", "לבית", "קטן", "קטנים", "גדול",
]);

/** A word without its one-letter prefix (ל/ב/ה/ו/מ/כ/ש), so "לרכב" and "רכב" meet. */
function stem(word: string): string {
  return word.length > 3 && /^[לבהומכש]/.test(word) ? word.slice(1) : word;
}

export function contentWords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^א-תa-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w));
  return new Set(words.map(stem));
}

export interface RelatedPage {
  slug: string;
  query: string;
  title_he: string;
}

/**
 * Other published pages to link under a page: those sharing the most words with its query first,
 * then the rest in the order given (newest first), so every page links out and is linked to.
 */
export function relatedPages(
  slug: string,
  query: string,
  all: RelatedPage[],
  limit: number = RELATED_LIMIT,
): RelatedPage[] {
  const own = contentWords(query);
  return all
    .filter((p) => p.slug !== slug)
    .map((p, i) => {
      let shared = 0;
      for (const w of contentWords(p.query)) if (own.has(w)) shared++;
      return { p, shared, i };
    })
    .sort((a, b) => b.shared - a.shared || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.p);
}

/** The anchor text of a link to a page: its query ("אוזניות אלחוטיות"), not its long title. */
export function relatedLabel(page: Pick<RelatedPage, "query" | "title_he">): string {
  return page.query.trim() || page.title_he;
}

// The admin list's checks.

export const SEO_CHECK_LIMITS = {
  /** Search results cut a title at about 60 characters; " | מצאתי" (8) is added to ours. */
  titleMax: 60,
  introMin: 120,
  introMax: 320,
  guideMinWords: 80,
  guideMinSections: 2,
  faqMin: 3,
  productsMin: 10,
} as const;

export type SeoCheckId = "title" | "keyword" | "intro" | "guide" | "faq" | "products";

export interface SeoCheck {
  id: SeoCheckId;
  ok: boolean;
  /** Hebrew: what is fine or what to fix. */
  text: string;
}

export interface CheckablePage {
  query: string;
  title_he: string;
  intro_he: string | null;
  guide_he: string | null;
  faq_he: string | null;
}

/** The query's words that matter all appear in the text (prefix letters ignored). */
function holdsKeyword(text: string, query: string): boolean {
  const inText = contentWords(text);
  const wanted = [...contentWords(query)];
  return wanted.length > 0 && wanted.every((w) => inText.has(w));
}

/** The checks of one page for the admin list; `shown` is how many products the page shows. */
export function seoChecks(page: CheckablePage, shown: number): SeoCheck[] {
  const L = SEO_CHECK_LIMITS;
  const title = page.title_he.trim();
  const intro = page.intro_he?.trim() ?? "";
  const guide = parseGuide(page.guide_he);
  const guideWords = guide
    .flatMap((s) => s.blocks)
    .flatMap((b) => (b.type === "p" ? [b.text] : b.items))
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  const faq = parseFaq(page.faq_he);
  return [
    {
      id: "title",
      ok: title.length <= L.titleMax,
      text:
        title.length <= L.titleMax
          ? `כותרת באורך ${title.length} תווים`
          : `הכותרת ארוכה (${title.length} תווים): גוגל חותך אחרי כ־${L.titleMax}`,
    },
    {
      id: "keyword",
      ok: holdsKeyword(title, page.query),
      text: holdsKeyword(title, page.query)
        ? "מילות החיפוש מופיעות בכותרת"
        : "מילות החיפוש לא מופיעות בכותרת",
    },
    {
      id: "intro",
      ok: intro.length >= L.introMin && intro.length <= L.introMax,
      text: !intro
        ? "אין פתיח (הוא גם תיאור הדף בגוגל)"
        : intro.length < L.introMin
          ? `הפתיח קצר (${intro.length} תווים, כדאי ${L.introMin} ומעלה)`
          : intro.length > L.introMax
            ? `הפתיח ארוך (${intro.length} תווים, כדאי עד ${L.introMax})`
            : `פתיח באורך ${intro.length} תווים`,
    },
    {
      id: "guide",
      ok: guide.length >= L.guideMinSections && guideWords >= L.guideMinWords,
      text:
        guide.length === 0
          ? "אין מדריך קנייה (כותרות H2 וטקסט)"
          : guide.length < L.guideMinSections || guideWords < L.guideMinWords
            ? `מדריך קצר: ${guide.length} כותרות, ${guideWords} מילים (כדאי ${L.guideMinSections} כותרות ו־${L.guideMinWords} מילים)`
            : `מדריך קנייה: ${guide.length} כותרות, ${guideWords} מילים`,
    },
    {
      id: "faq",
      ok: faq.length >= L.faqMin,
      text:
        faq.length === 0
          ? "אין שאלות ותשובות"
          : faq.length < L.faqMin
            ? `רק ${faq.length} שאלות (כדאי ${L.faqMin} ומעלה)`
            : `${faq.length} שאלות ותשובות`,
    },
    {
      id: "products",
      ok: shown >= L.productsMin,
      text:
        shown === 0
          ? "אין מוצרים שמורים: הדף לא נכנס לאינדקס"
          : shown < L.productsMin
            ? `רק ${shown} מוצרים בדף (כדאי ${L.productsMin} ומעלה)`
            : `${shown} מוצרים בדף`,
    },
  ];
}
