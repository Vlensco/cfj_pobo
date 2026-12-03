import { ENV } from "../../_core/env";
import { sendMail } from "../../_core/mailer";
import { getOrderRequestByReference } from "../../db";
import { paymentMethodLabel } from "../../../shared/orderPayments";
import { parseRequestedPieces } from "../../../shared/orderRequests";
import { type OrderRequestLine } from "../orders/orderRequests";
import {
  buttons,
  callout,
  detailsTable,
  escapeHtml,
  formatIdr,
  itemTextLine,
  largeItemsList,
  paragraph,
  renderEmail,
  sectionTitle,
  statusPill,
  whatsappLink,
  withProductImages,
  type EmailButton,
} from "./emailLayout";
import { orderActionButtons, wiseActionButtons } from "./emailActionLinks";
import { orderTotals } from "../../../shared/pricing";
import { addressMapLink, formatAddressLines, parseShippingAddress, type ShippingAddress } from "../../../shared/addresses";

export { paymentMethodLabel };

/** Phone stored when an online checkout did not ask for one. */
const PLACEHOLDER_PHONE = "+628123456789";
const PLACEHOLDER_EMAIL = /@(terrace\.study|terrace\.example|example\.(com|org|net))$/i;

/** Opens the admin with this order selected. */
export const adminOrderLink = (reference: string) => `${ENV.appUrl}/admin/orders?ref=${encodeURIComponent(reference)}`;

function recipients(): string {
  return ENV.ownerNotifyEmail
    .split(",")
    .map(value => value.trim())
    .filter(Boolean)
    .join(", ");
}

function sendToOwner(subject: string, text: string[], html: string) {
  const to = recipients();
  if (!to) return;
  // Never awaited by checkout or webhooks: a slow or failing mailbox must not hold up a payment.
  void sendMail({ to, subject, text: text.join("\n"), html });
}

type OwnerOrder = {
  reference: string;
  /** Payment and fulfilment state, to offer the right one-tap actions. Defaults to an unpaid new order. */
  paymentStatus?: string;
  fulfillmentStage?: string | null;
  customerName?: string | null;
  email?: string | null;
  phone?: string | null;
  subtotal: number;
  lines: OrderRequestLine[];
  notes?: string | null;
  /** The delivery address: stored JSON from the database, or the address itself at checkout. */
  shippingAddress?: string | ShippingAddress | null;
};

const shippingAddressOf = (order: OwnerOrder): ShippingAddress | null =>
  typeof order.shippingAddress === "string" ? parseShippingAddress(order.shippingAddress) : order.shippingAddress ?? null;

/** Recipient, phone and address lines, ready for a courier label. */
function addressLines(address: ShippingAddress): string[] {
  return [`${address.recipientName} · ${address.phone}`, ...formatAddressLines(address)];
}

function shippingSection(order: OwnerOrder): string {
  const address = shippingAddressOf(order);
  if (!address) {
    return sectionTitle("Ship to") + callout("No delivery address on this order. Ask the customer before shipping.", "warning");
  }
  const map = addressMapLink(address);
  return (
    sectionTitle("Ship to") +
    `<div style="font-size:13px;line-height:20px;color:#111;white-space:pre-wrap;background:#f4f2ee;border-radius:8px;padding:12px 14px;">${escapeHtml(addressLines(address).join("\n"))}</div>` +
    (map ? `<p style="margin:8px 0 0;font-size:12px;"><a href="${escapeHtml(map)}" style="color:#111;">Open pinned location in Google Maps</a></p>` : "")
  );
}

function shippingText(order: OwnerOrder): string[] {
  const address = shippingAddressOf(order);
  if (!address) return ["Ship to: no address on this order"];
  const map = addressMapLink(address);
  return ["Ship to:", ...addressLines(address).map(line => `  ${line}`), ...(map ? [`  Map: ${map}`] : [])];
}

const realEmail = (email?: string | null) => (email && !PLACEHOLDER_EMAIL.test(email) ? email : null);
const realPhone = (phone?: string | null) => (phone && phone !== PLACEHOLDER_PHONE ? phone : null);

/** One-tap WhatsApp / email to the customer. */
function contactButtons(order: OwnerOrder): EmailButton[] {
  const greeting = `Halo ${order.customerName || ""}, ini dari CFJ soal pesanan ${order.reference}.`;
  const whatsapp = whatsappLink(realPhone(order.phone), greeting);
  const email = realEmail(order.email);
  return [
    ...(whatsapp ? [{ label: "WhatsApp customer", href: whatsapp, secondary: true }] : []),
    ...(email
      ? [{ label: "Email customer", href: `mailto:${email}?subject=${encodeURIComponent(`Your CFJ order ${order.reference}`)}`, secondary: true }]
      : []),
  ];
}

function customerSection(order: OwnerOrder): string {
  const email = realEmail(order.email);
  const phone = realPhone(order.phone);
  return (
    sectionTitle("Customer") +
    detailsTable([
      ["Name", order.customerName || "-"],
      ["Email", email, email ? `mailto:${email}` : undefined],
      ["Phone", phone, whatsappLink(phone) ?? undefined],
    ]) +
    (order.notes
      ? sectionTitle("Notes") +
        `<div style="font-size:13px;line-height:20px;color:#111;white-space:pre-wrap;background:#f4f2ee;border-radius:8px;padding:12px 14px;">${escapeHtml(order.notes)}</div>`
      : "")
  );
}

function customerText(order: OwnerOrder): string[] {
  return [
    `Customer: ${order.customerName || "-"}`,
    `Email: ${realEmail(order.email) || "-"}`,
    realPhone(order.phone) ? `Phone: ${realPhone(order.phone)}` : "",
    order.notes ? `\nNotes:\n${order.notes}` : "",
  ].filter(Boolean);
}

