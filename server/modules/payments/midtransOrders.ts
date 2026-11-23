import { and, eq } from "drizzle-orm";
import { orderRequests } from "../../../drizzle/schema";
import { getDb, getOrderRequestByReference } from "../../db";
import { notifyOrderPaid } from "../notifications/orderNotifications";
import { paidFields } from "../orders/orderPayments";
import { isMidtransPaid, type MidtransStatus } from "./midtrans";

export const MIDTRANS_REFERENCE_PREFIX = "TR-MT-";

export type MidtransApplyResult = "paid" | "already_paid" | "pending" | "unknown_order" | "amount_mismatch";

/**
 * Marks a Midtrans order as paid (status "contacted", like the other online payments) when the
 * status Midtrans reports is a completed payment for the full order amount. Idempotent.
 */
export async function applyMidtransStatus(status: MidtransStatus): Promise<MidtransApplyResult> {
  const reference = status.order_id?.toUpperCase() ?? "";
  if (!reference.startsWith(MIDTRANS_REFERENCE_PREFIX)) return "unknown_order";

  const order = await getOrderRequestByReference(reference);
  if (!order) return "unknown_order";
  if (order.paymentStatus === "paid") return "already_paid";
  // Cancelled by the admin: a payment that still arrives is checked by hand, not settled here.
  if (order.status !== "new") return "pending";
  if (!isMidtransPaid(status)) return "pending";

  // Never accept a payment for less than the order total.
  if (Math.round(Number(status.gross_amount)) < order.subtotal) {
    console.warn(`[Midtrans] ${reference} paid ${status.gross_amount}, expected ${order.subtotal}. Not marking it paid.`);
    return "amount_mismatch";
  }

  const db = await getDb();
  if (!db) return "pending";
  const updated = await db
    .update(orderRequests)
    .set(paidFields())
    .where(and(eq(orderRequests.id, order.id), eq(orderRequests.status, "new")))
    .returning({ id: orderRequests.id });
  // Another check (notification, page poll or background check) settled it first.
  if (updated.length === 0) return "already_paid";
  notifyOrderPaid(reference, `Midtrans: ${status.payment_type ?? "payment"} ${status.gross_amount ?? ""} IDR`);
  return "paid";
}
