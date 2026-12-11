import { ENV } from "../../_core/env";
import { sendMail } from "../../_core/mailer";
import { getOrderRequestByReference } from "../../db";
import { shopWhatsappLink } from "../../../shared/contact";
import { paymentDueAt } from "../../../shared/orderPayments";
import { parseRequestedPieces } from "../../../shared/orderRequests";
import { formatAddressLines, parseShippingAddress } from "../../../shared/addresses";
import { type OrderRequestLine } from "../orders/orderRequests";
import { getWiseBankAccount } from "../payments/wise";
import { readWiseOrderAmount } from "../payments/wiseMatching";
import {
  BRAND,
  buttons,
  callout,
  detailsTable,
  escapeHtml,
  formatIdr,
  formatMoney,
  itemsTable,
  itemTextLine,
  type MoneyFormat,
  paragraph,
  renderEmail,
  sectionTitle,
  statusPill,
  withProductImages,
} from "./emailLayout";

/** Placeholder addresses stored when a checkout had no email; never mail them. */
const PLACEHOLDER_EMAIL = /@(terrace\.study|terrace\.example|example\.(com|org|net))$/i;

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

const trackLink = (reference: string) => `${site()}/track?ref=${reference}`;

function deliverable(email: string | null | undefined): email is string {
  return Boolean(email && email.includes("@") && !PLACEHOLDER_EMAIL.test(email));
}

function send(to: string, subject: string, text: Array<string | null | undefined>, html: string) {
  // Fire and forget: the customer email must never hold up checkout or a payment webhook.
  void sendMail({ to, subject, text: text.filter(line => line !== null && line !== undefined).join("\n"), html });
}

function formatDeadline(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date) + " WIB";
}

type CustomerMoney = { format: MoneyFormat; total: string };

/**
 * Wise customers pay in their own currency, so their emails show that currency: the exact transfer
 * amount as the total, and each line converted at the same rate. Everyone else sees rupiah.
 */
function customerMoney(subtotal: number, notes: string | null | undefined): CustomerMoney {
  const wise = readWiseOrderAmount(notes);
  if (!wise || subtotal <= 0) return { format: formatIdr, total: formatIdr(subtotal) };
  const perIdr = wise.amount / subtotal;
  return { format: amount => formatMoney(amount * perIdr, wise.currency), total: formatMoney(wise.amount, wise.currency) };
}

const whatsappButton = (label: string, reference: string, language: Language) => ({
  label,
  href: shopWhatsappLink(language === "id" ? `Halo CFJ, saya mau tanya soal pesanan ${reference}.` : `Hi CFJ, I have a question about my order ${reference}.`),
  secondary: true,
});

type WiseInstructions = { amount: string; account: Array<{ title: string; details: Array<{ label: string; value: string }> }> };

/** The transfer details for a Wise order, or null when they cannot be built. */
async function wiseInstructions(reference: string, notes: string | null | undefined): Promise<WiseInstructions | null> {
  const expected = readWiseOrderAmount(notes);
  if (!expected) return null;
  try {
    const account = await getWiseBankAccount(expected.currency);
    return { amount: `${expected.amount.toFixed(2)} ${expected.currency}`, account: account.receiveOptions };
  } catch (error) {
    console.warn("[Mail] Wise instructions unavailable for", reference, error instanceof Error ? error.message : error);
    return null;
  }
}

function wiseHtml(reference: string, wise: WiseInstructions): string {
  return (
    sectionTitle("How to pay") +
    callout(
      `Transfer <strong>exactly ${escapeHtml(wise.amount)}</strong> (including the cents) and put <strong>${escapeHtml(reference)}</strong> in the reference / description field.`,
      "info"
    ) +
    wise.account
      .map(
        option =>
          `<p style="margin:16px 0 4px;font-size:14px;font-weight:700;color:#111;">${escapeHtml(option.title)}</p>` +
          detailsTable(option.details.map(detail => [detail.label, detail.value] as [string, string]))
      )
      .join("") +
    paragraph("We confirm your payment automatically once the transfer arrives.")
  );
}

function wiseText(reference: string, wise: WiseInstructions): string[] {
  return [
    "HOW TO PAY",
    `Amount to transfer: ${wise.amount} (exactly, including the cents)`,
    `Payment reference: ${reference}  ← put this in the reference / description field`,
    "",
    ...wise.account.flatMap(option => [option.title, ...option.details.map(detail => `  ${detail.label}: ${detail.value}`), ""]),
    "We confirm your payment automatically once the transfer arrives.",
  ];
}

export type CustomerOrderEmail = {
  reference: string;
  customerName?: string | null;
  email?: string | null;
  subtotal: number;
  lines: OrderRequestLine[];
  notes?: string | null;
  createdAt?: Date;
};

