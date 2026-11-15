// When the agents' approved posts go out (owner decisions 2026-10-23), pure: Israel time, fixed
// slots, never from Friday 17:00 to Saturday 19:30 (Shabbat and its eve, with margin).

export const ISRAEL_TZ = "Asia/Jerusalem";

/**
 * Telegram's daily slots (Israel time); at most one post per slot. Six a day (owner request
 * 2026-11-01; was 10:00, 15:00, 20:00): morning commute, lunch, end of the work day, the way home,
 * the evening's peak of scrolling, and before sleep.
 */
export const TELEGRAM_SLOTS = ["09:00", "12:00", "15:00", "18:00", "20:00", "22:00"] as const;

/** A slot sooner than this after the approval is skipped (time to look at the post again). */
export const MIN_LEAD_MS = 10 * 60_000;

/** How far ahead a slot is looked for. */
export const MAX_DAYS_AHEAD = 60;

interface IsraelParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The Israel calendar date and clock time of `date`. */
export function israelParts(date: Date): IsraelParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ISRAEL_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    weekday: WEEKDAYS.indexOf(get("weekday")),
  };
}

/** The instant of an Israel wall-clock time (daylight saving included). */
export function israelTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // The offset at the guess, then once more at the corrected instant (the day DST changes).
  let instant = guess;
  for (let i = 0; i < 2; i++) {
    const p = israelParts(new Date(instant));
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    instant += guess - shown;
  }
  return new Date(instant);
}

/** Friday 17:00 to Saturday 19:30, Israel time: nothing is posted. */
export function isQuietTime(date: Date): boolean {
  const p = israelParts(date);
  const minutes = p.hour * 60 + p.minute;
  if (p.weekday === 5) return minutes >= 17 * 60;
  if (p.weekday === 6) return minutes < 19 * 60 + 30;
  return false;
}

/**
 * The next free slot after `now` (+ MIN_LEAD_MS): one of `slots` on any day, not in quiet time,
 * not one of `taken` (instants already given to other posts). Null when none within
 * MAX_DAYS_AHEAD.
 */
export function nextSlot(
  now: Date,
  taken: readonly Date[],
  slots: readonly string[] = TELEGRAM_SLOTS,
): Date | null {
  const takenSet = new Set(taken.map((d) => d.getTime()));
  const today = israelParts(now);
  for (let d = 0; d <= MAX_DAYS_AHEAD; d++) {
    // Noon of the day d days on: safe from DST edges when stepping days.
    const noon = israelTime(today.year, today.month, today.day, 12, 0);
    const day = israelParts(new Date(noon.getTime() + d * 86_400_000));
    for (const slot of slots) {
      const [h, m] = slot.split(":").map(Number);
      const at = israelTime(day.year, day.month, day.day, h, m);
      if (at.getTime() < now.getTime() + MIN_LEAD_MS) continue;
      if (isQuietTime(at) || takenSet.has(at.getTime())) continue;
      return at;
    }
  }
  return null;
}

/**
 * The first free slot after every post already scheduled (owner request 2026-10-28: a product added
 * to the recommended list goes to the end of the Telegram queue, never into a gap before posts
 * scheduled earlier). With nothing scheduled, the next free slot.
 */
export function queueEndSlot(
  now: Date,
  taken: readonly Date[],
  slots: readonly string[] = TELEGRAM_SLOTS,
): Date | null {
  const last = taken.reduce((max, d) => Math.max(max, d.getTime()), 0);
  return nextSlot(last > now.getTime() ? new Date(last) : now, taken, slots);
}

/** The Israel calendar date of `date`, "2026-11-09". */
export function israelDayKey(date: Date): string {
  const p = israelParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** One time of a day of the plan: a post, or a free slot (`item` null). */
export interface PlanRow<T> {
  at: Date;
  /** "20:00", Israel time. */
  time: string;
  item: T | null;
}

export interface DayPlan<T> {
  key: string;
  /** "היום", "מחר", or "יום ד׳". */
  label: string;
  /** "11.11". */
  date: string;
  /** No post goes out this day after Friday 17:00 or before Saturday 19:30. */
  quiet: boolean;
  rows: PlanRow<T>[];
}

const DAY_NAMES = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

/**
 * The Telegram plan day by day (owner request 2026-11-09: "what is to be published and when"):
 * from today to the day of the last queued post (at least `minDays` days), each day's slots still
 * to come with the post given to it, or free; a post whose time is no slot gets its own row, and a
 * post whose time has passed (it waits for the next cron, or was held back) stands in today.
 */
export function planDays<T extends { due: Date }>(
  now: Date,
  items: readonly T[],
  { slots = TELEGRAM_SLOTS, minDays = 3 }: { slots?: readonly string[]; minDays?: number } = {},
): DayPlan<T>[] {
  const todayKey = israelDayKey(now);
  const byDay = new Map<string, T[]>();
  for (const item of items) {
    const key = item.due.getTime() < now.getTime() ? todayKey : israelDayKey(item.due);
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }
  const lastKey = [...byDay.keys()].sort().at(-1) ?? todayKey;
  const today = israelParts(now);
  const noon = israelTime(today.year, today.month, today.day, 12, 0);
  const out: DayPlan<T>[] = [];
  for (let d = 0; d <= MAX_DAYS_AHEAD; d++) {
    const at = new Date(noon.getTime() + d * 86_400_000);
    const p = israelParts(at);
    const key = israelDayKey(at);
    if (key > lastKey && d >= minDays) break;
    const posts = [...(byDay.get(key) ?? [])].sort((a, b) => a.due.getTime() - b.due.getTime());
    const rows: PlanRow<T>[] = [];
    const used = new Set<T>();
    for (const slot of slots) {
      const [h, m] = slot.split(":").map(Number);
      const slotAt = israelTime(p.year, p.month, p.day, h, m);
      const item = posts.find((x) => !used.has(x) && x.due.getTime() === slotAt.getTime()) ?? null;
      if (item) {
        used.add(item);
        rows.push({ at: slotAt, time: slot, item });
      } else if (slotAt.getTime() > now.getTime() && !isQuietTime(slotAt)) {
        rows.push({ at: slotAt, time: slot, item: null });
      }
    }
    for (const item of posts) {
      if (used.has(item)) continue;
      const q = israelParts(item.due);
      const time = `${String(q.hour).padStart(2, "0")}:${String(q.minute).padStart(2, "0")}`;
      rows.push({ at: item.due, time, item });
    }
    rows.sort((a, b) => a.at.getTime() - b.at.getTime());
    out.push({
      key,
      label: d === 0 ? "היום" : d === 1 ? "מחר" : `יום ${DAY_NAMES[p.weekday]}`,
      date: `${p.day}.${p.month}`,
      quiet: p.weekday === 5 || p.weekday === 6,
      rows,
    });
  }
  return out;
}

/** "יום ג׳ 20:00, 27.10" for the admin. */
export function slotLabel(date: Date): string {
  const p = israelParts(date);
  const days = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
  const hh = String(p.hour).padStart(2, "0");
  const mm = String(p.minute).padStart(2, "0");
  return `יום ${days[p.weekday]} ${hh}:${mm}, ${p.day}.${p.month}`;
}
