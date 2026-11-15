import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  Bot,
  CalendarClock,
  CalendarDays,
  CalendarX,
  Check,
  CheckCircle2,
  CircleDashed,
  Film,
  History,
  Inbox,
  Megaphone,
  PenLine,
  Repeat,
  Search,
  Send,
  Settings2,
  Trash2,
  Truck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { ProductImage } from "@/components/product-image";
import { btnMd, btnPrimary, btnSecondary, btnSm, card } from "@/components/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { HOT_BONUS_PCT, MIN_STANDARD_PCT } from "@/lib/agents/finder/select";
import { hasBenefits } from "@/lib/agents/finder/write";
import {
  israelDayKey,
  israelParts,
  planDays,
  slotLabel,
  TELEGRAM_SLOTS,
} from "@/lib/agents/schedule";
import { signedVideoUrl } from "@/lib/agents/server";
import { AGENT_MODELS, readAgentSettings } from "@/lib/agents/settings";
import {
  listCandidates,
  listRuns,
  postedTelegramPosts,
  queuedTelegramPosts,
  unscheduledApproved,
  type AgentRun,
  type Candidate,
} from "@/lib/agents/store";
import { formatCount, formatDateTime } from "@/lib/format";
import { hotTitle } from "@/lib/product-title";
import { firstParam } from "@/lib/search-url";
import { serviceClient } from "@/lib/supabase/server";
import { telegramConfig } from "@/lib/telegram/client";
import { AdminHeader, AdminTabs } from "../admin-tabs";
import { inputClass } from "../settings/form-parts";
import { FormProgress, PendingButton } from "../progress";
import { StatusMessage } from "../status-message";
import { statusTone } from "../status-tone";
import {
  approveAction,
  publishNowAction,
  rejectAction,
  rewriteAction,
  saveAgentSettingsAction,
  scheduleAgainAction,
  unscheduleAction,
  videoRemoveAction,
} from "./actions";
import { CATALOG } from "@/lib/catalog/categories";
import { BULK_FORM_ID, BulkBar } from "./bulk-bar";
import { CandidateDrawer } from "./candidate-drawer";
import { MediaGallery, type GalleryItem } from "./media-gallery";
import { GroupTab } from "./group-tab";
import { RunFinder } from "./run-finder";
import { VideoUpload } from "./video-upload";

// The panel's parts (owner request 2026-11-09: the plan by days, and what was already published).
const TABS = ["queue", "schedule", "published", "runs", "group", "settings"] as const;
type Tab = (typeof TABS)[number];

export const metadata: Metadata = {
  title: "פאנל טלגרם", // the admin layout adds "| ניהול | <brand>"
  robots: { index: false, follow: false },
};

const STATUS: Record<string, string> = {
  saved: "ההגדרות נשמרו.",
  invalid: "משהו בטופס לא תקין. נסו שוב.",
  "save-failed": "לא הצלחנו לשמור. נסו שוב.",
  approved: "המוצר אושר ומופיע עכשיו במומלצים באתר.",
  "approved-telegram-off":
    "המוצר אושר ומופיע במומלצים. לטלגרם הוא לא תוזמן: הפרסום כבוי או שהערוץ עוד לא מחובר.",
  "approve-failed": "לא הצלחנו לאשר. נסו שוב.",
  "published-now": "פורסם עכשיו בטלגרם (בלי תזמון ובלי הגבלת שבת). המוצר מאושר ומופיע במומלצים.",
  "publish-not-connected":
    "הערוץ עוד לא מחובר: צריך להגדיר TELEGRAM_BOT_TOKEN ו־TELEGRAM_CHAT_ID ב־Vercel.",
  "publish-already": "המוצר הזה כבר פורסם בטלגרם. כדי לפרסם אותו שוב, השתמשו בלשונית ״פורסמו״.",
  "published-again": "הפוסט פורסם שוב בטלגרם עכשיו, עם המחיר והקופונים של היום.",
  "schedule-failed":
    "לא הצלחנו לתזמן: התזמון לטלגרם כבוי בהגדרות, הערוץ לא מחובר, או שאין שעה פנויה.",
  unscheduled: "הפוסט הוצא מלוח הפרסום. המוצר נשאר במומלצים באתר.",
  "unschedule-failed": "לא הצלחנו להוציא את הפוסט מהלוח. נסו שוב.",
  rejected: "המוצר הוסר ולא יוצע שוב.",
  "reject-failed": "לא הצלחנו להסיר. נסו שוב.",
  "video-removed": "הסרטון הוסר מהמוצר. בטלגרם תעלה התמונה.",
  "video-failed": "לא הצלחנו להסיר את הסרטון. נסו שוב.",
  rewritten: "הפוסט נכתב מחדש.",
  "webhook-connected": "הבוט מחובר. עכשיו הוסיפו אותו לקבוצה כמנהל, והיא תופיע כאן.",
  "group-chosen": "נבחרה קבוצת החיפושים. כתבו בה חיפוש כדי לבדוק.",

  "bulk-none": "לא נבחר אף מוצר.",
  "rewrite-failed":
    "לא הצלחנו לכתוב את הפוסט מחדש (המודל לא ענה או שהטקסט לא עבר את הבדיקות). אפשר לנסות שוב או לערוך ידנית.",
};

function statusText(status: string, at: string, err = "", n = "0"): string | null {
  if (status === "publish-failed") {
    return `הפרסום בטלגרם נכשל${err ? `: ${err}` : "."} נסו שוב.`;
  }
  if (status === "bulk-approved")
    return `אושרו ${n} מוצרים. הם במומלצים, ומתוזמנים לטלגרם אם התזמון פעיל.`;
  if (status === "bulk-rejected") return `${n} מוצרים סומנו כלא מתאימים ולא יוצעו שוב.`;
  if (status === "webhook-failed") return `חיבור הבוט נכשל${err ? `: ${err}` : "."}`;
  if (status === "scheduled-again") return `תוזמן לטלגרם: ${at}. הוא מופיע בלוח הפרסום.`;
  if (status === "approved-scheduled") {
    return `המוצר אושר, מופיע במומלצים ותוזמן לטלגרם: ${at}.`;
  }
  return STATUS[status] ?? null;
}

