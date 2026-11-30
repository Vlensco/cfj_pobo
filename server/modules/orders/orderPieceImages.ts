import { FONT_REFERENCE_TYPES, type ItemCustomization } from "../../../shared/customization";
import { parseRequestedPieces, type PieceImages } from "../../../shared/orderRequests";
import { findCatalogAddOn } from "../catalog/csvCatalog";
import { productImageSrc } from "../notifications/emailLayout";

function namesetImage(nameset: ItemCustomization["nameset"]): string | null {
  if (!nameset) return null;
  if (nameset.mode === "ready" && nameset.sku) return findCatalogAddOn(nameset.sku, "nameset")?.image ?? null;
  const reference = nameset.fontReference;
  return reference && FONT_REFERENCE_TYPES[reference.mimeType] === "image" ? `/api/uploads/${reference.id}` : null;
}

/** Photos for every piece of an order, in the same order as its stored `items`. */
export async function orderPieceImages(items: string): Promise<PieceImages[]> {
  const productPhotos = new Map<string, Promise<string | null>>();
  const photoOf = (productId: string) => {
    if (!productPhotos.has(productId)) productPhotos.set(productId, productImageSrc(productId));
    return productPhotos.get(productId)!;
  };

  return Promise.all(
    parseRequestedPieces(items).map(async piece => {
      const { patch, nameset } = piece.customization ?? {};
      return {
        product: piece.productId ? await photoOf(piece.productId) : null,
        patch: patch?.sku ? (findCatalogAddOn(patch.sku, "patch")?.image ?? null) : null,
        nameset: namesetImage(nameset),
      };
    })
  );
}

/** Adds `pieceImages` to each order row. */
export function withPieceImages<T extends { items: string }>(orders: T[]): Promise<Array<T & { pieceImages: PieceImages[] }>> {
  return Promise.all(orders.map(async order => ({ ...order, pieceImages: await orderPieceImages(order.items) })));
}
