import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  wiseRate: vi.fn(async () => 18350.06),
  feedRate: vi.fn(async () => 18000),
  wiseConfigured: true,
}));
vi.mock("./wise", () => ({ getWiseMidRate: mocks.wiseRate, isWiseConfigured: () => mocks.wiseConfigured }));
vi.mock("./exchangeRate", () => ({ getUsdToIdrRate: mocks.feedRate }));

const load = async () => {
  vi.resetModules();
  return import("./shopRate");
};

afterEach(() => {
  mocks.wiseRate.mockReset().mockResolvedValue(18350.06);
  mocks.feedRate.mockReset().mockResolvedValue(18000);
  mocks.wiseConfigured = true;
  vi.unstubAllEnvs();
});

describe("shop USD→IDR rate", () => {
  it("follows Wise's live rate, rounded to Rp50", async () => {
    const { refreshShopRate, getShopIdrPerUsd, getShopRateInfo } = await load();
    await refreshShopRate();
    expect(getShopIdrPerUsd()).toBe(18350);
    expect(getShopRateInfo().source).toBe("Wise");
  });

  it("falls back to the public feed when Wise fails", async () => {
    mocks.wiseRate.mockRejectedValue(new Error("down"));
    const { refreshShopRate, getShopRateInfo } = await load();
    expect(await refreshShopRate()).toBe(18000);
    expect(getShopRateInfo().source).toBe("public rate feed");
  });

  it("only accepts a big jump once a second reading confirms it", async () => {
    const { refreshShopRate, getShopIdrPerUsd } = await load();
    await refreshShopRate();
    mocks.wiseRate.mockResolvedValue(24000);
    await expect(refreshShopRate()).rejects.toThrow(/until it is confirmed/);
    expect(getShopIdrPerUsd()).toBe(18350);
    await refreshShopRate();
    expect(getShopIdrPerUsd()).toBe(24000);
  });

  it("keeps a pinned rate from SHOP_IDR_PER_USD", async () => {
    vi.stubEnv("SHOP_IDR_PER_USD", "17000");
    const { refreshShopRate, getShopIdrPerUsd } = await load();
    await refreshShopRate();
    expect(getShopIdrPerUsd()).toBe(17000);
    expect(mocks.wiseRate).not.toHaveBeenCalled();
  });
});
