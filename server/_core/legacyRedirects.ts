import type { Express } from "express";

/**
 * cfjersey.com used to be a Shopify store. Product URLs (/products/<handle>) are unchanged, but
 * Shopify's other paths would now 404, so links in old product descriptions, search results and
 * bookmarks are sent to the closest page instead (301, so search engines update their index).
 */
export function resolveLegacyRedirect(path: string): string | null {
  const clean = path.replace(/\/+$/, "") || "/";

  // /collections/<any>/products/<handle> was Shopify's in-collection product URL.
  const collectionProduct = clean.match(/^\/collections\/[^/]+\/products\/([^/]+)$/);
  if (collectionProduct) return `/products/${collectionProduct[1]}`;
  if (/^\/collections(\/|$)/.test(clean)) return "/shop";
  if (/^\/(pages|search)(\/|$)/.test(clean)) return "/shop";
  if (/^\/(cart|checkouts?)(\/|$)/.test(clean)) return "/shop";
  if (/^\/(account|orders)\/.+/.test(clean) || clean === "/account") return "/orders";
  if (/^\/blogs(\/|$)/.test(clean)) return "/journal";
  return null;
}

export function registerLegacyRedirects(app: Express) {
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    const target = resolveLegacyRedirect(req.path);
    if (!target) return next();
    res.redirect(301, target);
  });
}
