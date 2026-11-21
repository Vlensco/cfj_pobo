import { ENV } from "../../_core/env";
import { sendMail } from "../../_core/mailer";
import { getOrderRequestByReference } from "../../db";
import { NO_SIZE } from "../../../shared/sizes";
import { describeOrderLine, type OrderRequestLine } from "../orders/orderRequests";
import { getWiseBankAccount } from "../payments/wise";
import { readWiseOrderAmount } from "../payments/wiseMatching";

/** Placeholder addresses stored when a checkout had no email; never mail them. */
const PLACEHOLDER_EMAIL = /@(terrace\.study|terrace\.example|example\.(com|org|net))$/i;

const formatIdr = (amount: number) => `Rp${Math.round(amount).toLocaleString("id-ID")}`;
const site = () => ENV.appUrl || "";

type Language = "en" | "id";

/** Indonesian for Midtrans orders (Indonesian customers), English for everyone else. */
const languageFor = (reference: string): Language => (reference.startsWith("TR-MT-") ? "id" : "en");

/** Where the customer can see the order and, for unpaid orders, how to pay. */
function orderLink(reference: string): string {
  if (reference.startsWith("TR-WS-")) return `${site()}/order-success?provider=wise&ref=${reference}`;
  if (reference.startsWith("TR-MT-")) return `${site()}/order-success?provider=midtrans&ref=${reference}`;
  if (reference.startsWith("TR-CRYPTO-")) return `${site()}/order-success?provider=nowpayments&order_id=${reference}`;
  return `${site()}/track?ref=${reference}`;
}

const formatLine = (line: OrderRequestLine) =>
  `- ${line.quantity}× ${describeOrderLine(line)} · ${line.size === NO_SIZE ? line.color : `${line.color}, ${line.size}`} · ${formatIdr(line.lineTotal)}`;

function deliverable(email: string | null | undefined): email is string {
  return Boolean(email && email.includes("@") && !PLACEHOLDER_EMAIL.test(email));
}

function send(to: string, subject: string, lines: Array<string | null | undefined>) {
  // Fire and forget: the customer email must never hold up checkout or a payment webhook.
  void sendMail({ to, subject, text: lines.filter(line => line !== null && line !== undefined).join("\n") });
}

/** The transfer instructions for a Wise order, or null when they cannot be built. */
async function wiseInstructions(reference: string, notes: string | null | undefined): Promise<string[] | null> {
  const expected = readWiseOrderAmount(notes);
  if (!expected) return null;
  try {
    const account = await getWiseBankAccount(expected.currency);
    return [
      "HOW TO PAY",
      `Amount to transfer: ${expected.amount.toFixed(2)} ${expected.currency} (exactly, including the cents)`,
      `Payment reference: ${reference}  ← put this in the reference / description field`,
      "",
      ...account.receiveOptions.flatMap(option => [
        option.title,
        ...option.details.map(detail => `  ${detail.label}: ${detail.value}`),
        "",
      ]),
      "We confirm your payment automatically once the transfer arrives.",
    ];
  } catch (error) {
    console.warn("[Mail] Wise instructions unavailable for", reference, error instanceof Error ? error.message : error);
    return null;
  }
}

export type CustomerOrderEmail = {
  reference: string;
  customerName?: string | null;
  email?: string | null;
  subtotal: number;
  lines: OrderRequestLine[];
  notes?: string | null;
};

/** "We received your order" email, with transfer instructions for Wise orders. */
export async function notifyCustomerOrderReceived(order: CustomerOrderEmail) {
  if (!deliverable(order.email)) return;
  const name = order.customerName?.trim() || (languageFor(order.reference) === "id" ? "Kak" : "there");
  const items = order.lines.map(formatLine);
  const link = orderLink(order.reference);

  if (languageFor(order.reference) === "id") {
    send(order.email, `Pesanan ${order.reference} diterima · CFJ`, [
      `Halo ${name},`,
      "",
      `Terima kasih, pesananmu ${order.reference} sudah kami terima.`,
      "",
      ...items,
      `Total: ${formatIdr(order.subtotal)}`,
      "",
      "Kalau belum selesai membayar, lanjutkan pembayaran dan cek status pesanan di:",
      link,
      "",
      "Kami kirim email lagi begitu pembayaran terkonfirmasi.",
      "",
      "Salam,",
      "CFJ · Classic Football Jersey",
    ]);
    return;
  }

  const isRequest = !/^TR-(WS|MT|CRYPTO)-/.test(order.reference);
  const instructions = order.reference.startsWith("TR-WS-") ? await wiseInstructions(order.reference, order.notes) : null;
  send(order.email, `Order ${order.reference} received · CFJ`, [
    `Hi ${name},`,
    "",
    `Thank you, we received your order ${order.reference}.`,
    "",
    ...items,
    `Total: ${formatIdr(order.subtotal)}`,
    "",
    ...(instructions ? [...instructions, ""] : []),
    isRequest
      ? "We will contact you shortly to arrange payment and delivery. Track your order at:"
      : "Your order and payment status:",
    link,
    "",
    "Best regards,",
    "CFJ · Classic Football Jersey",
  ]);
}

/** "Payment received" email once an order is confirmed as paid. */
export async function notifyCustomerOrderPaid(reference: string) {
  try {
    const order = await getOrderRequestByReference(reference);
    if (!order || !deliverable(order.email)) return;
    const name = order.customerName?.trim();
    const link = `${site()}/track?ref=${order.reference}`;

    if (languageFor(order.reference) === "id") {
      send(order.email, `Pembayaran ${order.reference} berhasil · CFJ`, [
        `Halo ${name || "Kak"},`,
        "",
        `Pembayaran untuk pesanan ${order.reference} (${formatIdr(order.subtotal)}) sudah kami terima.`,
        "Pesananmu sekarang kami siapkan. Kami kabari lagi saat sudah dikirim.",
        "",
        "Lacak pesanan:",
        link,
        "",
        "Salam,",
        "CFJ · Classic Football Jersey",
      ]);
      return;
    }

    send(order.email, `Payment received for ${order.reference} · CFJ`, [
      `Hi ${name || "there"},`,
      "",
      `We received the payment for your order ${order.reference}.`,
      "Your order is now being prepared. We will let you know when it ships.",
      "",
      "Track your order:",
      link,
      "",
      "Best regards,",
      "CFJ · Classic Football Jersey",
    ]);
  } catch (error) {
    console.warn("[Mail] Payment email for", reference, "failed:", error instanceof Error ? error.message : error);
  }
}