const RUN_STATUS: Record<string, string> = {
  running: "רצה",
  ok: "הסתיימה",
  failed: "נכשלה",
  skipped: "דולגה",
};

/**
 * Under this a listing's price is often a bait variant's (seen in the dry run of 2026-10-19: a
 * "luxury tote" at ₪1.25 paying 90%): the queue warns before the owner approves it.
 */
const SUSPECT_PRICE_ILS = 5;

function money(usd: number) {
  return `$${usd < 0.01 && usd > 0 ? usd.toFixed(4) : usd.toFixed(2)}`;
}

/** /api/admin/media: downloads an AliExpress photo or video as a file. */
function downloadHref(url: string, name: string) {
  return `/api/admin/media?${new URLSearchParams({ url, name }).toString()}`;
}

async function withVideoUrls(list: Candidate[]) {
  return Promise.all(
    list.map(async (c) => ({
      c,
      videoPreview: c.video_path ? await signedVideoUrl(c.video_path, 3600) : null,
    })),
  );
}

async function load() {
  const db = serviceClient();
  const [settings, pending, queued, posted, unscheduled, runs] = await Promise.all([
    readAgentSettings(db),
    listCandidates(db, "pending", 50),
    queuedTelegramPosts(db),
    postedTelegramPosts(db),
    unscheduledApproved(db),
    listRuns(db, 10),
  ]);
  return {
    ...settings,
    pending: await withVideoUrls(pending),
    queued,
    posted,
    unscheduled,
    runs,
  };
}

export default async function AgentsPage({ searchParams }: PageProps<"/admin/agents">) {
  await requireAdmin();
  const params = await searchParams;
  const status = statusText(
    firstParam(params.status),
    firstParam(params.at),
    firstParam(params.err),
    firstParam(params.n),
  );
  // Reopens the candidate's drawer after an action that reloaded the page.
  const openId = firstParam(params.open);
  let data: Awaited<ReturnType<typeof load>> | null = null;
  try {
    data = await load();
  } catch (err) {
    console.error(`[admin-agents] load: ${String(err).slice(0, 300)}`);
  }
  const telegramReady = telegramConfig() !== null;
  // "approved" was the plan's tab before 2026-11-09 (old links).
  const tabParam = firstParam(params.tab) === "approved" ? "schedule" : firstParam(params.tab);
  // A reopened drawer is in the queue.
  const tab: Tab =
    !openId && (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : "queue";

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-8 sm:px-6 sm:pt-12">
      <AdminHeader
        title="טלגרם"
        subtitle={
          <>
            הסוכן מוצא מוצרים עם עמלה רגילה של <bdi dir="ltr">{MIN_STANDARD_PCT}%</bdi> ומעלה שעברו
            את הסינון. מאשרים, והם עולים ל
            <Link href="/recommended" className="font-semibold text-accent-ink underline">
              מומלצים
            </Link>{" "}
            ולערוץ.
          </>
        }
      />

      {status && (
        <StatusMessage tone={statusTone(firstParam(params.status))}>{status}</StatusMessage>
      )}

      {!data ? (
        <p className={`${card} p-5 text-muted`}>
          לא הצלחנו לטעון את הנתונים. ודאו שהמיגרציות של הסוכנים הוחלו.
        </p>
      ) : (
        <>
          <StatusChips settings={data.settings} telegramReady={telegramReady} />
          <AdminTabs
            label="חלקי פאנל הטלגרם"
            base="/admin/agents"
            current={tab}
            tabs={[
              { key: "queue", label: "ממתינים לאישור", icon: Inbox, count: data.pending.length },
              {
                key: "schedule",
                label: "לוח פרסום",
                icon: CalendarDays,
                count: data.queued.length,
              },
              { key: "published", label: "פורסמו", icon: Megaphone, count: data.posted.length },
              { key: "runs", label: "ריצות", icon: History },
              { key: "group", label: "קבוצת חיפוש", icon: Users },
              { key: "settings", label: "הגדרות", icon: Settings2 },
            ]}
          />
          {tab === "queue" && (
            <Queue
              pending={data.pending}
              telegramOn={data.settings.telegramEnabled && telegramReady}
              telegramReady={telegramReady}
              openId={openId}
              cat={firstParam(params.cat)}
            />
          )}
          {tab === "schedule" && (
            <Schedule
              queued={data.queued}
              unscheduled={data.unscheduled}
              telegramOn={data.settings.telegramEnabled && telegramReady}
              telegramReady={telegramReady}
            />
          )}
          {tab === "published" && (
            <Published
              posted={data.posted}
              telegramOn={data.settings.telegramEnabled && telegramReady}
              telegramReady={telegramReady}
            />
          )}
          {tab === "runs" && <Runs runs={data.runs} />}
          {tab === "group" && <GroupTab />}
          {tab === "settings" && (
            <Settings settings={data.settings} telegramReady={telegramReady} />
          )}
        </>
      )}
    </div>
  );
}

