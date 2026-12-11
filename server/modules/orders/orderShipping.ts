import { getOrderRequestById, updateOrderRequestStatus, type UpdateOrderRequestInput } from "../../db";
import { notifyCustomerOrderShipped, type ShippingEmailResult } from "../notifications/customerEmails";

/** Raised when a shipping update would leave an order shipped without a resi. */
export class OrderShippingError extends Error {}

type ShippingState = {
  fulfillmentStage?: string | null;
  courierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
};

const clean = (value: string | null | undefined) => value?.trim() || "";

/**
 * Whether the customer should get the "order shipped" email: the order is now shipped with a
 * resi, and it was not before, or the resi / courier changed (a corrected resi is sent again).
 */
export function shouldNotifyShipped(before: ShippingState, after: ShippingState): boolean {
  if (after.fulfillmentStage !== "dispatched" || !clean(after.trackingNumber)) return false;
  if (before.fulfillmentStage !== "dispatched") return true;
  return (
    clean(before.trackingNumber) !== clean(after.trackingNumber) ||
    clean(before.courierName) !== clean(after.courierName) ||
    clean(before.trackingUrl) !== clean(after.trackingUrl)
  );
}

/**
 * Saves the fulfilment stage, courier and resi of an order, and emails the customer their resi
 * plus both tracking links once it ships. Used by the admin and the owner email's "ship" action.
 * `shippingEmail` says whether that email went out (null when this save did not send one).
 */
export async function updateOrderShipping(id: number, input: UpdateOrderRequestInput) {
  const before = await getOrderRequestById(id);
  if (!before) return null;

  const resultingResi = input.trackingNumber !== undefined ? input.trackingNumber : before.trackingNumber;
  if (input.fulfillmentStage === "dispatched" && !clean(resultingResi)) {
    throw new OrderShippingError("Enter the courier's tracking number (resi) before marking the order as shipped.");
  }

  const updated = await updateOrderRequestStatus(id, input);
  if (!updated) return null;
  const shippingEmail: ShippingEmailResult | null = shouldNotifyShipped(before, updated)
    ? await notifyCustomerOrderShipped(updated)
    : null;
  return { ...updated, shippingEmail };
}

/** Sends the "order shipped" email again for an order that is already shipped with a resi. */
export async function resendShippingEmail(id: number): Promise<ShippingEmailResult | null> {
  const order = await getOrderRequestById(id);
  if (!order) return null;
  const shipped = ["dispatched", "delivered"].includes(order.fulfillmentStage ?? "") || order.status === "closed";
  if (!shipped || !clean(order.trackingNumber)) {
    throw new OrderShippingError("Only an order that is shipped with a resi can have its shipping email resent.");
  }
  return notifyCustomerOrderShipped(order);
}
