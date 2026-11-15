import { describe, expect, it } from "vitest";
import {
  isQuietTime,
  israelParts,
  israelTime,
  israelDayKey,
  nextSlot,
  planDays,
  queueEndSlot,
  slotLabel,
} from "./schedule";

describe("the plan by days", () => {
  // Monday 2026-11-09 13:00 Israel (UTC+2).
  const now = new Date("2026-11-09T11:00:00Z");
  const at = (iso: string) => ({ due: new Date(iso) });

  it("gives each day's slots to come, a post where it is given, free slots otherwise", () => {
    const a = at("2026-11-09T13:00:00Z"); // 15:00 today
    const b = at("2026-11-10T07:00:00Z"); // 09:00 tomorrow
    const days = planDays(now, [b, a]);
    expect(days.map((d) => d.label)).toEqual(["היום", "מחר", "יום ד׳"]);
    expect(days[0].rows.map((r) => [r.time, r.item])).toEqual([
      ["15:00", a],
      ["18:00", null],
      ["20:00", null],
      ["22:00", null],
    ]);
    expect(days[1].rows[0]).toMatchObject({ time: "09:00", item: b });
    expect(days[1].rows).toHaveLength(6);
    expect(days[1].date).toBe("10.11");
  });

  it("keeps a passed post in today and a post off the slots in its own row", () => {
    const late = at("2026-11-09T08:00:00Z"); // 10:00 today, passed
    const odd = at("2026-11-10T08:30:00Z"); // 10:30 tomorrow
    const days = planDays(now, [late, odd], { minDays: 1 });
    expect(days[0].rows[0]).toMatchObject({ time: "10:00", item: late });
    expect(days[1].rows.map((r) => r.time)).toEqual([
      "09:00",
      "10:30",
      "12:00",
      "15:00",
      "18:00",
      "20:00",
      "22:00",
    ]);
  });

  it("runs to the day of the last post and leaves Shabbat's slots out", () => {
    const friday = planDays(now, [at("2026-11-14T18:00:00Z")]); // Saturday 20:00
    expect(friday.at(-1)?.key).toBe("2026-11-14");
    const fri = friday.find((d) => d.key === "2026-11-13")!;
    expect(fri.quiet).toBe(true);
    expect(fri.rows.map((r) => r.time)).toEqual(["09:00", "12:00", "15:00"]);
    expect(friday.at(-1)!.rows.map((r) => r.time)).toEqual(["20:00", "22:00"]);
    expect(israelDayKey(now)).toBe("2026-11-09");
  });
});

// 2026-10-23 is a Friday; Israel is UTC+3 until 2026-10-25 (then UTC+2).
describe("agent schedule", () => {
  it("reads and builds Israel times across the DST change", () => {
    expect(israelTime(2026, 10, 22, 20, 0).toISOString()).toBe("2026-10-22T17:00:00.000Z");
    expect(israelTime(2026, 10, 27, 20, 0).toISOString()).toBe("2026-10-27T18:00:00.000Z");
    expect(israelParts(new Date("2026-10-23T14:00:00Z"))).toMatchObject({ weekday: 5, hour: 17 });
  });

  it("is quiet from Friday 17:00 to Saturday 19:30", () => {
    expect(isQuietTime(israelTime(2026, 10, 23, 16, 59))).toBe(false);
    expect(isQuietTime(israelTime(2026, 10, 23, 17, 0))).toBe(true);
    expect(isQuietTime(israelTime(2026, 10, 24, 19, 29))).toBe(true);
    expect(isQuietTime(israelTime(2026, 10, 24, 19, 30))).toBe(false);
    expect(isQuietTime(israelTime(2026, 10, 25, 10, 0))).toBe(false);
  });

  it("gives the next free slot, never in the quiet time, never twice", () => {
    // Friday 16:00: 15:00 passed and 18:00-22:00 are quiet; Saturday's 09:00-18:00 too; Saturday
    // 20:00 is the first, then 22:00.
    const friday = israelTime(2026, 10, 23, 16, 0);
    const first = nextSlot(friday, []);
    expect(first && slotLabel(first)).toBe("יום ש׳ 20:00, 24.10");
    const second = nextSlot(friday, [first!]);
    expect(second && slotLabel(second)).toBe("יום ש׳ 22:00, 24.10");
  });

  it("leaves time to look again before a slot", () => {
    const at = nextSlot(israelTime(2026, 10, 26, 8, 55), []);
    expect(at && slotLabel(at)).toBe("יום ב׳ 12:00, 26.10");
  });

  it("puts a new post after every scheduled one, never into an earlier gap", () => {
    const now = israelTime(2026, 10, 27, 9, 0);
    const scheduled = [israelTime(2026, 10, 27, 15, 0), israelTime(2026, 10, 28, 20, 0)];
    // Today 12:00 and 18:00 are free, but the queue ends on Wednesday 20:00.
    const at = queueEndSlot(now, scheduled);
    expect(at && slotLabel(at)).toBe("יום ד׳ 22:00, 28.10");
    // An empty queue: the next free slot.
    const first = queueEndSlot(now, []);
    expect(first && slotLabel(first)).toBe("יום ג׳ 12:00, 27.10");
  });
});