/** One line of what is on: the channel, the automatic run, the shipping filter, the budget. */
function StatusChips({
  settings,
  telegramReady,
}: {
  settings: Awaited<ReturnType<typeof readAgentSettings>>["settings"];
  telegramReady: boolean;
}) {
  const model = AGENT_MODELS.find((m) => m.id === settings.model)?.label ?? settings.model;
  const chips: { on: boolean; text: string }[] = [
    { on: telegramReady, text: telegramReady ? "הערוץ מחובר" : "הערוץ לא מחובר" },
    {
      on: settings.telegramEnabled,
      text: settings.telegramEnabled ? "תזמון לטלגרם פעיל" : "תזמון לטלגרם כבוי",
    },
    {
      on: settings.finderEnabled,
      text: settings.finderEnabled ? "הרצה אוטומטית פעמיים ביום" : "הרצה אוטומטית כבויה",
    },
    {
      on: settings.freeShippingOnly,
      text: settings.freeShippingOnly ? "משלוח חינם בלבד" : "כל המשלוחים",
    },
    {
      on: settings.minPriceIls > 0,
      text: settings.minPriceIls > 0 ? `מ־₪${settings.minPriceIls} ומעלה` : "בלי מחיר מינימום",
    },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {chips.map((c) => {
        const Icon = c.on ? CheckCircle2 : CircleDashed;
        return (
          <span
            key={c.text}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
              c.on ? "bg-trust-soft text-trust" : "bg-surface-2 text-muted"
            }`}
          >
            <Icon aria-hidden className="size-4" />
            {c.text}
          </span>
        );
      })}
      <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 font-semibold text-muted">
        <Bot aria-hidden className="size-4" />
        <bdi dir="ltr">{model}</bdi> · עד <bdi dir="ltr">${settings.dailyBudgetUsd}</bdi> ליום
      </span>
      <Link
        href="/admin/agents?tab=settings"
        className="inline-flex min-h-11 items-center px-2 font-semibold text-accent-ink underline-offset-4 hover:underline"
      >
        שינוי
      </Link>
    </div>
  );
}

function Settings({
  settings,
  telegramReady,
}: {
  settings: Awaited<ReturnType<typeof readAgentSettings>>["settings"];
  telegramReady: boolean;
}) {
  return (
    <section aria-labelledby="agent-settings" className={`${card} space-y-5 p-5 sm:p-6`}>
      <h2 id="agent-settings" className="flex items-center gap-2 text-xl font-bold">
        <Bot aria-hidden className="size-5 text-accent" />
        הגדרות הסוכן
      </h2>
      <p className="text-sm text-muted">
        פוסטים מתוזמנים יוצאים בשעות <bdi dir="ltr">{TELEGRAM_SLOTS.join(", ")}</bdi>, אף פעם לא
        משישי <bdi dir="ltr">17:00</bdi> עד שבת <bdi dir="ltr">19:30</bdi>.
      </p>
      <form action={saveAgentSettingsAction} className="space-y-5">
        {/* Meta's switches live in its own panel (phase 2); kept here unchanged. */}
        {settings.facebookEnabled && <input type="hidden" name="facebookEnabled" value="on" />}
        {settings.instagramEnabled && <input type="hidden" name="instagramEnabled" value="on" />}
        <fieldset className="space-y-2">
          <legend className="font-semibold">המודל שכותב לסוכנים</legend>
          {AGENT_MODELS.map((m) => (
            <label key={m.id} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name="model"
                value={m.id}
                defaultChecked={settings.model === m.id}
                className="size-5 accent-[var(--accent)]"
              />
              <span>
                <bdi dir="ltr">{m.label}</bdi>{" "}
                <span className="text-sm text-muted">· {m.note}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="block max-w-xs space-y-1.5">
          <span className="font-semibold">תקציב יומי לסוכנים (בדולרים)</span>
          <input
            type="number"
            name="dailyBudgetUsd"
            min={0}
            max={20}
            step={0.1}
            defaultValue={settings.dailyBudgetUsd}
            className={inputClass}
          />
          <span className="block text-sm text-muted">
            כשהתקציב נגמר, הסוכן ממשיך למצוא מוצרים ובונה את הפוסט מהנתונים בלבד, בלי מודל.
          </span>
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="finderEnabled"
            defaultChecked={settings.finderEnabled}
            className="size-5 accent-[var(--accent)]"
          />
          <span>
            <span className="font-semibold">הרצה אוטומטית</span>{" "}
            <span className="text-sm text-muted">· פעמיים ביום, עד 10 מוצרים בכל ריצה</span>
          </span>
        </label>
        <label className="block max-w-xs space-y-1.5">
          <span className="font-semibold">מחיר מינימום למוצר (בשקלים)</span>
          <input
            type="number"
            name="minPriceIls"
            min={0}
            max={2000}
            step={1}
            defaultValue={settings.minPriceIls}
            className={inputClass}
          />
          <span className="block text-sm text-muted">
            מוצרים זולים מזה לא יוצעו (לרוב פריטים חלשים, או מחיר של וריאציה זולה אחת).
          </span>
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="freeShippingOnly"
            defaultChecked={settings.freeShippingOnly}
            className="size-5 accent-[var(--accent)]"
          />
          <span>
            <span className="font-semibold">משלוח חינם לישראל בלבד</span>{" "}
            <span className="text-sm text-muted">
              · נבדק מול אלי אקספרס לכל מוצר (לגרסה הבסיסית שלו), עד 14 בדיקות בריצה
            </span>
          </span>
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="telegramEnabled"
            defaultChecked={settings.telegramEnabled}
            className="size-5 accent-[var(--accent)]"
          />
          <span>
            <span className="font-semibold">תזמון לטלגרם כשמאשרים</span>{" "}
            <span className="text-sm text-muted">
              ·{" "}
              {telegramReady
                ? "הערוץ מחובר"
                : "הערוץ עוד לא מחובר: צריך להגדיר TELEGRAM_BOT_TOKEN ו־TELEGRAM_CHAT_ID ב־Vercel"}
            </span>
          </span>
        </label>
        <PendingButton className={`${btnPrimary} ${btnMd}`} busyLabel="שומרים…">
          שמירה
        </PendingButton>
        <FormProgress ops={{ default: { label: "שומרים את ההגדרות", expectedMs: 1500 } }} />
      </form>
    </section>
  );
}

function Rates({ c }: { c: Candidate }) {
  const p = c.product;
  const hot = p.hotCommissionRatePct ?? null;
  return (
    <p className="text-sm">
      <span className="font-semibold">עמלה רגילה:</span>{" "}
      <bdi dir="ltr" className="font-bold">
        {p.commissionRatePct ?? "-"}%
      </bdi>
      {hot !== null && hot > (p.commissionRatePct ?? 0) && (
        <>
          {" · "}
          <span className={hot >= HOT_BONUS_PCT ? "font-semibold text-accent-ink" : "text-muted"}>
            עמלת Hot: <bdi dir="ltr">{hot}%</bdi> (לא מאומת)
          </span>
        </>
      )}
    </p>
  );
}

function ProductFacts({ c }: { c: Candidate }) {
  const p = c.product;
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      <div className="flex gap-1">
        <dt>מחיר:</dt>
        <dd className="text-ink">
          <bdi dir="ltr">₪{p.price}</bdi>
          {p.originalPrice && p.originalPrice > p.price && (
            <>
              {" "}
              במקום <bdi dir="ltr">₪{p.originalPrice}</bdi>
            </>
          )}
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>משוב:</dt>
        <dd className="text-ink">
          <bdi dir="ltr">{p.positiveFeedbackPct ?? "-"}%</bdi>
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>נמכרו ב־30 יום:</dt>
        <dd className="text-ink">
          <bdi dir="ltr">{p.unitsSold === null ? "-" : formatCount(p.unitsSold)}</bdi>
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>משלוח לישראל:</dt>
        <dd className="text-ink">
          {!p.shipping ? (
            "לא נבדק"
          ) : (
            <>
              {p.shipping.feeIls === 0 ? "חינם" : <bdi dir="ltr">₪{p.shipping.feeIls}</bdi>}
              {p.shipping.minDays !== null && p.shipping.maxDays !== null && (
                <>
                  {" "}
                  ·{" "}
                  <bdi dir="ltr">
                    {p.shipping.minDays}-{p.shipping.maxDays}
                  </bdi>{" "}
                  ימים
                </>
              )}
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** Every photo and the AliExpress video, each downloadable as a file (for the motion video). */
function Media({ c }: { c: Candidate }) {
  const p = c.product;
  const photos = p.imageUrls.length ? p.imageUrls : [p.mainImageUrl];
  const items: GalleryItem[] = [
    ...(p.videoUrl
      ? [
          {
            type: "video" as const,
            src: p.videoUrl,
            download: downloadHref(p.videoUrl, `${c.product_id}-video.mp4`),
          },
        ]
      : []),
    ...photos.map((url, i) => ({
      type: "image" as const,
      src: url,
      download: downloadHref(url, `${c.product_id}-${i + 1}.jpg`),
    })),
  ];
  return (
    <section aria-label="תמונות ווידאו" className="space-y-2">
      <h3 className="text-sm font-semibold">
        תמונות ווידאו (<bdi dir="ltr">{photos.length}</bdi> תמונות{p.videoUrl ? " ווידאו" : ""}).
        לחיצה מגדילה, ושם אפשר גם להוריד.
      </h3>
      <MediaGallery items={items} title={hotTitle(p.title)} />
    </section>
  );
}

function OwnVideo({ c, preview }: { c: Candidate; preview: string | null }) {
  return (
    <div className="space-y-2">
      {preview && (
        <div className="flex items-start gap-3">
          <video
            src={preview}
            controls
            preload="metadata"
            className="h-40 rounded-lg border border-line bg-black"
          />
          <form action={videoRemoveAction}>
            <input type="hidden" name="id" value={c.id} />
            <button type="submit" className={`${btnSecondary} ${btnSm} gap-1`}>
              <Trash2 aria-hidden className="size-4" />
              הסרה
            </button>
          </form>
        </div>
      )}
      <VideoUpload candidateId={c.id} hasVideo={Boolean(c.video_path)} />
    </div>
  );
}

/** The row of the queue: photo, title, rates, price, and what the drawer holds. */
/** The catalog category a candidate belongs to (a slice by its second-level id first). */
function catalogKeyOf(c: Candidate): string | null {
  const { firstId, secondId } = c.product.category;
  const slice = CATALOG.find((x) => x.slice && x.slice.subcategoryId === secondId);
  if (slice) return slice.key;
  return CATALOG.find((x) => !x.slice && x.firstLevelId === firstId)?.key ?? null;
}

/** Filter chips by catalog category (owner request 2026-10-27): the ones present, with counts. */
function CategoryFilter({
  items,
  current,
  tab,
}: {
  items: Candidate[];
  current: string;
  tab: "queue";
}) {
  const counts = new Map<string, number>();
  for (const c of items) {
    const k = catalogKeyOf(c) ?? "other";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  if (counts.size < 2) return null;
  const base = `/admin/agents${tab === "queue" ? "" : `?tab=${tab}`}`;
  const href = (key: string) =>
    key ? `${base}${base.includes("?") ? "&" : "?"}cat=${encodeURIComponent(key)}` : base;
  const chips = [
    { key: "", label: "הכל", n: items.length },
    ...CATALOG.filter((c) => counts.has(c.key)).map((c) => ({
      key: c.key,
      label: c.nameHe,
      n: counts.get(c.key)!,
    })),
    ...(counts.has("other") ? [{ key: "other", label: "אחר", n: counts.get("other")! }] : []),
  ];
  return (
    <nav aria-label="סינון לפי קטגוריה" className="flex flex-wrap gap-1.5">
      {chips.map((chip) => {
        const on = chip.key === current;
        return (
          <Link
            key={chip.key || "all"}
            href={href(chip.key)}
            aria-current={on ? "page" : undefined}
            scroll={false}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${
              on
                ? "border-ink bg-ink text-invert-ink"
                : "border-line bg-surface text-ink hover:border-muted"
            }`}
          >
            {chip.label}
            <span className={on ? "opacity-80" : "text-muted"}>{chip.n}</span>
          </Link>
        );
      })}
    </nav>
  );
}

