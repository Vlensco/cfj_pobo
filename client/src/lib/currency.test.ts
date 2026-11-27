import { DEFAULT_REGION, findRegion } from "@shared/regions";
import { describe, expect, it } from "vitest";
import { formatInRegion } from "./currency";

describe("display currency", () => {
  it("shows rupiah unchanged for the store's home region", () => {
    expect(formatInRegion(1888000, DEFAULT_REGION)).toMatch(/Rp\s?1\.888\.000/);
  });

  it("shows the exact dollar price for an amount priced at the shop rate", () => {
    const us = findRegion("US")!;
    expect(formatInRegion(800000, us, {}, 16000)).toBe("$50.00");
    expect(formatInRegion(800000, us, { USD: 1 / 17000 }, 16000)).toBe("$50.00");
  });

  it("converts other currencies from the dollar price with live rates", () => {
    const uk = findRegion("GB")!;
    expect(formatInRegion(800000, uk, { USD: 1 / 17000, GBP: 0.8 / 17000 }, 16000)).toBe("£40.00");
  });

  it("falls back to the built-in rate until live rates load", () => {
    const hongKong = findRegion("hk")!;
    // $104 at 16200 IDR/USD and 2080 IDR/HKD.
    expect(formatInRegion(1664000, hongKong, {}, 16000)).toBe("HK$810.00");
  });

  it("keeps whole numbers for currencies without minor units", () => {
    const japan = findRegion("JP")!;
    expect(formatInRegion(1600000, japan, { USD: 1 / 16000, JPY: 150 / 16000 }, 16000)).toBe("¥15,000");
  });
});

describe("display currency for visitors abroad", () => {
  it("shows US dollars, not rupiah, for countries without their own region", async () => {
    const { regionForCountry } = await import("@shared/regions");
    expect(regionForCountry("ID")?.currency).toBe("IDR");
    expect(regionForCountry("GB")?.currency).toBe("GBP");
    expect(regionForCountry("IE")?.currency).toBe("EUR");
    expect(regionForCountry("BR")?.currency).toBe("USD");
    expect(regionForCountry(null)).toBeUndefined();
  });

  it("formats an estimate in a Wise transfer currency", async () => {
    const { formatInCurrency } = await import("./currency");
    expect(formatInCurrency(800_000, "GBP", { USD: 1 / 16000, GBP: 0.8 / 16000 }, 16000)).toBe("£40.00");
  });
});