/** "We received your order" email, with photos, the payment deadline and Wise transfer details. */
export async function notifyCustomerOrderReceived(order: CustomerOrderEmail) {
  if (!deliverable(order.email)) return;
  const language = languageFor(order.reference);
  const name = order.customerName?.trim() || (language === "id" ? "Kak" : "there");
  const items = await withProductImages(order.lines);
  const link = orderLink(order.reference);
  const deadline = formatDeadline(paymentDueAt({ reference: order.reference, createdAt: order.createdAt ?? new Date() }), language);
  const isRequest = !/^TR-(WS|MT|CRYPTO)-/.test(order.reference);

  if (language === "id") {
    const html = renderEmail({
      preheader: `Pesanan ${order.reference} · ${formatIdr(order.subtotal)} — selesaikan pembayaran sebelum ${deadline}`,
      pill: statusPill("MENUNGGU PEMBAYARAN", "warning"),
      heading: `Terima kasih, ${name}!`,
      body:
        paragraph(`Pesananmu ${order.reference} sudah kami terima.`) +
        callout(`Selesaikan pembayaran sebelum <strong>${escapeHtml(deadline)}</strong>. Setelah itu pesanan otomatis dibatalkan.`, "warning") +
        buttons([{ label: "Lanjutkan pembayaran", href: link }, whatsappButton("Chat WhatsApp", order.reference, "id")]) +
        sectionTitle("Ringkasan pesanan") +
        itemsTable(items, order.subtotal, "Total") +
        paragraph("Kami kirim email lagi begitu pembayaran terkonfirmasi.").replace("margin:0 0 12px", "margin:22px 0 0"),
      footer: `Ada pertanyaan? Balas email ini atau chat WhatsApp 0812 6100 3273. · ${escapeHtml(BRAND)}`,
    });
    send(
      order.email,
      `Pesanan ${order.reference} diterima · CFJ`,
      [
        `Halo ${name},`,
        "",
        `Terima kasih, pesananmu ${order.reference} sudah kami terima.`,
        "",
        ...order.lines.map(line => itemTextLine(line)),
        `Total: ${formatIdr(order.subtotal)}`,
        "",
        `Selesaikan pembayaran sebelum ${deadline}. Lanjutkan pembayaran dan cek status pesanan di:`,
        link,
        "",
        "Kami kirim email lagi begitu pembayaran terkonfirmasi.",
        "",
        "Salam,",
        BRAND,
      ],
      html
    );
    return;
  }

  const wise = order.reference.startsWith("TR-WS-") ? await wiseInstructions(order.reference, order.notes) : null;
  const money = customerMoney(order.subtotal, order.notes);
  const html = renderEmail({
    preheader: `Order ${order.reference} · ${money.total}${isRequest ? "" : ` — please pay before ${deadline}`}`,
    pill: statusPill(isRequest ? "ORDER RECEIVED" : "AWAITING PAYMENT", isRequest ? "neutral" : "warning"),
    heading: `Thank you, ${name}!`,
    body:
      paragraph(`We received your order ${order.reference}.`) +
      (isRequest
        ? callout("We will contact you shortly to arrange payment and delivery.", "info")
        : callout(`Please complete your payment before <strong>${escapeHtml(deadline)}</strong>. Unpaid orders are cancelled after that.`, "warning")) +
      (wise ? wiseHtml(order.reference, wise) : "") +
      buttons([
        { label: isRequest ? "Track your order" : "View order & payment", href: link },
        whatsappButton("Chat on WhatsApp", order.reference, "en"),
      ]) +
      sectionTitle("Order summary") +
      itemsTable(items, money.total, "Total", money.format),
    footer: `Questions? Reply to this email or WhatsApp us at +62 812 6100 3273. · ${escapeHtml(BRAND)}`,
  });
  send(
    order.email,
    `Order ${order.reference} received · CFJ`,
    [
      `Hi ${name},`,
      "",
      `Thank you, we received your order ${order.reference}.`,
      "",
      ...order.lines.map(line => itemTextLine(line, money.format)),
      `Total: ${money.total}`,
      "",
      ...(isRequest ? [] : [`Please complete your payment before ${deadline}.`, ""]),
      ...(wise ? [...wiseText(order.reference, wise), ""] : []),
      isRequest
        ? "We will contact you shortly to arrange payment and delivery. Track your order at:"
        : "Your order and payment status:",
      link,
      "",
      `Questions? WhatsApp us: ${shopWhatsappLink()}`,
      "",
      "Best regards,",
      BRAND,
    ],
    html
  );
}