const inCategory = (c: Candidate, cat: string) => !cat || (catalogKeyOf(c) ?? "other") === cat;

/** A card's top: the photo, square, with the standard rate and the suspect-price mark on it. */
function CardMedia({ c }: { c: Candidate }) {
  const p = c.product;
  return (
    <div className="pointer-events-none relative aspect-square bg-surface-2">
      <ProductImage
        src={p.imageUrls[0] ?? p.mainImageUrl}
        alt=""
        className="size-full"
        iconClassName="size-8"
        sizes="(min-width: 1024px) 240px, 50vw"
      />
      <span className="absolute start-2 top-2 rounded-full bg-surface/95 px-2.5 py-0.5 text-xs font-bold text-ink shadow">
        עמלה <bdi dir="ltr">{p.commissionRatePct ?? "-"}%</bdi>
      </span>
      {(p.videoUrl || c.video_path) && (
        <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-full bg-ink/80 px-2 py-0.5 text-xs font-bold text-invert-ink">
          <Film aria-hidden className="size-3.5" />
          {c.video_path ? "שלך" : "וידאו"}
        </span>
      )}
      {p.price < SUSPECT_PRICE_ILS && (
        <span className="absolute end-2 bottom-2 rounded-full bg-gold px-2.5 py-0.5 text-xs font-bold text-on-gold">
          ⚠ מחיר חשוד
        </span>
      )}
    </div>
  );
}

