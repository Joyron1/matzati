"use client";

// Hiding several listed searches at once. The rows' checkboxes belong to this form through
// their `form` attribute (each row has a form of its own, and forms cannot nest).
import { EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { btnBusy, btnPrimary, btnSecondary, card } from "@/components/styles";
import { formatCount } from "@/lib/format";
import { bulkHideSearchesAction } from "./actions";

import { BULK_HIDE_FORM } from "./bulk-form";
const btnSm = `min-h-11 px-4 text-sm ${btnBusy}`;

const boxes = () =>
  Array.from(
    document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${BULK_HIDE_FORM}"]`),
  );

function Submit({ marked }: { marked: number }) {
  const { pending } = useFormStatus();
  const off = pending || marked === 0;
  return (
    <button
      type="submit"
      aria-disabled={off}
      onClick={(e) => {
        if (off) e.preventDefault();
      }}
      className={`${btnPrimary} ${btnSm}`}
    >
      <EyeOff aria-hidden className="size-4" />
      {pending ? "מסתירים…" : `הסתרת המסומנים (${formatCount(marked)})`}
    </button>
  );
}

/** `text` is the list's current text filter, kept after the action. `total` is the rows shown. */
export function BulkHideBar({ text, total }: { text: string; total: number }) {
  const [marked, setMarked] = useState(0);

  useEffect(() => {
    const count = () => setMarked(boxes().filter((b) => b.checked).length);
    count();
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [total]);

  const allMarked = total > 0 && marked === total;
  const markAll = () => {
    for (const box of boxes()) box.checked = !allMarked;
    setMarked(allMarked ? 0 : total);
  };

  return (
    <form
      id={BULK_HIDE_FORM}
      action={bulkHideSearchesAction}
      className={`${card} sticky top-16 z-20 flex flex-wrap items-center gap-2 p-3 shadow-soft lg:top-2`}
    >
      <input type="hidden" name="q" value={text} />
      <button
        type="button"
        onClick={markAll}
        aria-pressed={allMarked}
        className={`${btnSecondary} ${btnSm}`}
      >
        {allMarked ? "ביטול הסימון" : `סימון כל הרשימה (${formatCount(total)})`}
      </button>
      <Submit marked={marked} />
      <p className="text-sm text-muted">הסתרה אפשר לבטל בכל רגע, ברשימת החיפושים המוסתרים למטה.</p>
    </form>
  );
}
