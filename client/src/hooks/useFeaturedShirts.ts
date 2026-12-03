import { dbProductToStoreProduct, withShopPrices, type Product } from "@/data/catalog";
import { isAddOn } from "@/lib/catalogFilters";
import { useShopRate } from "@/lib/currency";
import { trpc } from "@/lib/trpc";
import { useMemo } from "react";

/**
 * The newest shirts in the real catalog, one per design (a "(Ronaldo #7)" variant counts as the same
 * shirt), priced at today's shop rate. Patches and namesets are never featured.
 */
export function useFeaturedShirts(count: number): { shirts: Product[]; isLoading: boolean } {
  // The newest products are often patches and namesets, so fetch enough to find the shirts.
  const catalogQuery = trpc.adminProducts.list.useQuery({ pageSize: 60 });
  const shopRate = useShopRate();

  const shirts = useMemo(() => {
    const items = (catalogQuery.data?.products ?? []).map(dbProductToStoreProduct);
    const seen = new Set<string>();
    const picked: Product[] = [];
    for (const item of items) {
      const coreName = item.name.replace(/\(.*?\)/g, "").trim().toLowerCase();
      if (seen.has(coreName) || isAddOn(item)) continue;
      seen.add(coreName);
      picked.push(item);
      if (picked.length >= count) break;
    }
    return withShopPrices(picked, shopRate);
  }, [catalogQuery.data?.products, shopRate, count]);

  return { shirts, isLoading: catalogQuery.isLoading };
}
