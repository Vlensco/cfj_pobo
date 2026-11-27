import { describe, expect, it } from "vitest";
import {
  countPieces,
  nextDiscountTier,
  orderTotals,
  productKind,
  productPriceIdr,
  roundShopRate,
  unitPriceIdr,
  volumeDiscountPercent,
} from "./pricing";

describe("flat shop prices", () => {
  it("prices shirts at $50, patches at $20 and namesets at $10, at the given rate", () => {
    expect(productPriceIdr({ name: "1991/92 Manchester City Third", tags: "Shirt, 90's" }, 16000)).toBe(800000);
    expect(productPriceIdr({ name: "1991/92 Manchester City Third", tags: "Shirt, 90's" }, 18350)).toBe(917500);
    expect(productPriceIdr({ name: "Serie A Patch", tags: "Patch, Serie A" }, 16000)).toBe(320000);
    expect(productKind({ name: "Zidane Juventus Nameset", tags: "Patch, nameset" })).toBe("nameset");
  });

  it("adds $10 for a nameset and $20 for a patch on a shirt", () => {
    const shirt = { name: "AC Milan 1996 Home", tags: "Shirt" };
    expect(unitPriceIdr(shirt, { nameset: {}, patch: {} }, 16000)).toBe(800000 + 160000 + 320000);
  });

  it("rounds the market rate to Rp50", () => {
    expect(roundShopRate(18350.06)).toBe(18350);
    expect(roundShopRate(18376)).toBe(18400);
  });
});

describe("volume discount", () => {
  it("follows the tiers: 2-7 → 20%, 8-19 → 30%, 20-49 → 40%, 50-124 → 50%, 125-149 → 60%, 150+ → 65%", () => {
    expect([1, 2, 7, 8, 19, 20, 49, 50, 124, 125, 149, 150, 400].map(volumeDiscountPercent)).toEqual([
      0, 20, 20, 30, 30, 40, 40, 50, 50, 60, 60, 65, 65,
    ]);
  });

  it("counts a shirt and a patch as two pieces, also when the patch is on the shirt", () => {
    expect(countPieces([{ quantity: 1 }, { quantity: 1 }])).toBe(2);
    expect(countPieces([{ quantity: 1, customization: { patch: {} } }])).toBe(2);
    expect(countPieces([{ quantity: 3, customization: { nameset: {} } }])).toBe(3);
  });

  it("takes the discount off the whole order", () => {
    const totals = orderTotals([
      { quantity: 1, lineTotal: 800000 },
      { quantity: 1, lineTotal: 320000 },
    ]);
    expect(totals).toEqual({ itemsTotal: 1120000, pieces: 2, discountPercent: 20, discount: 224000, total: 896000 });
  });

  it("tells how many more pieces reach the next tier", () => {
    expect(nextDiscountTier(1)).toEqual({ piecesNeeded: 1, percent: 20 });
    expect(nextDiscountTier(5)).toEqual({ piecesNeeded: 3, percent: 30 });
    expect(nextDiscountTier(150)).toBeNull();
  });
});
