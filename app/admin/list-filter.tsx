// The filter above the admin lists of deals and coupons: a tile per state with its count, and a
// text search. Links and a GET form, so it works without script and the address can be saved.
import Link from "next/link";
import { X } from "lucide-react";
import { btnMd, btnSecondary } from "@/components/styles";
import { formatCount } from "@/lib/format";
import {
  LIST_STATES,
  LIST_STATE_LABELS,
  LIST_TEXT_MAX,
  listHref,
  type ListState,
} from "@/lib/admin/list-state";

export function ListFilter({
  path,
  state,
  text,
  counts,
  placeholder,
}: {
  path: string;
  state: ListState;
  text: string;
  counts: Record<ListState, number>;
  placeholder: string;
}) {
  const inputId = `list-q-${path.replaceAll("/", "-")}`;
  return (
    <div className="space-y-3">
      <nav aria-label="סינון לפי מצב">
        <ul className="flex flex-wrap gap-2">
          {LIST_STATES.map((s) => {
            const current = s === state;
            return (
              <li key={s}>
                <Link
                  href={listHref(path, s, text)}
                  aria-current={current ? "true" : undefined}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${
                    current
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-line bg-surface text-ink hover:border-muted"
                  }`}
                >
                  {LIST_STATE_LABELS[s]}
                  <span className={current ? "text-accent-ink" : "text-muted"}>
                    {formatCount(counts[s])}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <form action={path} role="search" className="flex max-w-xl flex-wrap items-center gap-2">
        {state !== "all" && <input type="hidden" name="show" value={state} />}
        <label htmlFor={inputId} className="sr-only">
          חיפוש ברשימה
        </label>
        <input
          id={inputId}
          name="q"
          type="search"
          defaultValue={text}
          maxLength={LIST_TEXT_MAX}
          placeholder={placeholder}
          autoComplete="off"
          className="h-12 min-w-0 flex-1 basis-52 rounded-full border border-line bg-surface px-4 text-base text-ink placeholder:text-muted"
        />
        <button type="submit" className={`${btnSecondary} ${btnMd}`}>
          חיפוש
        </button>
        {text && (
          <Link
            href={listHref(path, state, "")}
            className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            <X aria-hidden className="size-4" />
            ניקוי החיפוש
          </Link>
        )}
      </form>
    </div>
  );
}
