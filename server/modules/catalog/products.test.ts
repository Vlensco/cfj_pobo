import { describe, expect, it } from "vitest";
import { getStoreProduct } from "./products";
describe("Terrace product catalogue", () => {
  it("returns a known product by its stable ID", () => expect(getStoreProduct("junction-ls")?.name).toBe("Junction Long Sleeve"));
  it("prices every shirt and accessory at the flat $50 (Rp800.000)", () => expect(getStoreProduct("halfway-cap")?.amount).toBe(800000));
});