/** "Payment received" email once an order is confirmed as paid. */
export async function notifyCustomerOrderPaid(reference: string) {
  try {
    const order = await getOrderRequestByReference(reference);
    if (!order || !deliverable(order.email)) return;
    const language = languageFor(order.reference);
    const name = order.customerName?.trim() || (language === "id" ? "Kak" : "there");
    const lines = parseRequestedPieces(order.items ?? "[]") as OrderRequestLine[];
    const items = await withProductImages(lines);
    const link = trackLink(order.reference);

    if (language === "id") {
      const html = renderEmail({
        preheader: `Pembayaran ${order.reference} berhasil — pesananmu sedang kami siapkan`,
        pill: statusPill("PEMBAYARAN BERHASIL", "success"),
        heading: `Pembayaran diterima, ${name}!`,
        body:
          paragraph(`Pembayaran untuk pesanan ${order.reference} (${formatIdr(order.subtotal)}) sudah kami terima.`) +
          callout("Pesananmu sekarang kami siapkan. Status dan nomor resi (setelah dikirim) bisa kamu cek kapan saja di halaman lacak pesanan.", "success") +
          buttons([{ label: "Lacak pesanan", href: link }, whatsappButton("Chat WhatsApp", order.reference, "id")]) +
          (items.length ? sectionTitle("Ringkasan pesanan") + itemsTable(items, order.subtotal) : ""),
        footer: `Ada pertanyaan? Balas email ini atau chat WhatsApp 0812 6100 3273. · ${escapeHtml(BRAND)}`,
      });
      send(
        order.email,
        `Pembayaran ${order.reference} berhasil · CFJ`,
        [
          `Halo ${name},`,
          "",
          `Pembayaran untuk pesanan ${order.reference} (${formatIdr(order.subtotal)}) sudah kami terima.`,
          "Pesananmu sekarang kami siapkan. Status dan nomor resi bisa dicek di halaman lacak pesanan.",
          "",
          ...lines.map(line => itemTextLine(line)),
          "",
          "Lacak pesanan:",
          link,
          "",
          "Salam,",
          BRAND,
        ],
        html
      );
      return;
    }

    const money = customerMoney(order.subtotal, order.notes);
    const html = renderEmail({
      preheader: `Payment for ${order.reference} received — we are preparing your order`,
      pill: statusPill("PAYMENT RECEIVED", "success"),
      heading: `Payment received, ${name}!`,
      body:
        paragraph(`We received the payment for your order ${order.reference} (${money.total}).`) +
        callout("Your order is now being prepared. Its status, and the tracking number once it ships, are always on the tracking page.", "success") +
        buttons([{ label: "Track your order", href: link }, whatsappButton("Chat on WhatsApp", order.reference, "en")]) +
        (items.length ? sectionTitle("Order summary") + itemsTable(items, money.total, "Total", money.format) : ""),
      footer: `Questions? Reply to this email or WhatsApp us at +62 812 6100 3273. · ${escapeHtml(BRAND)}`,
    });
    send(
      order.email,
      `Payment received for ${order.reference} · CFJ`,
      [
        `Hi ${name},`,
        "",
        `We received the payment for your order ${order.reference}.`,
        "Your order is now being prepared. Follow its status and tracking number on the tracking page.",
        "",
        ...lines.map(line => itemTextLine(line, money.format)),
        "",
        "Track your order:",
        link,
        "",
        `Questions? WhatsApp us: ${shopWhatsappLink()}`,
        "",
        "Best regards,",
        BRAND,
      ],
      html
    );
  } catch (error) {
    console.warn("[Mail] Payment email for", reference, "failed:", error instanceof Error ? error.message : error);
  }
}

export type ShippedOrder = {
  reference: string;
  customerName?: string | null;
  email?: string | null;
  courierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  shippingAddress?: string | null;
};

/** The resi in large monospace type, so it is easy to read and copy from a phone. */
const resiBlock = (label: string, resi: string) =>
  `<div style="margin:18px 0;padding:16px;border:1px dashed #15171a;border-radius:10px;text-align:center;">` +
  `<div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6b6b6b;">${escapeHtml(label)}</div>` +
  `<div style="margin-top:6px;font-family:Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:.04em;color:#15171a;">${escapeHtml(resi)}</div>` +
  `</div>`;

/** What happened to the "order shipped" email, so the admin can see it and resend it. */
export type ShippingEmailResult = "sent" | "failed" | "no_email";

/**
 * "Your order is on its way" email, sent once the order is marked shipped with a resi (and again
 * when the resi or courier is corrected, or the admin resends it). It links to our own tracking
 * page (by our order reference) and to the courier's tracking page for the resi. Unlike the other
 * customer emails it waits for the mail server, so the admin learns whether it went out.
 */
