import { isOrderRequest } from "../../../shared/orderPayments";
import { notifyCustomerOrderPaid, notifyCustomerOrderReceived } from "./customerEmails";
import { notifyOwnerNewOrder, notifyOwnerOrderPaid } from "./ownerEmails";
import type { OrderRequestLine } from "../orders/orderRequests";
import type { ShippingAddress } from "../../../shared/addresses";

export type PlacedOrder = {
  reference: string;
  customerName?: string | null;
  email?: string | null;
  phone?: string | null;
  subtotal: number;
  lines: OrderRequestLine[];
  notes?: string | null;
  shippingAddress?: ShippingAddress | null;
};

/**
 * An order was placed. The customer always gets a confirmation. The owner is emailed only for
 * order requests (no online payment, so someone has to contact the customer); online checkouts
 * reach the owner once they are actually paid, so unfinished payments never fill the inbox.
 * Never throws.
 */
export function notifyOrderPlaced(order: PlacedOrder) {
  if (isOrderRequest(order.reference)) notifyOwnerNewOrder(order);
  void notifyCustomerOrderReceived(order).catch(error => console.warn("[Mail] Order confirmation failed:", error));
}

/** A payment was confirmed (once per order): the owner prepares it, the customer is told. Never throws. */
export function notifyOrderPaid(reference: string, paymentDetail: string) {
  void notifyOwnerOrderPaid(reference, paymentDetail);
  void notifyCustomerOrderPaid(reference);
}
