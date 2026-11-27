import { productPriceIdr } from "../../../shared/pricing";
import { getCsvStoreProduct } from "./csvCatalog";

/**
 * Server-side price list. Order totals are always computed from these values, never from the client.
 * Prices follow the flat shop price list in shared/pricing.ts (shirts $50, patches $20).
 */
export type StoreProduct = { id: string; name: string; amount: number; tags?: string | null };

const legacyProducts: Array<Omit<StoreProduct, "amount">> = [
  { id: "junction-ls", name: "Junction Long Sleeve", tags: "Drop 01, Shirt, nameset:75000, patch_sku:PL-BADGE-26" },
  { id: "interval-jacket", name: "Interval Track Jacket", tags: "Drop 01, Jacket, no-nameset" },
  { id: "archive-polo", name: "Archive Knit Polo", tags: "Drop 01, Polo, nameset:75000, patch_sku:PL-BADGE-26" },
  { id: "halfway-cap", name: "Halfway Cap", tags: "Objects, Accessory, no-nameset" },
];

export const storeProducts: StoreProduct[] = legacyProducts.map(product => ({ ...product, amount: productPriceIdr(product) }));

export const getStoreProduct = (id: string): StoreProduct | null =>
  storeProducts.find(product => product.id === id) ?? getCsvStoreProduct(id);