export async function notifyCustomerOrderShipped(order: ShippedOrder): Promise<ShippingEmailResult> {
  try {
    if (!deliverable(order.email) || !order.trackingNumber?.trim()) return "no_email";
    const language = languageFor(order.reference);
    const id = language === "id";
    const name = order.customerName?.trim() || (id ? "Kak" : "there");
    const courier = order.courierName?.trim() || (id ? "kurir" : "the courier");
    const resi = order.trackingNumber.trim();
    const courierUrl = order.trackingUrl && /^https?:\/\//i.test(order.trackingUrl) ? order.trackingUrl : null;
    const ourLink = trackLink(order.reference);
    const address = parseShippingAddress(order.shippingAddress);
    const addressLines = address ? [`${address.recipientName} · ${address.phone}`, ...formatAddressLines(address)] : [];

    const copy = id
      ? {
          subject: `Pesanan ${order.reference} sudah dikirim · Resi ${resi}`,
          preheader: `Pesananmu dikirim via ${courier}, resi ${resi}`,
          pill: "SUDAH DIKIRIM",
          heading: `Pesananmu sudah dikirim, ${name}!`,
          intro: `Pesanan ${order.reference} sudah kami serahkan ke ${courier}.`,
          resiLabel: `Nomor resi ${courier}`,
          how: courierUrl
            ? `Cek status pengiriman di website ${courier}: salin nomor resi di atas, lalu tempel di halaman cek resi. Status pesanan juga selalu bisa kamu lihat di halaman lacak CFJ dengan nomor pesanan ${order.reference}.`
            : `Cek status pengiriman dengan nomor resi di atas di website atau aplikasi ${courier}. Status pesanan juga selalu ada di halaman lacak CFJ dengan nomor pesanan ${order.reference}.`,
          ourButton: "Lacak pesanan di CFJ",
          courierButton: `Cek resi di ${courier}`,
          details: [["Nomor pesanan", order.reference], ["Kurir", courier], ["Nomor resi", resi]] as Array<[string, string]>,
          shipTo: "Dikirim ke",
          footer: `Ada pertanyaan? Balas email ini atau chat WhatsApp 0812 6100 3273. · ${BRAND}`,
          hello: `Halo ${name},`,
          bye: "Salam,",
        }
      : {
          subject: `Your order ${order.reference} has shipped · Tracking ${resi}`,
          preheader: `Your order is on its way with ${courier}, tracking number ${resi}`,
          pill: "SHIPPED",
          heading: `Your order is on its way, ${name}!`,
          intro: `We handed your order ${order.reference} to ${courier}.`,
          resiLabel: `${courier} tracking number`,
          how: courierUrl
            ? `Check the delivery on ${courier}'s website: copy the tracking number above and paste it on their tracking page. You can also follow your order on the CFJ tracking page with your order number ${order.reference}.`
            : `Check the delivery with the tracking number above on ${courier}'s website or app. You can also follow your order on the CFJ tracking page with your order number ${order.reference}.`,
          ourButton: "Track at CFJ",
          courierButton: `Track with ${courier}`,
          details: [["Order number", order.reference], ["Courier", courier], ["Tracking number", resi]] as Array<[string, string]>,
          shipTo: "Shipping to",
          footer: `Questions? Reply to this email or WhatsApp us at +62 812 6100 3273. · ${BRAND}`,
          hello: `Hi ${name},`,
          bye: "Best regards,",
        };

    const html = renderEmail({
      preheader: copy.preheader,
      pill: statusPill(copy.pill, "success"),
      heading: copy.heading,
      body:
        paragraph(copy.intro) +
        resiBlock(copy.resiLabel, resi) +
        buttons([
          ...(courierUrl ? [{ label: copy.courierButton, href: courierUrl }] : []),
          { label: copy.ourButton, href: ourLink, secondary: Boolean(courierUrl) },
          whatsappButton(id ? "Chat WhatsApp" : "Chat on WhatsApp", order.reference, language),
        ]) +
        callout(escapeHtml(copy.how), "info") +
        detailsTable(copy.details) +
        (addressLines.length
          ? sectionTitle(copy.shipTo) +
            `<div style="font-size:13px;line-height:20px;color:#15171a;white-space:pre-wrap;">${escapeHtml(addressLines.join("\n"))}</div>`
          : ""),
      footer: escapeHtml(copy.footer),
    });

    const sent = await sendMail({
      to: order.email,
      subject: copy.subject,
      html,
      text: [
        copy.hello,
        "",
        copy.intro,
        "",
        `${copy.resiLabel}: ${resi}`,
        courierUrl ? `${copy.courierButton}: ${courierUrl}` : null,
        `${copy.ourButton}: ${ourLink}`,
        "",
        copy.how,
        ...(addressLines.length ? ["", `${copy.shipTo}:`, ...addressLines] : []),
        "",
        copy.bye,
        BRAND,
      ]
        .filter(line => line !== null)
        .join("\n"),
    });
    return sent ? "sent" : "failed";
  } catch (error) {
    console.warn("[Mail] Shipping email for", order.reference, "failed:", error instanceof Error ? error.message : error);
    return "failed";
  }
}
