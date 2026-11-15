// The product finder's writer (owner requests 2026-10-19 and 10-23): one LLM call writes a selling
// Hebrew Telegram post and a one-line reason for each candidate, from the product's data only: its
// title (AliExpress gives affiliates no description, so the benefits come from the features the
// title names), price, discount, feedback, sales, and the coupons valid for it (AliExpress's own
// promo code and the owner's coupons). Code checks every text (numbers grounded in the data,
// Hebrew, length, no link, no commission) and falls back to a post built from the data.
import { z } from "zod";
import type { AliProduct } from "@/lib/aliexpress/schemas";
import { catalogByFirstLevel } from "@/lib/catalog/categories";
import { numbersAreGrounded } from "@/lib/llm/numbers";
import type { LlmProvider, LlmUsage } from "@/lib/llm/provider";
import { hotTitle } from "@/lib/product-title";

export const POST_MIN = 120;
/** A post goes out with at least this many "✅" lines (owner request 2026-11-04). */
export const MIN_BENEFITS = 3;
/** Telegram's caption limit is 1,024 with the disclosure the client adds (lib/telegram/client.ts). */
export const POST_MAX = 900;
/** agent_candidates keeps post_he up to this long (lib/agents/store.ts). */
const STORED_MAX = 1000;
export const WHY_MAX = 200;
/** Products per writer call; the calls of a run go in parallel, so a run stays within 60 s. */
export const WRITE_BATCH = 3;
/** Output cap of one call: room for adaptive thinking on the larger models and 3 posts. */
export const WRITE_TOKENS = 5_000;

export const FINDER_SYSTEM = `You are the copywriter of an Israeli Telegram channel of AliExpress deals. For each product you get its title (Hebrew machine translation or English; it lists the product's features), its category and a few numbers. Write the part of the post that makes people want to buy: natural, lively, fluent Hebrew, plural and gender-neutral (never singular address). Translate an English title and fix a machine translation's wording: the post never repeats the title as it is. Latin letters only for a brand, a model or a unit.

post_he has exactly two blocks, in this order, separated by an empty line (owner's format, 2026-11-04):
1. The product: a short excited hook line ending with "!!!" or an emoji, naming the product in Hebrew (e.g. "הרמקול שעושה מסיבה בכל מקום 🔊"), then 2-3 lines saying what the product is, what it does for the buyer and who it is for, with its brand and main specs as the title names them.
2. Why it is worth it: 3 to 5 lines, each starting with "✅": a feature the title names, said as what it gives the buyer (a fleece lining keeps warm, a loop strap adjusts without holes). Use only features the title names; never invent a material, size, spec, use or result the title does not state. When the title names few features, say the same feature's other gains (who it suits, when it is used), never a new fact.
Then one last line ending with "👇": a short call to action that sends people to the deal below it. Prices on AliExpress changing often is true and allowed; any invented scarcity or deadline ("רק היום", "נשארו מעט") is forbidden.

Code adds the deal under your text from AliExpress's current data: price before and after the discount, coupon, final price, shipping, sales, feedback and the link. So never write a price, discount, coupon, shipping, sales or feedback number, and no link.
Between 250 and 550 characters. No hashtags, no "הכי זול"/"הכי טוב"/"מומלץ ביותר" or any superlative, no promise of quality.

why_he: one sentence (up to 120 characters) for the site owner: why it is worth posting, from the numbers only.

Every number you write must appear in the product's data. Never mention commission.`;

const resultSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      post_he: z.string(),
      why_he: z.string(),
    }),
  ),
});

/** A coupon valid for the product: AliExpress's promo code or one of the owner's coupons. */
export interface CouponInfo {
  code: string;
  /** What it gives, as written (AliExpress's offer text, or the owner's Hebrew title). */
  offer: string;
  min_order_ils: number | null;
  /** "dd.mm" in Israel time, or null when it has no end. */
  ends: string | null;
  /** Shekels off, when the offer states a fixed amount we could read; else null. */
  off_ils?: number | null;
  /** Percent off, when the offer states one we could read; else null. */
  off_pct?: number | null;
  /** The amount off was converted from dollars (lib/coupons/tiers.ts): the final price is "כ־". */
  approx?: boolean;
}

/**
 * The amount an owner's coupon title states ("₪5 הנחה", "5 ש״ח הנחה", "10% הנחה"); nothing when it
 * states none we can read, so no final price is computed from it.
 */
