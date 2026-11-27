import { describe, expect, it } from "vitest";
import { productPriceIdr } from "../../../shared/pricing";
import { getStoreProduct } from "./products";
describe("Terrace product catalogue", () => {
  it("returns a known product by its stable ID", () => expect(getStoreProduct("junction-ls")?.name).toBe("Junction Long Sleeve"));
  it("prices every shirt and accessory at $50 at the given rate", () =>
    expect(productPriceIdr(getStoreProduct("halfway-cap")!, 18350)).toBe(917500));
});

