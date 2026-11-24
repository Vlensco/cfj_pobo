/**
 * Payment status of an order, kept apart from its fulfilment stage:
 *   pending   → placed, waiting for the money
 *   paid      → the payment provider (or the admin) confirmed the full amount
 *   expired   → not paid within the payment window (a late payment still marks it paid)
 *   cancelled → cancelled by the admin; never settled automatically again
 */
export const paymentStatuses = ["pending", "paid", "expired", "cancelled"] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Pending",
  paid: "Paid",
  expired: "Expired",
  cancelled: "Cancelled",
};

const HOUR_MS = 60 * 60 * 1000;

/**
 * How long each payment method waits before an unpaid order expires, by reference prefix.
 * Midtrans Snap and NOWPayments invoices stop accepting payment after about a day; bank
 * transfers (Wise) can take a few working days. Order requests are arranged by hand.
 */
export const PAYMENT_WINDOWS: Array<{ prefix: string; label: string; hours: number }> = [
  { prefix: "TR-MT-", label: "Midtrans", hours: 24 },
  { prefix: "TR-CRYPTO-", label: "Crypto", hours: 24 },
  { prefix: "TR-WS-", label: "Wise transfer", hours: 72 },
];
/** Order requests and older payment methods (Paddle, Stripe). */
export const DEFAULT_PAYMENT_WINDOW_HOURS = 7 * 24;

export function paymentWindowHours(reference: string): number {
  return PAYMENT_WINDOWS.find(window => reference.startsWith(window.prefix))?.hours ?? DEFAULT_PAYMENT_WINDOW_HOURS;
}

/** When an unpaid order expires. */
export function paymentDueAt(order: { reference: string; createdAt: Date | string }): Date {
  return new Date(new Date(order.createdAt).getTime() + paymentWindowHours(order.reference) * HOUR_MS);
}

/** The payment method an order reference belongs to, e.g. "TR-MT-…" → "Midtrans". */
export function paymentMethodLabel(reference: string): string {
  if (reference.startsWith("TR-MT-")) return "Midtrans";
  if (reference.startsWith("TR-WS-")) return "Wise bank transfer";
  if (reference.startsWith("TR-CRYPTO-")) return "Crypto (NOWPayments)";
  if (reference.startsWith("TR-PD-")) return "Paddle";
  return "Order request";
}

/** Orders placed without an online payment: the owner arranges payment with the customer. */
export const isOrderRequest = (reference: string) => !/^TR-(MT|WS|CRYPTO|PD)-/.test(reference);

/** Fulfilment stages that mean the parcel has left the shop. */
export const SHIPPED_STAGES = ["dispatched", "delivered"] as const;

/** Admin list tabs: payment status, plus "to ship" / "shipped" for paid orders. */
export const orderViews = ["all", "pending", "paid", "to_ship", "shipped", "expired", "cancelled"] as const;
export type OrderView = (typeof orderViews)[number];

export const ORDER_VIEW_LABELS: Record<OrderView, string> = {
  all: "All orders",
  pending: "Pending payment",
  paid: "Paid",
  to_ship: "To ship",
  shipped: "Shipped",
  expired: "Expired",
  cancelled: "Cancelled",
};

/** Written into Wise order notes at checkout: "Wise transfer amount: 35.37 USD". */
export const WISE_AMOUNT_NOTE = /^Wise transfer amount: ([\d.]+) ([A-Z]{3})$/m;

/** The amount and currency a Wise customer was asked to transfer, read from the order notes. */
export function readWiseOrderAmount(notes: string | null | undefined): { amount: number; currency: string } | null {
  const match = notes?.match(WISE_AMOUNT_NOTE);
  return match ? { amount: Number(match[1]), currency: match[2] } : null;
}