export function ownerCouponAmount(title: string): {
  off_ils: number | null;
  off_pct: number | null;
} {
  const pct = /(\d+(?:\.\d+)?)\s*%/.exec(title);
  if (pct) return { off_ils: null, off_pct: Number(pct[1]) };
  const ils = /₪\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:₪|ש["״]ח|שקל)/.exec(title);
  if (ils && /הנחה|off/i.test(title)) return { off_ils: Number(ils[1] ?? ils[2]), off_pct: null };
  return { off_ils: null, off_pct: null };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The price after the best single coupon that applies (the price meets its minimum and its amount or
 * percent is known), computed by code so the post's final price is never the model's arithmetic.
 * Null when no coupon applies.
 */
export function finalPrice(
  price: number,
  coupons: readonly CouponInfo[],
): { price: number; code: string; approx: boolean } | null {
  let best: { price: number; code: string; approx: boolean } | null = null;
  for (const c of coupons) {
    if (c.min_order_ils !== null && price < c.min_order_ils) continue;
    const after =
      c.off_ils != null && c.off_ils > 0 && c.off_ils < price
        ? price - c.off_ils
        : c.off_pct != null && c.off_pct > 0 && c.off_pct < 100
          ? price * (1 - c.off_pct / 100)
          : null;
    if (after !== null && (!best || after < best.price))
      best = { price: round2(after), code: c.code, approx: c.approx === true };
  }
  return best;
}

export interface WriterInput {
  id: string;
  title_he: string;
  category_he: string | null;
  price_ils: number;
  original_price_ils: number | null;
  discount_pct: number | null;
  positive_feedback_pct: number | null;
  units_sold_30d: number | null;
  coupons: CouponInfo[];
  /** product.shipping.get for the default variant: true only when its fee is 0. */
  free_shipping_il: boolean | null;
  delivery_days_min: number | null;
  delivery_days_max: number | null;
  /** The price after the best coupon that applies (finalPrice), or null. */
  final_price_ils: number | null;
  final_price_code: string | null;
  /** The final price came from a dollar coupon at the day's rate: said with "כ־". */
  final_price_approx: boolean;
}

export function writerInput(p: AliProduct, coupons: CouponInfo[] = []): WriterInput {
  return {
    id: p.productId,
    title_he: hotTitle(p.title),
    category_he: p.category.firstId
      ? (catalogByFirstLevel(p.category.firstId)?.nameHe ?? null)
      : null,
    price_ils: p.price,
    original_price_ils: p.originalPrice,
    discount_pct: p.discountPct,
    positive_feedback_pct: p.positiveFeedbackPct,
    units_sold_30d: p.unitsSold,
    coupons,
    free_shipping_il: p.shipping ? p.shipping.feeIls === 0 : null,
    delivery_days_min: p.shipping?.minDays ?? null,
    delivery_days_max: p.shipping?.maxDays ?? null,
    ...(() => {
      const f = finalPrice(p.price, coupons);
      return {
        final_price_ils: f?.price ?? null,
        final_price_code: f?.code ?? null,
        final_price_approx: f?.approx ?? false,
      };
    })(),
  };
}

const hebrew = /[֐-׿]/;
const formatIls = (n: number) => `₪${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** The post built from the data alone: what a candidate gets when the model's text fails a check. */
export function postFromData(i: WriterInput): string {
  const product = [`🔥 ${i.title_he}`, "שווה לבדוק עכשיו 👇"];
  return [product.join("\n"), dealLines(i).join("\n")].join("\n\n");
}

/**
 * The post's last block, from the data (owner request 2026-11-02: under the product and its
 * benefits): the price, each coupon, the final price with the best one, shipping, the sales of the
 * last 30 days, the % positive feedback, then the buy-link line.
 */
export function dealLines(i: WriterInput): string[] {
  const was =
    i.original_price_ils !== null && i.original_price_ils > i.price_ils
      ? formatIls(i.original_price_ils)
      : null;
  const off = i.discount_pct ? ` (${i.discount_pct}% הנחה)` : "";
  const lines = was
    ? [`🏷️ לפני הנחה: ${was}`, `💰 אחרי הנחה: ${formatIls(i.price_ils)}${off}`]
    : [`💰 מחיר: ${formatIls(i.price_ils)}${off}`];
  for (const c of i.coupons) {
    const terms = [
      c.min_order_ils !== null ? `בהזמנה מעל ${formatIls(c.min_order_ils)}` : null,
      c.ends ? `עד ${c.ends}` : null,
    ].filter(Boolean);
    lines.push(
      `🎟️ קוד קופון: ${c.code} · ${c.offer}${terms.length ? ` (${terms.join(", ")})` : ""}`,
    );
  }
  if (i.final_price_ils !== null) {
    lines.push(
      `💰 מחיר סופי עם הקופון: ${i.final_price_approx ? "כ־" : ""}${formatIls(i.final_price_ils)}`,
    );
  }
  if (i.free_shipping_il) {
    const days =
      i.delivery_days_min !== null && i.delivery_days_max !== null
        ? ` · ${i.delivery_days_min}-${i.delivery_days_max} ימי משלוח לפי אלי אקספרס`
        : "";
    lines.push(`🚚 משלוח חינם לישראל${days}`);
  }
  if (i.units_sold_30d !== null) {
    lines.push(`🛒 ${i.units_sold_30d.toLocaleString("en-US")} נמכרו ב־30 הימים האחרונים`);
  }
  if (i.positive_feedback_pct !== null) lines.push(`⭐ ${i.positive_feedback_pct}% משוב חיובי`);
  lines.push(BUY_LINK_LINE);
  return lines;
}

// A written post's lines that state the deal or the numbers, replaced at posting time.
const DEAL_LINE = /^(🎟|💰|🏷|🔗|🚚|🛒|⭐|במקום|לפני הנחה|אחרי הנחה)|^\d+%\s*הנחה|₪\s*\d/;
const TRUST_LINE = /משוב|נמכר|מכירות|ביקורות|רכישות|הזמנות/;
const CTA_LINE = /👇/;

/** The post has its benefits: a post built from the data, or written long ago, does not. */
export function hasBenefits(post: string): boolean {
  return post.split("\n").filter((l) => l.trim().startsWith("✅")).length >= MIN_BENEFITS;
}

/** More Hebrew than Latin letters: a post that only repeats an English title does not pass. */
function mostlyHebrew(text: string): boolean {
  const he = text.match(/[א-ת]/g)?.length ?? 0;
  const en = text.match(/[A-Za-z]/g)?.length ?? 0;
  return he > en * 2;
}

/**
 * The post as it goes out (owner request 2026-11-02: the deal checked again just before posting,
 * and placed under the product): the written text about the product, then its "✅" benefits, its
 * "👇" call to action and `deal` (dealLines of the product as AliExpress has it now). Every line of
 * the written post that stated a price, coupon, shipping, sales or feedback is left out, wherever
 * it stood, so a number that changed since the post was written never goes out (2026-11-04: a
 * sentence in the description said 404 sold over a deal saying 399). Benefits are dropped from the
 * end while it is over `max`.
 */
export function atPostingTime(post: string, deal: readonly string[], max = POST_MAX): string {
  const about: string[] = [];
  const benefits: string[] = [];
  let cta: string | null = null;
  for (const block of post.split(/\n\s*\n/)) {
    const kept: string[] = [];
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line || DEAL_LINE.test(line) || TRUST_LINE.test(line)) continue;
      if (line.startsWith("✅")) benefits.push(line);
      else if (CTA_LINE.test(line)) cta ??= line;
      else kept.push(line);
    }
    if (kept.length) about.push(kept.join("\n"));
  }
  const closing = (cta ? [cta, ...deal] : deal).join("\n");
  const text = () => [...about, benefits.join("\n"), closing].filter(Boolean).join("\n\n");
  while (text().length > max && benefits.length > 1) benefits.pop();
  return text();
}

/** The deal block's last line; the Telegram client puts the buy link there (withBuyLink). */
export const BUY_LINK_LINE = "🔗 קישור לקנייה";

/**
 * The post with the buy link on its "🔗" line (owner's format, 2026-10-24: the link in the text, as
 * well as the button). A post without that line gets it after its last "💰" line, else at the end.
 */
export function withBuyLink(post: string, url: string): string {
  const line = `🔗 לקנייה: ${url}`;
  const lines = post.split("\n");
  const at = lines.findIndex((l) => l.trim().startsWith("🔗"));
  if (at >= 0) {
    lines[at] = line;
    return lines.join("\n");
  }
  let price = -1;
  lines.forEach((l, i) => {
    if (l.trim().startsWith("💰")) price = i;
  });
  if (price >= 0) lines.splice(price + 1, 0, line);
  else lines.push(line);
  return lines.join("\n");
}

export function whyFromData(i: WriterInput): string {
  const parts = [
    i.units_sold_30d !== null ? `${i.units_sold_30d.toLocaleString("en-US")} מכירות בחודש` : null,
    i.positive_feedback_pct !== null ? `${i.positive_feedback_pct}% משוב חיובי` : null,
    i.discount_pct ? `${i.discount_pct}% הנחה` : null,
  ].filter(Boolean);
  return parts.length ? `${parts.join(", ")}.` : "עבר את הסינון שלנו.";
}

/** A model text that holds: Hebrew, within its length, every number from the data. */
export function textHolds(text: string, input: WriterInput, min: number, max: number): boolean {
  const t = text.trim();
  return (
    t.length >= min &&
    t.length <= max &&
    hebrew.test(t) &&
    !/https?:\/\/|www\./i.test(t) &&
    !/עמלה/.test(t) &&
    numbersAreGrounded(t, input)
  );
}

export interface WrittenPost {
  post_he: string;
  why_he: string;
  /** The model's text failed a check (or no call was made): the post is built from the data. */
  fallback: boolean;
}

export interface WriteOutcome {
  posts: Map<string, WrittenPost>;
  usage: LlmUsage | null;
  model: string | null;
}

/** What the model gets: no price or coupon, since it writes none (code adds the deal). */
function brief(i: WriterInput) {
  const { id, title_he, category_he, discount_pct, positive_feedback_pct, units_sold_30d } = i;
  return { id, title_he, category_he, discount_pct, positive_feedback_pct, units_sold_30d };
}

/** One writer call for a few products; its posts that hold go into `posts`. */
async function writeBatch(
  llm: LlmProvider,
  inputs: WriterInput[],
  posts: Map<string, WrittenPost>,
): Promise<{ usage: LlmUsage; model: string } | null> {
  try {
    const res = await llm.generateStructured({
      system: FINDER_SYSTEM,
      user: JSON.stringify({ products: inputs.map(brief) }),
      schema: resultSchema,
      maxTokens: WRITE_TOKENS,
      timeoutMs: 40_000,
      maxRetries: 1,
    });
    const byId = new Map(inputs.map((i) => [i.id, i]));
    for (const item of res.data?.items ?? []) {
      const input = byId.get(item.id);
      if (!input) continue;
      // The model's text, then the deal from the data; stored whole, trimmed only when it goes out.
      const post = atPostingTime(item.post_he, dealLines(input), STORED_MAX);
      if (
        textHolds(item.post_he, input, POST_MIN, POST_MAX) &&
        mostlyHebrew(item.post_he) &&
        hasBenefits(post)
      ) {
        const whyOk = textHolds(item.why_he, input, 5, WHY_MAX);
        posts.set(item.id, {
          post_he: post,
          why_he: whyOk ? item.why_he.trim() : whyFromData(input),
          fallback: false,
        });
      } else {
        console.error(`[finder] post for ${item.id} failed a check; from the data instead`);
      }
    }
    return { usage: res.usage, model: res.model };
  } catch (err) {
    const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(`[finder] writer call failed, posts from the data: ${text.slice(0, 300)}`);
    return null;
  }
}

/**
 * Posts for `products`: writer calls of WRITE_BATCH products each, in parallel (null `llm`: no
 * call, every post from the data, as when the daily budget is out). `coupons` by product id. A
 * failed call leaves its products' posts from the data; it never fails the run. The usage of every
 * call is summed (one model).
 */
export async function writePosts(
  llm: LlmProvider | null,
  products: readonly AliProduct[],
  coupons: ReadonlyMap<string, CouponInfo[]> = new Map(),
): Promise<WriteOutcome> {
  const inputs = products.map((p) => writerInput(p, coupons.get(p.productId) ?? []));
  const posts = new Map<string, WrittenPost>(
    inputs.map((i) => [i.id, { post_he: postFromData(i), why_he: whyFromData(i), fallback: true }]),
  );
  if (!llm || !inputs.length) return { posts, usage: null, model: null };
  const batches: WriterInput[][] = [];
  for (let i = 0; i < inputs.length; i += WRITE_BATCH)
    batches.push(inputs.slice(i, i + WRITE_BATCH));
  const results = (await Promise.all(batches.map((b) => writeBatch(llm, b, posts)))).filter(
    (r): r is { usage: LlmUsage; model: string } => r !== null,
  );
  if (!results.length) return { posts, usage: null, model: null };
  const usage = results.reduce<LlmUsage>(
    (sum, r) => ({
      inputTokens: sum.inputTokens + r.usage.inputTokens,
      outputTokens: sum.outputTokens + r.usage.outputTokens,
      cacheReadTokens: sum.cacheReadTokens + r.usage.cacheReadTokens,
      cacheWriteTokens: sum.cacheWriteTokens + r.usage.cacheWriteTokens,
    }),
    { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  );
  return { posts, usage, model: results[0].model };
}
