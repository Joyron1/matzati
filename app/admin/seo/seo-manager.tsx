"use client";
// The admin list of SEO landing pages (owner request 2026-12-19): counts that filter, a text
// search, a sort, a checkbox per page and a bar that publishes, unpublishes, refreshes or deletes
// the picked pages together, plus a box that creates several drafts from a list of searches.
// A bulk refresh runs page by page from the browser (each refresh is its own request of up to a
// minute and a paid search), says what it will cost before it starts, and can be stopped.
import Link from "next/link";
import {
  CircleAlert,
  CircleCheck,
  CloudOff,
  Eye,
  EyeOff,
  Inbox,
  ListPlus,
  RefreshCw,
  Search,
  Square,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { StateCard } from "@/components/state-card";
import { btnBusy, btnPrimary, btnSecondary, card } from "@/components/styles";
import { formatDateTime } from "@/lib/format";
import { searchHref } from "@/lib/search-url";
import {
  countByFilter,
  visibleRows,
  type SeoAdminRow,
  type SeoFilter,
  type SeoRowState,
  type SeoSort,
} from "@/lib/seo/admin-rows";
import { BULK_CREATE_MAX, BULK_MAX } from "@/lib/seo/bulk";
import {
  bulkCreateAction,
  bulkDeleteAction,
  bulkPublishAction,
  refreshSeoPageAction,
  type SeoBulkState,
} from "./actions";
import { SeoRowActions } from "./seo-row-actions";

const btnSm = `min-h-11 px-4 text-sm ${btnBusy}`;
const pill = "inline-flex items-center rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap";
const field =
  "min-h-11 rounded-2xl border border-line bg-surface px-4 py-2 text-[15px] text-ink placeholder:text-muted hover:border-muted";

/** A refresh is a new search: about this much of the site's model budget (CLAUDE.md §7, /s). */
const REFRESH_COST_USD = 0.04;

const FILTER_LABEL: Record<SeoFilter, string> = {
  all: "כל הדפים",
  published: "מפורסמים",
  draft: "טיוטות",
  attention: "דורשים טיפול",
  stale: "מחכים לרענון",
  content: "חסר תוכן",
};

const SORT_LABEL: Record<SeoSort, string> = {
  saved: "נשמרו לאחרונה",
  results: "התוצאות הישנות קודם",
  title: "לפי כותרת",
  products: "הכי מעט מוצרים קודם",
  checks: "הכי הרבה לתקן קודם",
};

const STATE_PILL: Record<SeoRowState, { label: string; className: string }> = {
  draft: { label: "טיוטה", className: "border border-line text-muted" },
  empty: { label: "מפורסם, בלי תוצאות", className: "bg-gold-soft text-ink" },
  attention: { label: "מפורסם, דורש טיפול", className: "bg-gold-soft text-ink" },
  stale: { label: "מפורסם, מחכה לרענון", className: "border border-line text-ink" },
  fresh: { label: "מפורסם ומעודכן", className: "bg-accent-soft text-accent-ink" },
};

function pagesWord(n: number): string {
  return n === 1 ? "דף אחד" : `${n} דפים`;
}

function Message({ state }: { state: SeoBulkState }) {
  const Icon = state.ok ? CircleCheck : CircleAlert;
  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold ${state.ok ? "bg-accent-soft text-accent-ink" : "bg-gold-soft text-ink"}`}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{state.message}</span>
    </p>
  );
}

/** The checks of a page: how many pass, and what to fix when opened. */
function Checks({ row }: { row: SeoAdminRow }) {
  const failed = row.checks.filter((c) => !c.ok);
  const all = failed.length === 0;
  return (
    <details className="text-sm">
      <summary
        className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 font-semibold ${all ? "text-accent-ink" : "text-ink"}`}
      >
        {all ? (
          <CircleCheck aria-hidden className="size-4" />
        ) : (
          <CircleAlert aria-hidden className="size-4" />
        )}
        בדיקת SEO: {row.passed} מתוך {row.checks.length}
        {!all && <span className="text-muted">({failed.map((c) => c.text).join(" · ")})</span>}
      </summary>
      <ul className="mt-2 space-y-1 ps-2">
        {row.checks.map((c) => (
          <li key={c.id} className="flex items-start gap-2">
            {c.ok ? (
              <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-ink" />
            ) : (
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            )}
            <span className={c.ok ? "text-muted" : "font-semibold"}>
              <span className="sr-only">{c.ok ? "תקין: " : "לתקן: "}</span>
              {c.text}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function RowFacts({ row }: { row: SeoAdminRow }) {
  const waiting = row.total - row.shown;
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
      <div className="flex gap-1">
        <dt>כתובת:</dt>
        <dd className="text-ink">
          <bdi dir="ltr">/s/{row.slug}</bdi>
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>חיפוש:</dt>
        <dd>
          <Link
            href={searchHref({ q: row.query })}
            target="_blank"
            className="font-semibold text-accent-ink underline underline-offset-4"
          >
            {row.query}
            <span className="sr-only"> (בדיקת החיפוש, נפתח בכרטיסייה חדשה)</span>
          </Link>
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>תוצאות שמורות:</dt>
        <dd className="text-ink">
          {row.resultsAt ? (
            <>
              {row.shown === 1 ? "מוצר אחד מוצג" : `${row.shown} מוצרים מוצגים`}
              {waiting > 0 && ` (ועוד ${waiting} מחכים להסברים)`}, עודכן ב־
              <time dateTime={row.resultsAt}>{formatDateTime(row.resultsAt)}</time>
            </>
          ) : row.published ? (
            "עוד אין"
          ) : (
            "עוד אין (יישמרו אחרי הפרסום)"
          )}
        </dd>
      </div>
      {row.preparing && (
        <div className="flex gap-1">
          <dt>רענון בהכנה:</dt>
          <dd className="text-ink">{row.preparing}</dd>
        </div>
      )}
      {row.note && row.attemptedAt && (
        <div className="flex flex-wrap gap-x-1">
          <dt>
            רענון אחרון (<time dateTime={row.attemptedAt}>{formatDateTime(row.attemptedAt)}</time>
            ):
          </dt>
          <dd className="text-ink">{row.note}</dd>
        </div>
      )}
    </dl>
  );
}

type Confirm = "delete" | "refresh" | null;

interface Progress {
  total: number;
  done: number;
  stored: number;
  /** The title being refreshed now; null when finished. */
  current: string | null;
  stopped: boolean;
  /** What each page answered, newest first. */
  lines: { slug: string; title: string; message: string; stored: boolean }[];
}

/** Creating several drafts from a list of searches. */
function BulkCreate({ onDone }: { onDone: (state: SeoBulkState) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const count = text.split("\n").filter((l) => l.trim()).length;
  return (
    <details className={`${card} p-5`}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-bold">
        <ListPlus aria-hidden className="size-5" />
        יצירת כמה דפים בבת אחת
      </summary>
      <form
        className="mt-3 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || count === 0) return;
          setBusy(true);
          try {
            const state = await bulkCreateAction(text);
            if (state.ok) setText("");
            onDone(state);
          } catch {
            onDone({ ok: false, message: "לא הצלחנו ליצור את הדפים. נסו שוב בעוד רגע." });
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="seo-bulk-create" className="block text-sm leading-relaxed text-muted">
          כתבו חיפוש בכל שורה, עד {BULK_CREATE_MAX} בפעם אחת. כל שורה הופכת לטיוטה עם כתובת
          וכותרת שנבנות מהחיפוש. לכותרת משלכם כתבו אותה אחרי קו: <bdi>חיפוש | כותרת</bdi>. הטיוטות
          לא מופיעות באתר ולא עולות כסף עד שמפרסמים ומרעננים אותן.
        </label>
        <textarea
          id="seo-bulk-create"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"מטהר אוויר לבית\nמסחטת מיץ ניידת"}
          className={`${field} block w-full leading-relaxed`}
        />
        <button
          type="submit"
          aria-disabled={busy || count === 0}
          className={`${btnPrimary} ${btnSm}`}
        >
          {busy ? "יוצרים…" : count > 0 ? `יצירת ${pagesWord(count)} כטיוטה` : "יצירת טיוטות"}
        </button>
      </form>
    </details>
  );
}

export function SeoManager({ rows, loadFailed }: { rows: SeoAdminRow[]; loadFailed: boolean }) {
  const [filter, setFilter] = useState<SeoFilter>("all");
  const [sort, setSort] = useState<SeoSort>("saved");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<SeoBulkState | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const stop = useRef(false);
  const selectAll = useRef<HTMLInputElement>(null);

  const counts = useMemo(() => countByFilter(rows), [rows]);
  const visible = useMemo(() => visibleRows(rows, { text, filter, sort }), [rows, text, filter, sort]);
  // Only pages still in the list count: a deleted page leaves the selection by itself.
  const selected = useMemo(() => rows.filter((r) => picked.has(r.slug)), [rows, picked]);
  const selectedVisible = visible.filter((r) => picked.has(r.slug)).length;
  const refreshable = selected.filter((r) => r.published);
  const running = progress !== null && progress.current !== null;

  useEffect(() => {
    if (selectAll.current) {
      selectAll.current.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
    }
  }, [selectedVisible, visible.length]);

  const toggle = (slug: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });

  const toggleVisible = () =>
    setPicked((old) => {
      const next = new Set(old);
      const all = visible.length > 0 && visible.every((r) => next.has(r.slug));
      for (const r of visible) {
        if (all) next.delete(r.slug);
        else next.add(r.slug);
      }
      return next;
    });

  async function run(action: () => Promise<SeoBulkState>, clear: boolean) {
    if (busy || running) return;
    setBusy(true);
    setConfirm(null);
    try {
      const state = await action();
      setMessage(state);
      if (state.ok && clear) setPicked(new Set());
    } catch {
      setMessage({ ok: false, message: "הפעולה לא הצליחה. נסו שוב בעוד רגע." });
    } finally {
      setBusy(false);
    }
  }

  /** One refresh after another: each is its own request, so the list never waits on one long one. */
  async function refreshPicked() {
    if (busy || running) return;
    const queue = refreshable.slice(0, BULK_MAX);
    setConfirm(null);
    setMessage(null);
    stop.current = false;
    let state: Progress = {
      total: queue.length,
      done: 0,
      stored: 0,
      current: queue[0]?.title ?? null,
      stopped: false,
      lines: [],
    };
    setProgress(state);
    for (const [i, row] of queue.entries()) {
      if (stop.current) {
        state = { ...state, stopped: true };
        break;
      }
      state = { ...state, current: row.title };
      setProgress(state);
      let line: Progress["lines"][number];
      try {
        const answer = await refreshSeoPageAction(row.slug);
        line = {
          slug: row.slug,
          title: row.title,
          message: answer.message ?? "",
          stored: answer.stored,
        };
      } catch {
        line = {
          slug: row.slug,
          title: row.title,
          message: "הרענון לא הסתיים (הבקשה נכשלה או נמשכה יותר מדקה).",
          stored: false,
        };
      }
      state = {
        ...state,
        done: i + 1,
        stored: state.stored + (line.stored ? 1 : 0),
        lines: [line, ...state.lines],
      };
      setProgress(state);
    }
    setProgress({ ...state, current: null });
  }

  const slugs = selected.map((r) => r.slug).slice(0, BULK_MAX);
  const allVisiblePicked = visible.length > 0 && selectedVisible === visible.length;

  return (
    <div className="space-y-5">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {(Object.keys(FILTER_LABEL) as SeoFilter[]).map((f) => (
          <li key={f}>
            <button
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`${card} flex w-full flex-col items-start gap-0.5 p-3 text-start hover:border-accent aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent`}
            >
              <span className="text-2xl leading-none font-bold tabular-nums">{counts[f]}</span>
              <span className="text-sm text-muted">{FILTER_LABEL[f]}</span>
            </button>
          </li>
        ))}
      </ul>

      <BulkCreate onDone={setMessage} />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1 space-y-1">
          <label htmlFor="seo-text" className="block text-sm font-semibold">
            חיפוש ברשימה
          </label>
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            />
            <input
              id="seo-text"
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="כותרת, חיפוש או כתובת"
              className={`${field} block w-full ps-10`}
            />
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="seo-sort" className="block text-sm font-semibold">
            סדר
          </label>
          <select
            id="seo-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as SeoSort)}
            className={field}
          >
            {(Object.keys(SORT_LABEL) as SeoSort[]).map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {message && <Message state={message} />}
      {loadFailed && (
        <p className="text-sm text-muted">לא הצלחנו לטעון את מצב התוצאות השמורות.</p>
      )}

      {/* The bulk bar: always here, so picking a page never moves the list. */}
      <div
        className={`${card} sticky top-2 z-20 space-y-3 p-4 shadow-soft`}
        role="group"
        aria-label="פעולות על הדפים שנבחרו"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
            <input
              ref={selectAll}
              type="checkbox"
              checked={allVisiblePicked}
              onChange={toggleVisible}
              disabled={visible.length === 0}
              className="size-5 accent-accent"
            />
            {allVisiblePicked ? "ביטול הבחירה" : `בחירת כל המוצגים (${visible.length})`}
          </label>
          <p className="text-sm text-muted" aria-live="polite">
            {selected.length === 0 ? "לא נבחרו דפים" : `נבחרו ${pagesWord(selected.length)}`}
          </p>
          <div className="flex flex-wrap gap-2 ms-auto">
            <button
              type="button"
              aria-disabled={selected.length === 0 || busy || running}
              onClick={() =>
                selected.length > 0 && run(() => bulkPublishAction(slugs, true), false)
              }
              className={`${btnSecondary} ${btnSm}`}
            >
              <Eye aria-hidden className="size-4" />
              פרסום
            </button>
            <button
              type="button"
              aria-disabled={selected.length === 0 || busy || running}
              onClick={() =>
                selected.length > 0 && run(() => bulkPublishAction(slugs, false), false)
              }
              className={`${btnSecondary} ${btnSm}`}
            >
              <EyeOff aria-hidden className="size-4" />
              העברה לטיוטה
            </button>
            <button
              type="button"
              aria-disabled={refreshable.length === 0 || busy || running}
              onClick={() => refreshable.length > 0 && !busy && !running && setConfirm("refresh")}
              className={`${btnSecondary} ${btnSm}`}
            >
              <RefreshCw aria-hidden className="size-4" />
              רענון
            </button>
            <button
              type="button"
              aria-disabled={selected.length === 0 || busy || running}
              onClick={() => selected.length > 0 && !busy && !running && setConfirm("delete")}
              className={`${btnSecondary} ${btnSm}`}
            >
              <Trash2 aria-hidden className="size-4" />
              מחיקה
            </button>
          </div>
        </div>

        {confirm === "delete" && (
          <div className="flex flex-col gap-3 rounded-2xl bg-gold-soft p-4 sm:flex-row sm:items-center">
            <p className="font-semibold">
              למחוק {pagesWord(selected.length)}? הכתובות שלהם יפסיקו לעבוד, ואי אפשר לבטל את זה.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                aria-disabled={busy}
                onClick={() => run(() => bulkDeleteAction(slugs), true)}
                className={`${btnPrimary} ${btnSm}`}
              >
                {busy ? "מוחקים…" : "כן, למחוק"}
              </button>
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className={`${btnSecondary} ${btnSm}`}
              >
                ביטול
              </button>
            </div>
          </div>
        )}

        {confirm === "refresh" && (
          <div className="flex flex-col gap-3 rounded-2xl bg-gold-soft p-4 sm:flex-row sm:items-center">
            <p className="font-semibold">
              לרענן {pagesWord(refreshable.length)}? כל רענון הוא חיפוש חדש באלי אקספרס עם הסברים
              חדשים: עד דקה לדף, ובערך{" "}
              <bdi dir="ltr">${(refreshable.length * REFRESH_COST_USD).toFixed(2)}</bdi> בסך הכול
              מתקציב המודל של האתר. השאירו את הדף פתוח עד הסוף.
              {refreshable.length < selected.length && " טיוטות לא מתרעננות."}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={refreshPicked} className={`${btnPrimary} ${btnSm}`}>
                כן, לרענן
              </button>
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className={`${btnSecondary} ${btnSm}`}
              >
                ביטול
              </button>
            </div>
          </div>
        )}

        {progress && (
          <div className="space-y-2 rounded-2xl bg-accent-soft p-4 text-accent-ink">
            <div className="flex flex-wrap items-center gap-3">
              <p role="status" className="font-semibold">
                {running
                  ? `מרעננים ${progress.done + 1} מתוך ${progress.total}: ${progress.current}`
                  : `${progress.stopped ? "הרענון נעצר" : "הרענון הסתיים"}: ${progress.done} מתוך ${progress.total} רועננו, ${progress.stored} נשמרו.`}
              </p>
              {running ? (
                <button
                  type="button"
                  onClick={() => {
                    stop.current = true;
                  }}
                  className={`${btnSecondary} ${btnSm} ms-auto`}
                >
                  <Square aria-hidden className="size-4" />
                  עצירה אחרי הדף הזה
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setProgress(null)}
                  className={`${btnSecondary} ${btnSm} ms-auto`}
                >
                  סגירה
                </button>
              )}
            </div>
            <progress
              value={progress.done}
              max={progress.total}
              className="block h-2 w-full overflow-hidden rounded-full accent-accent"
            >
              {progress.done} מתוך {progress.total}
            </progress>
            {progress.lines.length > 0 && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {progress.lines.map((l) => (
                  <li key={l.slug}>
                    <span className="font-semibold">{l.title}:</span> {l.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <StateCard Icon={Inbox} title="עוד אין דפי חיפוש">
          <p className="text-muted">לחצו על דף חדש כדי להוסיף את הראשון.</p>
        </StateCard>
      ) : visible.length === 0 ? (
        <StateCard Icon={CloudOff} title="אין דפים שמתאימים לסינון">
          <p className="text-muted">נסו סינון אחר או מחקו את הטקסט בחיפוש.</p>
        </StateCard>
      ) : (
        <ul className="space-y-3">
          {visible.map((row) => {
            const state = STATE_PILL[row.state];
            const checkboxId = `seo-pick-${row.slug}`;
            return (
              <li
                key={row.slug}
                className={`${card} flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between lg:gap-8 ${picked.has(row.slug) ? "border-accent ring-1 ring-accent" : ""}`}
              >
                <div className="flex min-w-0 gap-3">
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={picked.has(row.slug)}
                    onChange={() => toggle(row.slug)}
                    className="mt-1 size-5 shrink-0 accent-accent"
                  />
                  <div className="min-w-0 space-y-2">
                    <span className={`${pill} ${state.className}`}>{state.label}</span>
                    <h2 className="text-lg leading-snug font-bold break-words">
                      <label htmlFor={checkboxId} className="cursor-pointer">
                        {row.title}
                      </label>
                    </h2>
                    <RowFacts row={row} />
                    <Checks row={row} />
                  </div>
                </div>
                <SeoRowActions
                  slug={row.slug}
                  title={row.title}
                  published={row.published}
                  incomplete={row.incomplete}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