async function sendOrderEmail(order: OwnerOrder, kind: "paid" | "request", paymentDetail?: string) {
  const method = paymentMethodLabel(order.reference);
  const items = await withProductImages(order.lines);
  const isPaid = kind === "paid";
  // Order actions work from the email itself: each button opens a small confirm page, not the admin.
  const actions = orderActionButtons({
    reference: order.reference,
    paymentStatus: order.paymentStatus ?? (isPaid ? "paid" : "pending"),
    fulfillmentStage: order.fulfillmentStage ?? "placed",
  });
  const totals = orderTotals(order.lines);
  const heading = isPaid ? `Paid — ready to pack` : `New order request`;
  const subject = isPaid
    ? `✅ Paid ${order.reference} · ${formatIdr(order.subtotal)} · ${order.customerName || "customer"}`
    : `🛒 New order request ${order.reference} · ${formatIdr(order.subtotal)}`;

  const html = renderEmail({
    preheader: `${order.reference} · ${formatIdr(order.subtotal)} · ${order.customerName || ""}`,
    pill: isPaid ? statusPill("PAID", "success") : statusPill("AWAITING PAYMENT", "warning"),
    heading,
    body:
      paragraph(`${order.reference} · ${method}`) +
      (isPaid
        ? callout(`Payment confirmed${paymentDetail ? `: ${escapeHtml(paymentDetail)}` : "."}`, "success")
        : callout("No online payment yet. Contact the customer to arrange payment and delivery.", "warning")) +
      (actions.length ? sectionTitle("Process this order") + buttons(actions) : "") +
      sectionTitle(`Items (${order.lines.reduce((sum, line) => sum + line.quantity, 0)})`) +
      largeItemsList(items, order.subtotal) +
      shippingSection(order) +
      customerSection(order) +
      buttons(contactButtons(order)) +
      `<p style="margin:18px 0 0;font-size:12px;color:#6b6b6b;">Need more? <a href="${escapeHtml(adminOrderLink(order.reference))}" style="color:#6b6b6b;">Open in admin</a></p>`,
    footer: "Order notification for the CFJ shop owner",
  });

  const text = [
    `${heading}: ${order.reference}`,
    `Payment: ${method}${isPaid ? ` — paid${paymentDetail ? ` (${paymentDetail})` : ""}` : " — awaiting payment"}`,
    "",
    ...customerText(order),
    "",
    ...shippingText(order),
    "",
    "Items:",
    ...order.lines.map(line => itemTextLine(line)),
    "",
    ...(totals.discount > 0 ? [`Volume discount ${totals.discountPercent}% (${totals.pieces} pieces): -${formatIdr(totals.discount)}`] : []),
    `Total: ${formatIdr(order.subtotal)}`,
    ...actions.map(action => `${action.label}: ${action.href}`),
    "",
    `Open in admin: ${adminOrderLink(order.reference)}`,
  ];
  sendToOwner(subject, text, html);
}

/** An order request without online payment: the owner has to contact the customer. */
export function notifyOwnerNewOrder(order: OwnerOrder) {
  void sendOrderEmail(order, "request").catch(error => console.warn("[Mail] Owner order email failed:", error));
}

/** A payment was confirmed: the full order, with photos, so the owner can start packing. */
export async function notifyOwnerOrderPaid(reference: string, detail: string) {
  try {
    const order = await getOrderRequestByReference(reference);
    if (!order) return;
    await sendOrderEmail(
      { ...order, lines: parseRequestedPieces(order.items) as OrderRequestLine[] },
      "paid",
      detail
    );
  } catch (error) {
    console.warn("[Mail] Owner payment email for", reference, "failed:", error instanceof Error ? error.message : error);
  }
}

/** Email to the owner when an incoming Wise transfer needs a decision in the admin. */
export function notifyOwnerWiseReview(payment: {
  id: number;
  amount: string;
  currency: string;
  senderName: string | null;
  paymentReference: string | null;
  note: string | null;
  orderReference: string | null;
}) {
  const adminLink = payment.orderReference ? adminOrderLink(payment.orderReference) : `${ENV.appUrl}/admin/orders`;
  const html = renderEmail({
    preheader: `${payment.amount} ${payment.currency} from ${payment.senderName || "unknown sender"}`,
    pill: statusPill("NEEDS REVIEW", "warning"),
    heading: `Wise payment to check: ${payment.amount} ${payment.currency}`,
    body:
      paragraph("This transfer could not be matched to an order automatically.") +
      detailsTable([
        ["Amount", `${payment.amount} ${payment.currency}`],
        ["Sender", payment.senderName || "-"],
        ["Reference", payment.paymentReference || "(none)"],
        ["Likely order", payment.orderReference],
        ["Why", payment.note],
      ]) +
      buttons(wiseActionButtons(payment)) +
      `<p style="margin:18px 0 0;font-size:12px;color:#6b6b6b;">Need more? <a href="${escapeHtml(adminLink)}" style="color:#6b6b6b;">Review in admin</a></p>`,
    footer: "Order notification for the CFJ shop owner",
  });
  sendToOwner(
    `⚠️ Wise payment to check: ${payment.amount} ${payment.currency}`,
    [
      `A Wise transfer of ${payment.amount} ${payment.currency} could not be matched automatically.`,
      `Sender: ${payment.senderName || "-"}`,
      `Reference typed by sender: ${payment.paymentReference || "(none)"}`,
      payment.orderReference ? `Likely order: ${payment.orderReference}` : null,
      payment.note ? `Why: ${payment.note}` : null,
      "",
      `Open Admin → Wise payments: ${adminLink}`,
    ].filter((line): line is string => line !== null),
    html
  );
}
