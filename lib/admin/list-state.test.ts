import { describe, expect, it } from "vitest";
import {
  cleanListText,
  countStates,
  filterList,
  listHref,
  parseListState,
  rowState,
} from "./list-state";

const now = new Date("2026-12-20T10:00:00Z");
const past = "2026-12-01T00:00:00Z";
const future = "2027-01-01T00:00:00Z";
const row = (
  title: string,
  published: boolean,
  starts_at: string | null,
  ends_at: string | null,
) => ({
  title,
  published,
  starts_at,
  ends_at,
});
const live = row("Live deal", true, past, future);
const open = row("Open", true, null, null);
const scheduled = row("Later", true, future, null);
const draft = row("Draft", false, null, future);
const ended = row("Old", true, past, past);
const endedDraft = row("Old draft", false, null, past);
const all = [ended, live, draft, scheduled, endedDraft, open];
const title = (r: { title: string }) => [r.title];

describe("rowState", () => {
  it("names each state, ended first", () => {
    expect(all.map((r) => rowState(r, now))).toEqual([
      "ended",
      "live",
      "draft",
      "scheduled",
      "ended",
      "live",
    ]);
  });
});

describe("countStates", () => {
  it("counts every row once", () => {
    expect(countStates(all, now)).toEqual({ all: 6, live: 2, scheduled: 1, draft: 1, ended: 2 });
  });
});

describe("parseListState", () => {
  it("keeps known states and falls back to all", () => {
    expect(parseListState("draft")).toBe("draft");
    expect(parseListState("__proto__")).toBe("all");
    expect(parseListState("")).toBe("all");
  });
});

describe("filterList", () => {
  it("puts ended rows last under all", () => {
    const shown = filterList(all, { state: "all", text: "", now }, title);
    expect(shown.map((r) => r.title)).toEqual([
      "Live deal",
      "Draft",
      "Later",
      "Open",
      "Old",
      "Old draft",
    ]);
  });
  it("filters by state", () => {
    expect(filterList(all, { state: "ended", text: "", now }, title)).toEqual([ended, endedDraft]);
    expect(filterList(all, { state: "scheduled", text: "", now }, title)).toEqual([scheduled]);
  });
  it("matches text without regard to case, in any field", () => {
    expect(filterList(all, { state: "all", text: "live", now }, title)).toEqual([live]);
    expect(filterList(all, { state: "all", text: "x1", now }, () => [null, "AX1"])).toHaveLength(6);
    expect(filterList(all, { state: "draft", text: "old", now }, title)).toEqual([]);
  });
});

describe("listHref and cleanListText", () => {
  it("leaves defaults out of the address", () => {
    expect(listHref("/admin/deals", "all", "")).toBe("/admin/deals");
    expect(listHref("/admin/deals", "draft", "a b")).toBe("/admin/deals?show=draft&q=a+b");
  });
  it("trims and bounds the text", () => {
    expect(cleanListText("  a   b ")).toBe("a b");
    expect(cleanListText("x".repeat(200))).toHaveLength(80);
  });
});
