import { isAddOnProduct } from "./sizes";

/**
 * Shop price list. Prices are set in US dollars and stored as rupiah at a fixed shop rate, so a
 * shirt is always exactly $50 for visitors paying in dollars and Rp800.000 in Indonesia.
 */
export const SHOP_IDR_PER_USD = 16000;

export const PRICES_USD = {
  /** Every shirt (and any other garment or accessory). */
  shirt: 50,
  /** Every patch, sold on its own or added to a shirt. */
  patch: 20,
  /** A nameset added to a shirt (custom or ready-made). */
  nameset: 10,
} as const;

export type PricedKind = keyof typeof PRICES_USD;

export const usdToIdr = (usd: number) => Math.round(usd * SHOP_IDR_PER_USD);
export const idrToUsd = (idr: number) => Math.round((idr / SHOP_IDR_PER_USD) * 100) / 100;

export const PATCH_ADDON_IDR = usdToIdr(PRICES_USD.patch);
export const NAMESET_ADDON_IDR = usdToIdr(PRICES_USD.nameset);

type ProductLike = { name?: string | null; tags?: string | null };

/** Shirt, patch or nameset, recognised the same way the catalog files add-ons. */
export function productKind(product: ProductLike): PricedKind {
  if (!isAddOnProduct(product)) return "shirt";
  const tags = (product.tags || "").toLowerCase().split(",").map(tag => tag.trim());
  return tags.includes("nameset") || /\bname\s?set\b/i.test(product.name || "") ? "nameset" : "patch";
}

/** The price of one product in rupiah, without add-ons. */
export const productPriceIdr = (product: ProductLike) => usdToIdr(PRICES_USD[productKind(product)]);

type CustomizationLike = { nameset?: unknown; patch?: unknown } | null | undefined;

/** One product with its nameset and patch add-ons. */
export const unitPriceIdr = (product: ProductLike, customization?: CustomizationLike) =>
  productPriceIdr(product) + (customization?.nameset ? NAMESET_ADDON_IDR : 0) + (customization?.patch ? PATCH_ADDON_IDR : 0);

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
