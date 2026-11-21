import { notifyCustomerOrderPaid, notifyCustomerOrderReceived } from "./customerEmails";
import { notifyOwnerNewOrder, notifyOwnerOrderPaid, type NewOrderEmail } from "./ownerEmails";

/** An order was placed: the owner gets the details, the customer a confirmation. Never throws. */
export function notifyOrderPlaced(order: NewOrderEmail) {
  notifyOwnerNewOrder(order);
  void notifyCustomerOrderReceived(order).catch(error => console.warn("[Mail] Order confirmation failed:", error));
}

/** A payment was confirmed (once per order): the owner prepares it, the customer is told. Never throws. */
export function notifyOrderPaid(reference: string, paymentDetail: string) {
  notifyOwnerOrderPaid(reference, paymentDetail);
  void notifyCustomerOrderPaid(reference);
}
