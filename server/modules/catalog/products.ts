import { getCsvStoreProduct } from "./csvCatalog";

/**
 * Products the server sells. Prices are not stored here: checkout prices every product from the
 * dollar price list in shared/pricing.ts (shirts $50, patches $20) at today's rate.
 */
export type StoreProduct = { id: string; name: string; tags?: string | null };

export const storeProducts: StoreProduct[] = [
  { id: "junction-ls", name: "Junction Long Sleeve", tags: "Drop 01, Shirt, nameset:75000, patch_sku:PL-BADGE-26" },
  { id: "interval-jacket", name: "Interval Track Jacket", tags: "Drop 01, Jacket, no-nameset" },
  { id: "archive-polo", name: "Archive Knit Polo", tags: "Drop 01, Polo, nameset:75000, patch_sku:PL-BADGE-26" },
  { id: "halfway-cap", name: "Halfway Cap", tags: "Objects, Accessory, no-nameset" },
];

export const getStoreProduct = (id: string): StoreProduct | null =>
  storeProducts.find(product => product.id === id) ?? getCsvStoreProduct(id);