/** A card's text: title, price, sales, feedback, free shipping. */
function CardBody({ c, note }: { c: Candidate; note?: string }) {
  const p = c.product;
  return (
    <>
      <p className="line-clamp-2 text-sm font-semibold leading-snug">{hotTitle(p.title)}</p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
        <bdi dir="ltr" className="text-sm font-bold text-ink">
          ₪{p.price}
        </bdi>
        <span>
          <bdi dir="ltr">{p.unitsSold === null ? "-" : formatCount(p.unitsSold)}</bdi> נמכרו
        </span>
        {p.positiveFeedbackPct !== null && (
          <span>
            <bdi dir="ltr">{p.positiveFeedbackPct}%</bdi> משוב
          </span>
        )}
        {p.shipping?.feeIls === 0 && (
          <span className="inline-flex items-center gap-1 font-semibold text-trust">
            <Truck aria-hidden className="size-3.5" />
            משלוח חינם
          </span>
        )}
      </p>
      {note && <p className="text-xs text-muted">{note}</p>}
    </>
  );
}

/** The drawer of a pending candidate: everything, and the editable post with all the actions. */
function PendingDrawer({
  c,
  videoPreview,
  telegramOn,
  telegramReady,
}: {
  c: Candidate;
  videoPreview: string | null;
  telegramOn: boolean;
  telegramReady: boolean;
}) {
  return (
    <>
      <div className="flex gap-3">
        <ProductImage
          src={c.product.imageUrls[0] ?? c.product.mainImageUrl}
          alt=""
          className="size-28 shrink-0 rounded-xl border border-line"
          iconClassName="size-8"
          sizes="112px"
        />
        <div className="min-w-0 space-y-1.5">
          <Link
            href={`/p/${encodeURIComponent(c.product_id)}`}
            target="_blank"
            className="line-clamp-3 font-semibold underline-offset-4 hover:underline"
          >
            {hotTitle(c.product.title)}
          </Link>
          <Rates c={c} />
          <ProductFacts c={c} />
          {c.why_he && <p className="text-sm text-muted">{c.why_he}</p>}
        </div>
      </div>
      {c.product.price < SUSPECT_PRICE_ILS && (
        <p className="rounded-xl bg-gold-soft px-3 py-2 text-sm font-semibold text-ink">
          מחיר נמוך מאוד: לעיתים זה המחיר של וריאציה זולה אחת (מדבקה, כיסוי) ולא של המוצר בתמונה.
          בדקו באלי אקספרס לפני שמאשרים.
        </p>
      )}
      <Media c={c} />
      <section aria-label="סרטון לפרסום" className="space-y-2">
        <h3 className="font-semibold">סרטון לפרסום</h3>
        <OwnVideo c={c} preview={videoPreview} />
      </section>
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="id" value={c.id} />
        <label className="block space-y-1">
          <span className="font-semibold">הפוסט לטלגרם (אפשר לערוך)</span>
          <textarea
            name="post"
            rows={12}
            maxLength={1000}
            defaultValue={c.post_he}
            className={`${inputClass} leading-relaxed`}
          />
        </label>
        <p className="text-xs text-muted">
          השורה ״🔗 קישור לקנייה״ הופכת בטלגרם לקישור הקצר ״לקנייה באלי אקספרס ←״.
        </p>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="telegram"
            defaultChecked={telegramOn}
            disabled={!telegramOn}
            className="size-5 accent-[var(--accent)]"
          />
          <Send aria-hidden className="size-4" />
          {telegramOn ? "לתזמן לטלגרם (לשעה הפנויה הבאה)" : "טלגרם כבוי או לא מחובר"}
        </label>
        <ActionButtons telegramReady={telegramReady} size={btnMd} />
        <details className="text-xs text-muted">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">
            מה עושה כל כפתור?
          </summary>
          <p>
            ״אישור״ מעלה למומלצים ומתזמן לשעה הפנויה הבאה. ״פרסום עכשיו״ מאשר ושולח לטלגרם מיד, בלי
            תזמון ובלי הגבלת שישי־שבת (לבדיקות). ״כתיבה מחדש״ כותבת את הפוסט שוב עם המודל שבחרתם,
            כולל הקופונים שבתוקף (בערך סנט אחד), ומבטלת שינויים שעשיתם בטקסט. ״לא מתאים״ מסיר את
            המוצר והוא לא יוצע שוב.
          </p>
        </details>
      </form>
    </>
  );
}

