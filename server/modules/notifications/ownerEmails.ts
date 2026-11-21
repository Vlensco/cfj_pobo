import { ENV } from "../../_core/env";
import { sendMail } from "../../_core/mailer";
import { describeOrderLine, type OrderRequestLine } from "../orders/orderRequests";

const METHOD_BY_PREFIX: Array<[prefix: string, label: string]> = [
  ["TR-MT-", "Midtrans"],
  ["TR-WS-", "Wise bank transfer"],
  ["TR-CRYPTO-", "Crypto (NOWPayments)"],
];

/** The payment method an order reference belongs to, e.g. "TR-MT-…" → "Midtrans". */
export function paymentMethodLabel(reference: string): string {
  return METHOD_BY_PREFIX.find(([prefix]) => reference.startsWith(prefix))?.[1] ?? "Order request";
}

const formatIdr = (amount: number) => `Rp${Math.round(amount).toLocaleString("id-ID")}`;
const adminLink = () => (ENV.appUrl ? `${ENV.appUrl}/admin/orders` : "/admin/orders");

function sendToOwner(subject: string, lines: Array<string | null | undefined>) {
  const recipients = ENV.ownerNotifyEmail.split(",").map(value => value.trim()).filter(Boolean);
  if (recipients.length === 0) return;
  const text = [...lines.filter(line => line !== null && line !== undefined), "", `Admin: ${adminLink()}`].join("\n");
  // Never awaited by checkout or webhooks: a slow or failing mailbox must not hold up a payment.
  void sendMail({ to: recipients.join(", "), subject, text });
}

export type NewOrderEmail = {
  reference: string;
  customerName?: string | null;
  email?: string | null;
  phone?: string | null;
  subtotal: number;
  lines: OrderRequestLine[];
  notes?: string | null;
};

/** Email to the owner as soon as an order is placed (paid or not yet). */
export function notifyOwnerNewOrder(order: NewOrderEmail) {
  const method = paymentMethodLabel(order.reference);
  sendToOwner(`🛒 New order ${order.reference} · ${formatIdr(order.subtotal)} · ${method}`, [
    `New order ${order.reference}`,
    `Payment: ${method} (awaiting payment)`,
    "",
    `Customer: ${order.customerName || "-"}`,
    `Email: ${order.email || "-"}`,
    order.phone ? `Phone: ${order.phone}` : null,
    "",
    "Items:",
    ...order.lines.map(line => `- ${line.quantity}× ${describeOrderLine(line)} · ${line.color}, ${line.size} · ${formatIdr(line.lineTotal)}`),
    "",
    `Total: ${formatIdr(order.subtotal)}`,
    order.notes ? `\nNotes:\n${order.notes}` : null,
  ]);
}

/** Email to the owner when a payment is confirmed and the order can be prepared. */
export function notifyOwnerOrderPaid(reference: string, detail: string) {
  sendToOwner(`✅ Paid: ${reference} · ${paymentMethodLabel(reference)}`, [
    `Order ${reference} is paid and ready to prepare.`,
    `Payment: ${paymentMethodLabel(reference)}`,
    detail,
  ]);
}

/** Email to the owner when an incoming Wise transfer needs a decision in the admin. */
export function notifyOwnerWiseReview(payment: {
  amount: string;
  currency: string;
  senderName: string | null;
  paymentReference: string | null;
  note: string | null;
  orderReference: string | null;
}) {
  sendToOwner(`⚠️ Wise payment to check: ${payment.amount} ${payment.currency}`, [
    `A Wise transfer of ${payment.amount} ${payment.currency} could not be matched automatically.`,
    `Sender: ${payment.senderName || "-"}`,
    `Reference typed by sender: ${payment.paymentReference || "(none)"}`,
    payment.orderReference ? `Likely order: ${payment.orderReference}` : null,
    payment.note ? `Why: ${payment.note}` : null,
    "",
    "Open Admin → Wise payments to confirm or set it aside.",
  ]);
}
