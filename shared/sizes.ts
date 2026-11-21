/** Every shirt in the catalog is offered in these sizes. */
export const SHIRT_SIZES = ["S", "M", "L", "XL", "2XL", "3XL", "4XL"] as const;

/** Stored as the size of patches, sponsors and namesets, which have no size. */
export const NO_SIZE = "One size";

type ProductLike = { name?: string | null; tags?: string | null };

/**
 * Patches, sponsors and ready-made namesets are add-ons without a size. They are recognised by
 * the "Patch" / "nameset" tags, because many shirts were filed under the "Patches & Print" type
 * by mistake; products without tags fall back to their name.
 */
export function isAddOnProduct(product: ProductLike): boolean {
  const tags = (product.tags || "")
    .split(",")
    .map(tag => tag.trim().toLowerCase())
    .filter(Boolean);
  if (tags.length > 0) return tags.includes("patch") || tags.includes("nameset");
  const name = (product.name || "").toLowerCase();
  return !/shirt|jersey|jacket|polo/.test(name) && /patch|nameset|sponsor/.test(name);
}

/** Add-ons and accessories (caps, scarves, objects) are sold without a size. */
export function hasNoSize(product: ProductLike): boolean {
  if (isAddOnProduct(product)) return true;
  const tags = (product.tags || "").split(",").map(tag => tag.trim().toLowerCase());
  return tags.includes("accessory") || tags.includes("accessories");
}

export function sizesForProduct(product: ProductLike): string[] {
  return hasNoSize(product) ? [NO_SIZE] : [...SHIRT_SIZES];
}

/** Old Shopify spellings ("MEDIUM", "xl", "2XLARGE") still sitting in saved bags. */
const LEGACY_SIZES: Record<string, string> = {
  SMALL: "S",
  MEDIUM: "M",
  LARGE: "L",
  XLARGE: "XL",
  XXL: "2XL",
  XXXL: "3XL",
  XXXXL: "4XL",
};

/**
 * The size to store for a product, or null when the product is not sold in that size.
 * Products without a size always get NO_SIZE, whatever a saved bag says.
 */
export function normalizeSize(product: ProductLike, size: string): string | null {
  if (hasNoSize(product)) return NO_SIZE;
  const upper = size.trim().toUpperCase().replace(/\s+/g, "");
  const candidate = LEGACY_SIZES[upper] ?? upper.replace(/^(\d)XLARGE$/, "$1XL");
  return (SHIRT_SIZES as readonly string[]).includes(candidate) ? candidate : null;
}