/** The four actions (owner's screenshot, 2026-10-27), in the drawer and on every card. */
function ActionButtons({ telegramReady, size }: { telegramReady: boolean; size: string }) {
  const small = size === btnSm;
  // On a card: the approval across the whole width, the three others under it (owner request
  // 2026-11-09: the buttons' places).
  return (
    <>
      <div className={small ? "grid grid-cols-3 gap-1.5" : "flex flex-wrap gap-2"}>
        <PendingButton
          op="approve"
          busyLabel="מאשרים…"
          className={`${btnPrimary} ${size} ${small ? "col-span-3" : ""}`}
        >
          <Check aria-hidden className="size-4" />
          אישור
        </PendingButton>
        <PendingButton
          op="publish"
          busyLabel="שולחים…"
          formAction={publishNowAction}
          off={!telegramReady}
          className={`${btnSecondary} ${size}`}
        >
          <Send aria-hidden className="size-4" />
          {small ? "עכשיו" : "פרסום עכשיו"}
        </PendingButton>
        <PendingButton
          op="rewrite"
          busyLabel="כותבים…"
          formAction={rewriteAction}
          className={`${btnSecondary} ${size}`}
        >
          <PenLine aria-hidden className="size-4" />
          {small ? "כתיבה" : "כתיבה מחדש"}
        </PendingButton>
        <PendingButton
          op="reject"
          busyLabel="מסירים…"
          formAction={rejectAction}
          className={`${btnSecondary} ${size}`}
        >
          <X aria-hidden className="size-4" />
          {small ? "לא" : "לא מתאים"}
        </PendingButton>
      </div>
      <FormProgress
        ops={{
          approve: { label: "מאשרים ומתזמנים לטלגרם", expectedMs: 2000 },
          publish: { label: "שולחים לערוץ הטלגרם", expectedMs: 6000 },
          rewrite: { label: "המודל כותב את הפוסט מחדש", expectedMs: 20000 },
          reject: { label: "מסירים את המוצר", expectedMs: 1500 },
        }}
      />
    </>
  );
}

