/** The shop's WhatsApp number (0812 6100 3273), in international format without "+". */
export const SHOP_WHATSAPP = "6281261003273";

/** wa.me link that opens a chat with the shop, optionally with a message typed in. */
export function shopWhatsappLink(message?: string): string {
  return `https://wa.me/${SHOP_WHATSAPP}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
