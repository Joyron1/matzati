// The written part of an SEO landing page (owner request 2026-12-19): breadcrumbs, and under the
// products the H2 sections search engines and readers look for: the price range of the products
// shown (from the stored results, dated), the admin's buying guide, how the products are ranked,
// questions and answers, and links to similar searches. Server components, all in the HTML.
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { formatCount, formatIls, formatShortDate } from "@/lib/format";
import { FILTERS } from "@/lib/ranking/config";
import {
  relatedLabel,
  type FaqItem,
  type GuideSection,
  type PriceRange,
  type RelatedPage,
} from "@/lib/seo/content";
import { seoPath } from "@/lib/seo/slug";

const h2 = "font-display text-2xl leading-snug text-balance sm:text-3xl";
const prose = "space-y-3 text-[17px] leading-relaxed text-ink";

/** בית › <the page's search>. The current page is text, not a link. */
export function SeoBreadcrumbs({ current }: { current: string }) {
  return (
    <nav aria-label="פירורי לחם" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1">
        <li>
          <Link href="/" className="rounded underline-offset-4 hover:text-ink hover:underline">
            בית
          </Link>
        </li>
        <li aria-hidden>
          <ChevronLeft className="size-4" />
        </li>
        <li aria-current="page" className="font-semibold text-ink">
          {current}
        </li>
      </ol>
    </nav>
  );
}

function PriceSection({
  query,
  range,
  checkedAt,
}: {
  query: string;
  range: PriceRange;
  checkedAt: string | null;
}) {
  const min = formatIls(range.min, range.approx);
  const max = formatIls(range.max, range.approx);
  return (
    <section aria-labelledby="seo-price" className="space-y-3">
      <h2 id="seo-price" className={h2}>
        מחירי {query} באלי אקספרס
      </h2>
      <div className={prose}>
        <p>
          {range.count === 1 || range.min === range.max ? (
            <>
              המחיר של המוצר בדירוג הוא <bdi dir="ltr">{min}</bdi>
            </>
          ) : (
            <>
              המחירים של <bdi dir="ltr">{formatCount(range.count)}</bdi> המוצרים בדירוג נעים בין{" "}
              <bdi dir="ltr">{min}</bdi> ל־<bdi dir="ltr">{max}</bdi>
            </>
          )}
          {checkedAt && (
            <>
              , נכון ל־<time dateTime={checkedAt}>{formatShortDate(checkedAt)}</time>
            </>
          )}
          . מחירים באלי אקספרס משתנים לעיתים קרובות, והמחיר הקובע הוא זה שמופיע שם ברגע הקנייה.
        </p>
      </div>
    </section>
  );
}

function Guide({ query, sections }: { query: string; sections: GuideSection[] }) {
  return (
    <>
      {sections.map((section, i) => {
        const id = `seo-guide-${i + 1}`;
        return (
          <section key={id} aria-labelledby={id} className="space-y-3">
            <h2 id={id} className={h2}>
              {section.heading ?? `מה חשוב לבדוק לפני שקונים ${query}`}
            </h2>
            <div className={prose}>
              {section.blocks.map((block, k) =>
                block.type === "p" ? (
                  <p key={k}>{block.text}</p>
                ) : (
                  <ul key={k} className="list-disc space-y-1.5 ps-6 marker:text-accent">
                    {block.items.map((item, n) => (
                      <li key={n}>{item}</li>
                    ))}
                  </ul>
                ),
              )}
            </div>
          </section>
        );
      })}
    </>
  );
}

function HowRanked() {
  return (
    <section aria-labelledby="seo-how" className="space-y-3">
      <h2 id="seo-how" className={h2}>
        איך דירגנו את המוצרים
      </h2>
      <div className={prose}>
        <p>
          בודקים מאות מוצרים מאלי אקספרס לכל חיפוש, ומציגים קודם את מי שעומד בספים שלנו:{" "}
          <bdi dir="ltr">{FILTERS.minPositiveFeedbackPct}%</bdi> משוב חיובי ומעלה ו־
          <bdi dir="ltr">{formatCount(FILTERS.minUnitsSold)}</bdi> מכירות ומעלה ב־30 הימים האחרונים.
          מוצר שלא עומד בהם מופיע אחריהם ומסומן. הנתונים מגיעים מאלי אקספרס, ואנחנו לא משנים אותם.{" "}
          <Link href="/terms#accuracy" className="underline underline-offset-4 hover:text-accent-ink">
            כך עובד הסינון
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

function Faq({ query, items }: { query: string; items: FaqItem[] }) {
  return (
    <section aria-labelledby="seo-faq" className="space-y-4">
      <h2 id="seo-faq" className={h2}>
        שאלות ותשובות על {query}
      </h2>
      <dl className="space-y-4">
        {items.map((item, i) => (
          <div key={i} className="rounded-card border border-line bg-surface p-5">
            <dt>
              <h3 className="text-lg leading-snug font-bold">{item.q}</h3>
            </dt>
            <dd className="mt-2 leading-relaxed text-ink">{item.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Related({ pages }: { pages: RelatedPage[] }) {
  return (
    <nav aria-labelledby="seo-related" className="space-y-4">
      <h2 id="seo-related" className={h2}>
        חיפושים דומים
      </h2>
      <ul className="flex flex-wrap gap-2">
        {pages.map((p) => (
          <li key={p.slug}>
            <Link
              href={seoPath(p.slug)}
              title={p.title_he}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 py-2 text-[15px] font-semibold hover:border-accent hover:text-accent-ink"
            >
              {relatedLabel(p)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export interface SeoContentProps {
  query: string;
  /** Null when the page shows no priced product. */
  range: PriceRange | null;
  checkedAt: string | null;
  guide: GuideSection[];
  faq: FaqItem[];
  related: RelatedPage[];
  /** "איך דירגנו" only beside products. */
  ranked: boolean;
}

/** Every section that has something to say, in reading order; nothing when none has. */
export function SeoContent({
  query,
  range,
  checkedAt,
  guide,
  faq,
  related,
  ranked,
}: SeoContentProps) {
  if (!range && guide.length === 0 && faq.length === 0 && related.length === 0 && !ranked) {
    return null;
  }
  return (
    <div className="max-w-3xl space-y-10 border-t border-line pt-10">
      {range && <PriceSection query={query} range={range} checkedAt={checkedAt} />}
      {guide.length > 0 && <Guide query={query} sections={guide} />}
      {ranked && <HowRanked />}
      {faq.length > 0 && <Faq query={query} items={faq} />}
      {related.length > 0 && <Related pages={related} />}
    </div>
  );
}
