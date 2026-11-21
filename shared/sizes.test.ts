import { describe, expect, it } from "vitest";
import { hasNoSize, NO_SIZE, normalizeSize, SHIRT_SIZES, sizesForProduct } from "./sizes";

const shirt = { name: "AC Milan 1996 Home", tags: "Serie A, Shirt" };
const patch = { name: "Serie A Scudetto Patch", tags: "Patch, patch_sku:SA-SCUD" };
const nameset = { name: "Zidane Juventus Nameset", tags: "nameset" };
const misfiledShirt = { name: "1996 Coventry City Home", tags: "Patches & Print, Shirt" };
const cap = { name: "Halfway Cap", tags: "Objects, Accessory, no-nameset" };

describe("catalog sizes", () => {
  it("offers every shirt S to 4XL and patches, namesets and accessories no size", () => {
    expect(SHIRT_SIZES).toEqual(["S", "M", "L", "XL", "2XL", "3XL", "4XL"]);
    expect(sizesForProduct(shirt)).toEqual([...SHIRT_SIZES]);
    expect(sizesForProduct(misfiledShirt)).toEqual([...SHIRT_SIZES]);
    for (const product of [patch, nameset, cap]) {
      expect(hasNoSize(product)).toBe(true);
      expect(sizesForProduct(product)).toEqual([NO_SIZE]);
    }
  });

  it("accepts old Shopify spellings from saved bags and rejects sizes that are not sold", () => {
    expect(normalizeSize(shirt, "MEDIUM")).toBe("M");
    expect(normalizeSize(shirt, "xl")).toBe("XL");
    expect(normalizeSize(shirt, "2XLARGE")).toBe("2XL");
    expect(normalizeSize(shirt, "4xl")).toBe("4XL");
    expect(normalizeSize(shirt, "5XL")).toBeNull();
    expect(normalizeSize(shirt, "XS")).toBeNull();
    expect(normalizeSize(patch, "L")).toBe(NO_SIZE);
  });
});
