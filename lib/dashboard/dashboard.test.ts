import { describe, expect, it } from "vitest";
import type { AffiliateOrder } from "@/lib/aliexpress/orders";
import { addMonths, monthGrid, monthOf, monthTitle } from "./calendar";
import { dashboardPeriods, niceMax, paidAt } from "./revenue";
import { nextSeoRun } from "./seo";

const order = (paidTime: string, commission: number, status = "Payment Completed") =>
  ({
    id: paidTime,
    status,
    paidTime,
    productId: "1",
    productTitle: null,
    productCount: 1,
    paidAmount: commission * 10,
    estimatedCommission: commission,
    finishedCommission: null,
    commissionRatePct: 10,
    currency: "USD",
    isNewBuyer: null,
  }) satisfies AffiliateOrder;

describe("dashboard revenue", () => {
  // Sunday 2026-11-15 12:00 Israel (UTC+2); Pacific is UTC-8, 10 hours behind Israel.
  const now = new Date("2026-11-15T10:00:00Z");

  it("reads AliExpress's Pacific paid time", () => {
    expect(paidAt("2026-11-13 23:30:00")?.toISOString()).toBe("2026-11-14T07:30:00.000Z");
    expect(paidAt("not a time")).toBeNull();
    expect(paidAt(null)).toBeNull();
  });

  it("puts each order in its Israel day and hour, counted orders only", () => {
    const p = dashboardPeriods(
      [
        order("2026-11-13 23:30:00", 1), // Israel 2026-11-14 09:30: yesterday, hour 9
        order("2026-11-14 01:00:00", 2), // Israel 2026-11-14 11:00: yesterday, hour 11
        order("2026-11-14 14:30:00", 4), // Israel 2026-11-15 00:30: today
        order("2026-11-10 10:00:00", 8), // Israel 2026-11-10 20:00
        order("2026-11-14 01:00:00", 100, "Invalid"),
        order("2026-10-01 10:00:00", 16), // older than 30 days
      ],
      now,
      3,
    );
    expect(p.yesterday).toMatchObject({ from: "2026-11-14", to: "2026-11-14", orders: 2 });
    expect(p.yesterday.commissionIls).toBe(9);
    expect(p.yesterday.bars).toHaveLength(24);
    expect(p.yesterday.bars[9]).toMatchObject({ commissionIls: 3, orders: 1, label: "09" });
    expect(p.yesterday.bars[10].label).toBe("");
    expect(p.week).toMatchObject({ from: "2026-11-09", to: "2026-11-15", orders: 4 });
    expect(p.week.commissionIls).toBe(45);
    expect(p.week.salesIls).toBe(450);
    expect(p.week.bars.map((b) => b.label)).toEqual(["ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳", "א׳"]);
    expect(p.week.bars[1]).toMatchObject({ name: "יום ג׳ 10.11", commissionIls: 24 });
    expect(p.month.bars).toHaveLength(30);
    expect(p.month.orders).toBe(4);
    expect(p.month.bars.at(-1)?.label).toBe("15.11");
  });

  it("rounds the scale up to a readable number", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3.2)).toBe(5);
    expect(niceMax(21)).toBe(25);
    expect(niceMax(100)).toBe(100);
  });
});

describe("dashboard calendar", () => {
  it("lays a month out in weeks from Sunday", () => {
    const weeks = monthGrid("2026-11"); // November 2026 starts on a Sunday
    expect(weeks[0][0]).toBe("2026-11-01");
    expect(weeks.at(-1)).toContain("2026-11-30");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    const feb = monthGrid("2026-02"); // starts on a Sunday, 28 days
    expect(feb).toHaveLength(4);
    expect(monthGrid("2026-12")[0].slice(0, 2)).toEqual([null, null]); // starts on a Tuesday
  });

  it("steps months across years", () => {
    expect(addMonths("2026-11", 2)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthOf("2026-11-15")).toBe("2026-11");
    expect(monthTitle("2026-11")).toContain("2026");
  });
});

describe("dashboard SEO", () => {
  it("knows the refresh cron's next run", () => {
    expect(nextSeoRun(new Date("2026-11-15T00:30:00Z")).toISOString()).toBe(
      "2026-11-15T01:00:00.000Z",
    );
    expect(nextSeoRun(new Date("2026-11-15T02:00:00Z")).toISOString()).toBe(
      "2026-11-15T03:00:00.000Z",
    );
    expect(nextSeoRun(new Date("2026-11-15T10:00:00Z")).toISOString()).toBe(
      "2026-11-16T01:00:00.000Z",
    );
  });
});
