import type { OrderRequestStatus, PieceImages } from "@shared/orderRequests";
import { paymentDueAt, readWiseOrderAmount, type PaymentStatus } from "@shared/orderPayments";

export { parseRequestedPieces, type OrderRequestStatus, type PieceImages, type RequestedPiece } from "@shared/orderRequests";

/** An order request row as shown in the admin dashboard. */
export type AdminOrder = {
  id: number;
  reference: string;
  customerName: string;
  email: string;
  phone: string;
  notes: string | null;
  /** JSON `ShippingAddress` chosen at checkout; null on orders placed before addresses were asked. */
  shippingAddress?: string | null;
  /** JSON-serialised `RequestedPiece[]`. */
  items: string;
  /** Photos per piece (shirt, patch, nameset), in the same order as `items`; only the list query sends them. */
  pieceImages?: PieceImages[];
  subtotal: number;
  currency: string;
  status: OrderRequestStatus;
  paymentStatus?: PaymentStatus;
  paidAt?: Date | string | null;
  fulfillmentStage?: string | null;
  courierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  createdAt: Date | string;
};

/** Older rows (before payment status existed) fall back to their order status. */
export const paymentStatusOf = (order: Pick<AdminOrder, "paymentStatus" | "status">): PaymentStatus =>
  order.paymentStatus ?? (order.status === "new" ? "pending" : "paid");

/** Fulfilment stages an admin can set. */
export const FULFILLMENT_STAGES: Array<{ value: string; label: string }> = [
  { value: "placed", label: "Not packed yet" },
  { value: "in_packaging", label: "Packing" },
  { value: "dispatched", label: "Shipped (resi active)" },
  { value: "delivered", label: "Delivered" },
];

export const STAGE_SHORT_LABELS: Record<string, string> = {
  placed: "To pack",
  in_packaging: "Packing",
  dispatched: "Shipped",
  delivered: "Delivered",
};

/** The stage to show for an order: the saved one when it is known, otherwise derived from its status. */
export function resolveFulfillmentStage(order: Pick<AdminOrder, "fulfillmentStage" | "status">): string {
  if (FULFILLMENT_STAGES.some(stage => stage.value === order.fulfillmentStage)) return order.fulfillmentStage as string;
  if (order.status === "closed") return "dispatched";
  return "placed";
}

/** "in 5h", "in 2d" or null once the payment window has passed. */
export function timeLeftToPay(order: Pick<AdminOrder, "reference" | "createdAt">, now = new Date()): string | null {
  const ms = paymentDueAt(order).getTime() - now.getTime();
  if (ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 48) return `${Math.floor(hours / 24)}d left`;
  if (hours >= 1) return `${hours}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

/** Placeholders stored when an online checkout did not ask for an email or phone. */
const PLACEHOLDER_PHONE = "+628123456789";
const PLACEHOLDER_EMAIL = /@(terrace\.study|terrace\.example|example\.(com|org|net))$/i;

export const realEmail = (email: string) => (email && !PLACEHOLDER_EMAIL.test(email) ? email : null);

/** wa.me link with a short greeting, or null when there is no usable phone number. */
export function whatsappLink(order: Pick<AdminOrder, "phone" | "customerName" | "reference">): string | null {
  if (!order.phone || order.phone === PLACEHOLDER_PHONE) return null;
  let digits = order.phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (digits.length < 8) return null;
  const text = `Halo ${order.customerName}, ini dari CFJ soal pesanan ${order.reference}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** What a Wise customer transfers in their own currency, e.g. "£38.12", or null for other orders. */
export function customerPaysLabel(order: Pick<AdminOrder, "notes">): string | null {
  const wise = readWiseOrderAmount(order.notes);
  if (!wise) return null;
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: wise.currency }).format(wise.amount);
  } catch {
    return `${wise.amount.toFixed(2)} ${wise.currency}`;
  }
}
