import { describe, expect, it } from "vitest";
import { resolveDateRange } from "./adminDateRange";

// Monday 23 November 2026, local time.
const monday = new Date(2026, 10, 23, 15, 0);
const sunday = new Date(2026, 10, 22, 15, 0);
const wednesday = new Date(2026, 10, 18, 9, 0);

describe("admin date ranges", () => {
  it("covers today and yesterday as single days", () => {
    expect(resolveDateRange({ preset: "today" }, monday)).toEqual({ startDate: "2026-11-23", endDate: "2026-11-23" });
    expect(resolveDateRange({ preset: "yesterday" }, monday)).toEqual({ startDate: "2026-11-22", endDate: "2026-11-22" });
  });

  it("starts the week on Monday", () => {
    expect(resolveDateRange({ preset: "week" }, monday)).toEqual({ startDate: "2026-11-23", endDate: "2026-11-23" });
    expect(resolveDateRange({ preset: "week" }, sunday)).toEqual({ startDate: "2026-11-16", endDate: "2026-11-22" });
    expect(resolveDateRange({ preset: "week" }, wednesday)).toEqual({ startDate: "2026-11-16", endDate: "2026-11-18" });
  });

  it("moves relative presets on when the day changes, but keeps custom ranges fixed", () => {
    const nextDay = new Date(2026, 10, 24, 0, 5);
    expect(resolveDateRange({ preset: "today" }, nextDay)).toEqual({ startDate: "2026-11-24", endDate: "2026-11-24" });
    expect(resolveDateRange({ preset: "month" }, new Date(2026, 11, 1))).toEqual({ startDate: "2026-12-01", endDate: "2026-12-01" });
    const custom = { preset: "custom" as const, startDate: "2026-11-17", endDate: "2026-11-21" };
    expect(resolveDateRange(custom, nextDay)).toEqual({ startDate: "2026-11-17", endDate: "2026-11-21" });
  });

  it("covers the last 30 days inclusive", () => {
    expect(resolveDateRange({ preset: "last30" }, monday)).toEqual({ startDate: "2026-10-25", endDate: "2026-11-23" });
  });
});
