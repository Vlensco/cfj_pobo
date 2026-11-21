import { describe, expect, it } from "vitest";
import { resolveLegacyRedirect } from "./legacyRedirects";

describe("old Shopify URLs", () => {
  it("sends Shopify paths to the closest page", () => {
    expect(resolveLegacyRedirect("/collections/all")).toBe("/shop");
    expect(resolveLegacyRedirect("/collections/serie-a/products/milan-1996")).toBe("/products/milan-1996");
    expect(resolveLegacyRedirect("/pages/sizing")).toBe("/shop");
    expect(resolveLegacyRedirect("/cart")).toBe("/shop");
    expect(resolveLegacyRedirect("/account/orders/123")).toBe("/orders");
    expect(resolveLegacyRedirect("/blogs/news/kit-story")).toBe("/journal");
  });

  it("leaves the new site's own pages alone", () => {
    for (const path of ["/", "/shop", "/products/milan-1996", "/orders", "/journal", "/admin/orders", "/order-success"]) {
      expect(resolveLegacyRedirect(path)).toBeNull();
    }
  });
});
