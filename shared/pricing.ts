import { isAddOnProduct } from "./sizes";

/**
 * Shop price list. Prices are set in US dollars; rupiah prices follow the market. The server reads
 * the USD→IDR rate every 30 minutes (Wise first, public rate feeds as fallback) and hands the same
 * rate to the storefront, so the price shown is the price charged. Dollar visitors always pay
 * exactly $50; Indonesian visitors pay $50 at today's rate (e.g. Rp917.500 at 18.350).
 */

/** Used only until the first live rate has loaded (or when every rate source is down). */
export const FALLBACK_IDR_PER_USD = 18000;

/** Rates are rounded to Rp50 so prices are tidy (18.350 → $50 = Rp917.500) and convert back to whole dollars. */
export const roundShopRate = (idrPerUsd: number) => Math.max(50, Math.round(idrPerUsd / 50) * 50);

export const PRICES_USD = {
  /** Every shirt (and any other garment or accessory). */
  shirt: 50,
  /** Every patch, sold on its own or added to a shirt. */
  patch: 20,
  /** A nameset added to a shirt (custom or ready-made). */
  nameset: 10,
} as const;

export type PricedKind = keyof typeof PRICES_USD;

export const usdToIdr = (usd: number, idrPerUsd: number) => Math.round(usd * idrPerUsd);
export const idrToUsd = (idr: number, idrPerUsd: number) => Math.round((idr / idrPerUsd) * 100) / 100;

export const patchAddonIdr = (idrPerUsd: number) => usdToIdr(PRICES_USD.patch, idrPerUsd);
export const namesetAddonIdr = (idrPerUsd: number) => usdToIdr(PRICES_USD.nameset, idrPerUsd);

type ProductLike = { name?: string | null; tags?: string | null };

/** Shirt, patch or nameset, recognised the same way the catalog files add-ons. */
export function productKind(product: ProductLike): PricedKind {
  if (!isAddOnProduct(product)) return "shirt";
  const tags = (product.tags || "").toLowerCase().split(",").map(tag => tag.trim());
  return tags.includes("nameset") || /\bname\s?set\b/i.test(product.name || "") ? "nameset" : "patch";
}

/** The price of one product in rupiah, without add-ons. */
export const productPriceIdr = (product: ProductLike, idrPerUsd: number) => usdToIdr(PRICES_USD[productKind(product)], idrPerUsd);

type CustomizationLike = { nameset?: unknown; patch?: unknown } | null | undefined;

/** One product with its nameset and patch add-ons. */
export const unitPriceIdr = (product: ProductLike, customization: CustomizationLike, idrPerUsd: number) =>
  productPriceIdr(product, idrPerUsd) +
  (customization?.nameset ? namesetAddonIdr(idrPerUsd) : 0) +
  (customization?.patch ? patchAddonIdr(idrPerUsd) : 0);

// -------------------------------------------------------------
// Volume discount ("more orders? more discount", no code needed)
// -------------------------------------------------------------

/** Highest tier first. A shirt and a patch are two pieces, also when the patch is added to the shirt. */
export const VOLUME_DISCOUNT_TIERS = [
  { minPieces: 150, percent: 65 },
  { minPieces: 125, percent: 60 },
  { minPieces: 50, percent: 50 },
  { minPieces: 20, percent: 40 },
  { minPieces: 8, percent: 30 },
  { minPieces: 2, percent: 20 },
] as const;

type LineLike = { quantity: number; customization?: CustomizationLike };

/** Pieces in a bag: every product counts, and a patch added to a shirt counts as one more. */
export const countPieces = (lines: LineLike[]) =>
  lines.reduce((total, line) => total + line.quantity * (line.customization?.patch ? 2 : 1), 0);

export function volumeDiscountPercent(pieces: number): number {
  return VOLUME_DISCOUNT_TIERS.find(tier => pieces >= tier.minPieces)?.percent ?? 0;
}

/** The next tier and how many more pieces reach it, or null at the top tier. */
export function nextDiscountTier(pieces: number): { piecesNeeded: number; percent: number } | null {
  const next = [...VOLUME_DISCOUNT_TIERS].reverse().find(tier => pieces < tier.minPieces);
  return next ? { piecesNeeded: next.minPieces - pieces, percent: next.percent } : null;
}

export type OrderTotals = { itemsTotal: number; pieces: number; discountPercent: number; discount: number; total: number };

/** Items total, volume discount and the amount to pay, in rupiah. */
export function orderTotals(lines: Array<LineLike & { lineTotal: number }>): OrderTotals {
  const itemsTotal = lines.reduce((total, line) => total + line.lineTotal, 0);
  const pieces = countPieces(lines);
  const discountPercent = volumeDiscountPercent(pieces);
  const discount = Math.round((itemsTotal * discountPercent) / 100);
  return { itemsTotal, pieces, discountPercent, discount, total: itemsTotal - discount };
}
