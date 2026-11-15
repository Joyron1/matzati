// The Telegram panel's "קבוצת חיפוש" tab (owner requests 2026-10-25): the bot's webhook, the search
// group (picked from the chats the bot was added to) and the members' daily limit. (The weekly
// category poll was cancelled by the owner on 2026-11-09.)
import { CheckCircle2, CircleDashed, Users } from "lucide-react";
import { btnPrimary, btnSecondary, btnSm, card } from "@/components/styles";
import { formatDateTime } from "@/lib/format";
import { readGroupSettings } from "@/lib/telegram/group/store";
import { webhookStatus } from "@/lib/telegram/group/server";
import { readTgDiag } from "@/lib/telegram/diag";
import { FormProgress, PendingButton } from "../progress";
import { inputClass } from "../settings/form-parts";
import { chooseSearchGroupAction, connectWebhookAction, saveGroupSettingsAction } from "./actions";

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  const Icon = done ? CheckCircle2 : CircleDashed;
  return (
    <li className="flex items-start gap-2">
      <Icon
        aria-hidden
        className={`mt-0.5 size-5 shrink-0 ${done ? "text-trust" : "text-muted"}`}
      />
      <span>{children}</span>
    </li>
  );
}

export async function GroupTab() {
  const [hook, settings, diag] = await Promise.all([
    webhookStatus().catch(() => null),
    readGroupSettings().catch(() => null),
    readTgDiag().catch(() => []),
  ]);
  const groups = (settings?.seen ?? []).filter(
    (c) =>
      (c.type === "group" || c.type === "supergroup") &&
      c.status !== "left" &&
      c.status !== "kicked",
  );
  const chosen = settings?.searchChatId ?? null;
  const chosenAdmin = groups.find((g) => g.id === chosen)?.status === "administrator";

  return (
    <div className="space-y-8">
      <section aria-labelledby="group-title" className={`${card} space-y-4 p-5 sm:p-6`}>
        <h2 id="group-title" className="flex items-center gap-2 text-xl font-bold">
          <Users aria-hidden className="size-5 text-accent" />
          קבוצת החיפושים
        </h2>
        <p className="text-sm text-muted">
          חברי הקבוצה כותבים מה הם מחפשים, והבוט עונה עם 5 המוצרים המתאימים ביותר שעברו את הסינון
          (קולאז׳ ממוספר, הנתונים וקישור שותפים לכל מוצר), עם ״חיפוש רחב באתר״ ו״קופונים״. הודעה
          שאינה חיפוש נמחקת.
        </p>
        <ol className="space-y-2 text-sm">
          <Step done={!!hook?.connected}>
            חיבור הבוט לאתר (פעם אחת).{" "}
            {hook?.lastError && (
              <span className="text-accent-ink">שגיאה אחרונה: {hook.lastError}</span>
            )}
          </Step>
          <Step done={groups.length > 0}>
            בטלגרם: יוצרים קבוצה, מוסיפים את הבוט ומגדירים אותו <b>מנהל</b> עם ההרשאה ״מחיקת
            הודעות״. הקבוצה תופיע כאן.
          </Step>
          <Step done={!!chosen}>בוחרים כאן את הקבוצה כקבוצת החיפושים.</Step>
          <Step done={!!chosenAdmin}>הבוט מנהל בקבוצה (בלי זה הוא לא רואה הודעות ולא מוחק).</Step>
        </ol>
        {!hook?.connected && (
          <form action={connectWebhookAction} className="space-y-2">
            <PendingButton className={`${btnPrimary} ${btnSm}`} busyLabel="מחברים…">
              חיבור הבוט
            </PendingButton>
            <FormProgress ops={{ default: { label: "מחברים את הבוט לאתר", expectedMs: 2000 } }} />
          </form>
        )}
        {groups.length > 0 && (
          <ul className="divide-y divide-line rounded-[10px] border border-line">
            {groups.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span className="min-w-0">
                  <span className="font-semibold">{g.title || g.id}</span>{" "}
                  <span className="text-sm text-muted">
                    · {g.status === "administrator" ? "הבוט מנהל" : "הבוט עוד לא מנהל"}
                  </span>
                </span>
                {g.id === chosen ? (
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-trust">
                    <CheckCircle2 aria-hidden className="size-4" />
                    קבוצת החיפושים
                  </span>
                ) : (
                  <form action={chooseSearchGroupAction}>
                    <input type="hidden" name="chatId" value={g.id} />
                    <PendingButton className={`${btnSecondary} ${btnSm}`} busyLabel="שומרים…">
                      בחירה כקבוצת החיפושים
                    </PendingButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="tg-diag" className={`${card} space-y-3 p-5 sm:p-6`}>
        <h2 id="tg-diag" className="text-lg font-bold">
          מה הגיע לאחרונה מטלגרם
        </h2>
        {hook && (
          <p className="text-sm text-muted">
            ממתינים אצל טלגרם: {hook.pending}
            {hook.lastError ? ` · שגיאה אחרונה של טלגרם: ${hook.lastError}` : " · אין שגיאות"}
          </p>
        )}
        {!diag.length ? (
          <p className="text-sm">
            עוד לא הגיע שום עדכון מטלגרם מאז שהבדיקה הותקנה. כתבו הודעה בקבוצה ורעננו את העמוד.
          </p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {diag.map((e, i) => (
              <li key={i} className="py-2">
                <span className="font-semibold">{formatDateTime(e.at)}</span> · {e.kind}
                {e.chatType ? ` · ${e.chatType}` : ""}
                {e.chatTitle ? ` · ״${e.chatTitle}״` : ""}
                {e.chatId ? (
                  <>
                    {" "}
                    ·{" "}
                    <bdi dir="ltr" className="font-mono">
                      {e.chatId}
                    </bdi>
                  </>
                ) : null}
                {e.error && <span className="block text-accent-ink">{e.error}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="group-settings" className={`${card} space-y-4 p-5 sm:p-6`}>
        <h2 id="group-settings" className="text-xl font-bold">
          הגדרות
        </h2>
        <form action={saveGroupSettingsAction} className="space-y-4">
          <label className="block max-w-xs space-y-1.5">
            <span className="font-semibold">חיפושים ביום לכל חבר בקבוצה</span>
            <input
              type="number"
              name="dailyLimit"
              min={1}
              max={100}
              defaultValue={settings?.dailyLimit ?? 10}
              className={inputClass}
            />
          </label>

          <PendingButton className={`${btnPrimary} ${btnSm}`} busyLabel="שומרים…">
            שמירה
          </PendingButton>
        </form>
      </section>
    </div>
  );
}