function Queue({
  pending,
  telegramOn,
  telegramReady,
  openId,
  cat,
}: {
  pending: { c: Candidate; videoPreview: string | null }[];
  telegramOn: boolean;
  telegramReady: boolean;
  openId: string;
  cat: string;
}) {
  const shown = pending.filter(({ c }) => inCategory(c, cat));
  return (
    <section aria-labelledby="queue" className="space-y-4">
      <h2 id="queue" className="sr-only">
        ממתינים לאישור ({pending.length})
      </h2>
      <section aria-labelledby="find" className={`${card} space-y-3 p-4 sm:p-5`}>
        <h3 id="find" className="flex items-center gap-2 font-bold">
          <Search aria-hidden className="size-5 text-accent" />
          חיפוש מוצרים חדשים
        </h3>
        <RunFinder categories={CATALOG.map((c) => ({ key: c.key, name: c.nameHe }))} />
      </section>
      <CategoryFilter items={pending.map((x) => x.c)} current={cat} tab="queue" />
      {shown.length > 1 && <BulkBar telegramOn={telegramOn} total={shown.length} />}
      {!shown.length ? (
        <p className={`${card} p-5 text-muted`}>
          אין כרגע מוצרים שממתינים{cat ? " בקטגוריה הזו" : ""}. הסוכן ימצא חדשים בריצה הבאה, או לחצו
          ״הרצה עכשיו״.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map(({ c, videoPreview }) => (
            <li key={c.id}>
              <CandidateDrawer
                title={hotTitle(c.product.title)}
                defaultOpen={openId === c.id}
                card={{
                  media: (
                    <div className="relative">
                      <CardMedia c={c} />
                      <label className="absolute end-2 bottom-2 z-10 grid size-11 cursor-pointer place-items-center rounded-full bg-surface/95 shadow">
                        <span className="sr-only">בחירת {hotTitle(c.product.title)}</span>
                        <input
                          type="checkbox"
                          name="ids"
                          value={c.id}
                          form={BULK_FORM_ID}
                          className="size-5 accent-[var(--accent)]"
                        />
                      </label>
                    </div>
                  ),
                  body: <CardBody c={c} />,
                  actions: (
                    // The card's quick actions: the post as written, scheduled when Telegram is on.
                    <form action={approveAction} className="space-y-2">
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="post" value={c.post_he} />
                      {telegramOn && <input type="hidden" name="telegram" value="on" />}
                      <ActionButtons telegramReady={telegramReady} size={btnSm} />
                    </form>
                  ),
                }}
              >
                <PendingDrawer
                  c={c}
                  videoPreview={videoPreview}
                  telegramOn={telegramOn}
                  telegramReady={telegramReady}
                />
              </CandidateDrawer>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One form button of a post's line (the plan, the history). */
function RowAction({
  action,
  id,
  fields = {},
  label,
  busyLabel,
  Icon,
  primary = false,
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  fields?: Record<string, string>;
  label: string;
  busyLabel: string;
  Icon: LucideIcon;
  primary?: boolean;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingButton
        busyLabel={busyLabel}
        className={`${primary ? btnPrimary : btnSecondary} ${btnSm} w-full sm:w-auto`}
      >
        <Icon aria-hidden className="size-4" />
        {label}
      </PendingButton>
    </form>
  );
}

/** A post's line: its time, photo, title, numbers, the post itself (folded), and its actions. */
function PostRow({ c, time, children }: { c: Candidate; time?: string; children?: ReactNode }) {
  const p = c.product;
  return (
    <div className="flex flex-wrap items-start gap-3 p-3 sm:flex-nowrap sm:items-center sm:p-4">
      {time && (
        <span className="w-14 shrink-0 pt-1 text-center text-lg font-bold tabular-nums sm:pt-0">
          <bdi dir="ltr">{time}</bdi>
        </span>
      )}
      <ProductImage
        src={p.imageUrls[0] ?? p.mainImageUrl}
        alt=""
        className="size-16 shrink-0 rounded-lg border border-line"
        iconClassName="size-6"
        sizes="64px"
      />
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <Link
          href={`/p/${encodeURIComponent(c.product_id)}`}
          target="_blank"
          className="line-clamp-2 text-sm font-semibold underline-offset-4 hover:underline"
        >
          {hotTitle(p.title)}
        </Link>
        <p className="flex flex-wrap gap-x-2 text-xs text-muted">
          <bdi dir="ltr" className="font-bold text-ink">
            ₪{p.price}
          </bdi>
          <span>
            <bdi dir="ltr">{p.unitsSold === null ? "-" : formatCount(p.unitsSold)}</bdi> נמכרו
          </span>
          {c.telegram_error && <span className="text-ink">טלגרם נכשל: {c.telegram_error}</span>}
        </p>
        {!c.telegram_posted_at && !hasBenefits(c.post_he) && (
          <p className="inline-block rounded-md bg-gold-soft px-2 py-0.5 text-xs font-semibold text-ink">
            בפוסט חסרים יתרונות: הוא ייכתב מחדש אוטומטית לפני שהוא יוצא
          </p>
        )}
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent-ink">
            הצגת הפוסט
          </summary>
          <p className="whitespace-pre-line rounded-[10px] bg-surface-2 p-3">{c.post_he}</p>
        </details>
      </div>
      {children && (
        <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:shrink-0 sm:flex-wrap sm:justify-end">
          {children}
        </div>
      )}
    </div>
  );
}

const PLAN_DAY_NAMES = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

function hhmm(date: Date): string {
  const p = israelParts(date);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/**
 * "לוח פרסום" (owner request 2026-11-09): what goes out to the channel and when, day by day, the
 * free slots between, and the approved products that have no time.
 */
function Schedule({
  queued,
  unscheduled,
  telegramOn,
  telegramReady,
}: {
  queued: Candidate[];
  unscheduled: Candidate[];
  telegramOn: boolean;
  telegramReady: boolean;
}) {
  const now = new Date();
  const days = planDays(
    now,
    queued.map((c) => ({ c, due: new Date(c.telegram_due_at!) })),
  );
  const last = queued.at(-1)?.telegram_due_at;
  return (
    <section aria-labelledby="schedule" className="space-y-4">
      <h2 id="schedule" className="sr-only">
        לוח הפרסום ({queued.length})
      </h2>
      <p className="text-sm text-muted">
        {queued.length
          ? `${queued.length} פוסטים מתוזמנים, האחרון ב${slotLabel(new Date(last!))}. `
          : "אין פוסטים מתוזמנים. "}
        מוצר שמאשרים נכנס לשעה הפנויה שאחרי האחרון. שעות הפרסום:{" "}
        <bdi dir="ltr">{TELEGRAM_SLOTS.join(" · ")}</bdi>, בלי שישי מ־17:00 עד מוצאי שבת 19:30.
      </p>
      {!telegramOn && (
        <p className="rounded-[10px] bg-gold-soft px-3 py-2 text-sm font-semibold text-ink">
          {telegramReady
            ? "התזמון לטלגרם כבוי בהגדרות: הפוסטים בלוח לא יוצאים עד שמפעילים אותו."
            : "הערוץ לא מחובר: הפוסטים בלוח לא יוצאים."}
        </p>
      )}
      <ol className="space-y-4">
        {days.map((day) => {
          const posts = day.rows.filter((r) => r.item).length;
          return (
            <li key={day.key} className={`${card} overflow-hidden`}>
              <h3 className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line bg-surface-2 px-4 py-2.5">
                <span className="font-bold">
                  {day.label} <span className="font-normal text-muted">{day.date}</span>
                </span>
                <span className="text-sm text-muted">
                  {posts ? `${posts} פוסטים` : "אין פוסטים"}
                  {day.quiet ? " · בשבת לא מפרסמים" : ""}
                </span>
              </h3>
              {day.rows.length ? (
                <ul className="divide-y divide-line">
                  {day.rows.map((r) => (
                    <li key={`${r.at.toISOString()}-${r.item?.c.id ?? "free"}`}>
                      {r.item ? (
                        <PostRow c={r.item.c} time={r.time}>
                          {telegramReady && (
                            <RowAction
                              action={publishNowAction}
                              id={r.item.c.id}
                              fields={{ tab: "schedule" }}
                              label="פרסום עכשיו"
                              busyLabel="שולחים…"
                              Icon={Send}
                            />
                          )}
                          <RowAction
                            action={unscheduleAction}
                            id={r.item.c.id}
                            label="הוצאה מהלוח"
                            busyLabel="מוציאים…"
                            Icon={CalendarX}
                          />
                        </PostRow>
                      ) : (
                        <p className="flex items-center gap-3 px-3 py-2 text-sm text-muted sm:px-4">
                          <span className="w-14 shrink-0 text-center font-semibold tabular-nums">
                            <bdi dir="ltr">{r.time}</bdi>
                          </span>
                          פנוי
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-4 text-sm text-muted">אין עוד שעות פרסום ביום הזה.</p>
              )}
            </li>
          );
        })}
      </ol>
      {unscheduled.length > 0 && (
        <section aria-labelledby="unscheduled" className="space-y-2">
          <h3 id="unscheduled" className="flex items-center gap-2 text-lg font-bold">
            <CalendarClock aria-hidden className="size-5 text-accent" />
            מאושרים בלי מועד ({unscheduled.length})
          </h3>
          <p className="text-sm text-muted">
            מופיעים במומלצים באתר, אבל לא יוצאים לטלגרם: אושרו כשהתזמון היה כבוי, הוצאו מהלוח, או
            שהפרסום שלהם נכשל.
          </p>
          <ul className={`${card} divide-y divide-line`}>
            {unscheduled.map((c) => (
              <li key={c.id}>
                <PostRow c={c}>
                  {telegramOn && (
                    <RowAction
                      action={scheduleAgainAction}
                      id={c.id}
                      label="תזמון"
                      busyLabel="מתזמנים…"
                      Icon={CalendarClock}
                      primary
                    />
                  )}
                  {telegramReady && (
                    <RowAction
                      action={publishNowAction}
                      id={c.id}
                      fields={{ tab: "schedule" }}
                      label="פרסום עכשיו"
                      busyLabel="שולחים…"
                      Icon={Send}
                    />
                  )}
                  <RowAction
                    action={rejectAction}
                    id={c.id}
                    fields={{ tab: "schedule" }}
                    label="הסרה מהמומלצים"
                    busyLabel="מסירים…"
                    Icon={Trash2}
                  />
                </PostRow>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

/**
 * "פורסמו" (owner request 2026-11-09): what went out to the channel, the latest first, by day;
 * each can go out once more, now or at the end of the queue.
 */
function Published({
  posted,
  telegramOn,
  telegramReady,
}: {
  posted: Candidate[];
  telegramOn: boolean;
  telegramReady: boolean;
}) {
  if (!posted.length) {
    return <p className={`${card} p-5 text-muted`}>עוד לא פורסם אף מוצר בטלגרם.</p>;
  }
  const now = new Date();
  const today = israelDayKey(now);
  const yesterday = israelDayKey(new Date(now.getTime() - 86_400_000));
  const days: { key: string; title: string; items: Candidate[] }[] = [];
  for (const c of posted) {
    const at = new Date(c.telegram_posted_at!);
    const key = israelDayKey(at);
    let day = days.find((d) => d.key === key);
    if (!day) {
      const p = israelParts(at);
      const name =
        key === today ? "היום" : key === yesterday ? "אתמול" : `יום ${PLAN_DAY_NAMES[p.weekday]}`;
      day = { key, title: `${name} ${p.day}.${p.month}`, items: [] };
      days.push(day);
    }
    day.items.push(c);
  }
  return (
    <section aria-labelledby="published" className="space-y-4">
      <h2 id="published" className="sr-only">
        פורסמו ({posted.length})
      </h2>
      <p className="text-sm text-muted">
        {posted.length} הפוסטים האחרונים שיצאו לערוץ. ״פרסום שוב״ שולח את המוצר עוד פעם, עם המחיר
        והקופונים של אותו רגע: עכשיו, או בשעה הפנויה שאחרי האחרון בלוח.
      </p>
      <ol className="space-y-4">
        {days.map((day) => (
          <li key={day.key} className={`${card} overflow-hidden`}>
            <h3 className="flex items-baseline justify-between gap-2 border-b border-line bg-surface-2 px-4 py-2.5">
              <span className="font-bold">{day.title}</span>
              <span className="text-sm text-muted">{day.items.length} פוסטים</span>
            </h3>
            <ul className="divide-y divide-line">
              {day.items.map((c) => (
                <li key={c.id}>
                  <PostRow c={c} time={hhmm(new Date(c.telegram_posted_at!))}>
                    {telegramReady && (
                      <RowAction
                        action={publishNowAction}
                        id={c.id}
                        fields={{ again: "1", tab: "published" }}
                        label="פרסום שוב עכשיו"
                        busyLabel="שולחים…"
                        Icon={Repeat}
                      />
                    )}
                    {telegramOn && (
                      <RowAction
                        action={scheduleAgainAction}
                        id={c.id}
                        label="תזמון שוב"
                        busyLabel="מתזמנים…"
                        Icon={CalendarClock}
                      />
                    )}
                  </PostRow>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Runs({ runs }: { runs: AgentRun[] }) {
  return (
    <section aria-labelledby="runs" className="space-y-4">
      <h2 id="runs" className="sr-only">
        ריצות אחרונות
      </h2>
      {!runs.length ? (
        <p className={`${card} p-5 text-muted`}>עוד לא היו ריצות.</p>
      ) : (
        <div
          role="region"
          aria-labelledby="runs"
          tabIndex={0}
          className={`${card} overflow-x-auto`}
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/60 text-muted">
                {["מתי", "איך", "מצב", "נסרקו", "נוספו", "עלות", "הערה"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-2.5 whitespace-nowrap">{formatDateTime(r.started_at)}</td>
                  <td className="px-3 py-2.5">{r.trigger === "cron" ? "אוטומטית" : "ידנית"}</td>
                  <td className="px-3 py-2.5">
                    {RUN_STATUS[r.status] ?? r.status}
                    {r.status === "running" && (
                      <>
                        {" "}
                        <bdi dir="ltr">{r.progress}%</bdi>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <bdi dir="ltr">{formatCount(r.scanned)}</bdi>
                  </td>
                  <td className="px-3 py-2.5">
                    <bdi dir="ltr">{formatCount(r.added)}</bdi>
                  </td>
                  <td className="px-3 py-2.5">
                    <bdi dir="ltr">{money(r.cost_usd)}</bdi>
                  </td>
                  <td className="px-3 py-2.5 text-muted">
                    <bdi dir="ltr">{r.note ?? ""}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
