import type { Metadata } from "next";
import Link from "next/link";
import { CloudOff, Plus } from "lucide-react";
import { StateCard } from "@/components/state-card";
import { btnMd, btnPrimary } from "@/components/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { firstParam } from "@/lib/search-url";
import { seoAdminRows } from "@/lib/seo/admin-rows";
import {
  listAllSeoPages,
  listSnapshotStatuses,
  type SeoPage,
  type SnapshotStatusRow,
} from "@/lib/seo/queries";
import { SeoManager } from "./seo-manager";
import { StatusMessage } from "../status-message";

export const metadata: Metadata = {
  title: "דפי חיפוש", // the admin layout adds "| ניהול | <brand>"
  robots: { index: false, follow: false },
};

// "רענון עכשיו" collects up to 50 products and explains them inside its server action (about
// 25-45 s; every call starts only with room before 55 s, and what is left is continued by the
// next click or cron run): the actions of this page get Vercel Hobby's full limit. A bulk refresh
// is the same action called page by page from the browser (seo-manager.tsx).
export const maxDuration = 60;

const REFRESHING = " התוצאות שלו נשמרות ברקע תוך פחות מדקה.";

const STATUS: Record<string, string> = {
  created: "הדף נשמר. אם סימנתם פרסום, הוא כבר באתר.",
  "created-refreshing": `הדף נשמר ופורסם.${REFRESHING}`,
  updated: "השינויים נשמרו.",
  "updated-refreshing": `השינויים נשמרו.${REFRESHING}`,
  deleted: "הדף נמחק.",
};

function logError(err: unknown) {
  console.error(
    `[admin-seo] ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`,
  );
}

async function loadPages(): Promise<SeoPage[] | null> {
  try {
    return await listAllSeoPages();
  } catch (err) {
    logError(err);
    return null;
  }
}

/** Null when they cannot be read (also before the snapshot migration is applied). */
async function loadStatuses(): Promise<Map<string, SnapshotStatusRow> | null> {
  try {
    return await listSnapshotStatuses();
  } catch (err) {
    logError(err);
    return null;
  }
}

export default async function AdminSeoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // The layout guards /admin too, but it does not re-run on client navigation.
  await requireAdmin();
  // Own keys only: "?status=__proto__" must not pick up Object.prototype.
  const statusKey = firstParam((await searchParams).status);
  const status = Object.hasOwn(STATUS, statusKey) ? STATUS[statusKey] : undefined;
  const [pages, statuses] = await Promise.all([loadPages(), loadStatuses()]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-8 sm:px-6 sm:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-display text-4xl">דפי חיפוש</h1>
          <p className="max-w-2xl text-muted">
            כל דף מציג תוצאות אמיתיות לחיפוש אחד. התוצאות נשמרות ומתעדכנות לבד בהרצה הלילית,
            ומוחלפות רק בתוצאות טובות לפחות באותה מידה. דפים מפורסמים מופיעים במפת האתר ובמנועי
            חיפוש. טיוטות נראות רק כאן. סמנו כמה דפים כדי לפרסם, לרענן או למחוק אותם יחד.
          </p>
        </div>
        <Link href="/admin/seo/new" className={`${btnPrimary} ${btnMd}`}>
          <Plus aria-hidden className="size-[18px]" />
          דף חדש
        </Link>
      </div>

      {status && <StatusMessage>{status}</StatusMessage>}

      {pages === null ? (
        <StateCard Icon={CloudOff} title="לא הצלחנו לטעון את הדפים">
          <p className="text-muted">נסו לרענן את הדף בעוד רגע.</p>
        </StateCard>
      ) : (
        <SeoManager
          rows={seoAdminRows(pages, statuses, new Date())}
          loadFailed={pages.length > 0 && statuses === null}
        />
      )}
    </div>
  );
}
