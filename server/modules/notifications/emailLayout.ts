import { asc, eq } from "drizzle-orm";
import { productImages } from "../../../drizzle/schema";
import { orderTotals } from "../../../shared/pricing";
import { NO_SIZE } from "../../../shared/sizes";
import { ENV } from "../../_core/env";
import { getDb } from "../../db";
import { getCsvProductWithDetails } from "../catalog/csvCatalog";
import { describeOrderLine, type OrderRequestLine } from "../orders/orderRequests";

/**
 * Table-based HTML with inline styles: the only layout that renders the same in Gmail,
 * Outlook and Apple Mail. Every email also carries a plain-text version.
 */

export const BRAND = "CFJ · Classic Football Jersey";
const INK = "#111111";
const MUTED = "#6b6b6b";
const LINE = "#e7e5e1";
const PAPER = "#f4f2ee";

export const formatIdr = (amount: number) => `Rp${Math.round(amount).toLocaleString("id-ID")}`;

/** Formats an amount in a foreign currency, e.g. "£38.12" or "€44.10". */
export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** Turns IDR amounts into display strings: rupiah by default, or a customer's own currency. */
export type MoneyFormat = (amountIdr: number) => string;

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A site path made absolute, so links and images work inside a mail client. */
export function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (pathOrUrl.startsWith("//")) return `https:${pathOrUrl}`;
  return `${ENV.appUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

// -------------------------------------------------------------
// Product photos
// -------------------------------------------------------------

/** The product's first photo as stored (admin-edited catalog first, then the CSV export), or null. */
export async function productImageSrc(productId: string): Promise<string | null> {
  try {
    const db = await getDb();
    if (db) {
      const [image] = await db
        .select({ src: productImages.src })
        .from(productImages)
        .where(eq(productImages.productHandle, productId))
        .orderBy(asc(productImages.position))
        .limit(1);
      if (image?.src) return image.src;
    }
  } catch {
    // Fall back to the CSV catalog below.
  }
  return getCsvProductWithDetails(productId)?.primaryImage?.src || null;
}

/** The product's first photo as an absolute URL, or null. */
export async function productImageUrl(productId: string): Promise<string | null> {
  const src = await productImageSrc(productId);
  return src ? absoluteUrl(src) : null;
}

export type EmailItem = OrderRequestLine & { imageUrl: string | null };

export async function withProductImages(lines: OrderRequestLine[]): Promise<EmailItem[]> {
  return Promise.all(lines.map(async line => ({ ...line, imageUrl: await productImageUrl(line.productId) })));
}

export const variantLabel = (line: OrderRequestLine) => (line.size === NO_SIZE ? line.color : `${line.color} · Size ${line.size}`);

export const itemTextLine = (line: OrderRequestLine, format: MoneyFormat = formatIdr) =>
  `- ${line.quantity}× ${describeOrderLine(line)} · ${variantLabel(line)} · ${format(line.lineTotal)}`;

// -------------------------------------------------------------
// Building blocks
// -------------------------------------------------------------

function itemExtras(item: EmailItem): string[] {
  return [
    item.customization?.nameset?.mode === "ready" ? `Nameset: ${item.customization.nameset.name}` : null,
    item.customization?.nameset && item.customization.nameset.mode !== "ready"
      ? `Custom nameset: ${item.customization.nameset.name} #${item.customization.nameset.number}`
      : null,
    item.customization?.patch ? `Patch: ${item.customization.patch.name}` : null,
    item.customization?.itemNote ? `Note: ${item.customization.itemNote}` : null,
  ].filter((extra): extra is string => Boolean(extra));
}

/** "Items" and "Volume discount" rows, shown only when the order got a volume discount. */
function discountRows(items: EmailItem[], format: MoneyFormat, colspan: number): string {
  const totals = orderTotals(items);
  if (totals.discount <= 0) return "";
  const row = (label: string, value: string, color: string) => `
      <tr>
        <td colspan="${colspan}" style="padding:12px 0 0;font-size:13px;color:${color};">${escapeHtml(label)}</td>
        <td align="right" style="padding:12px 0 0;font-size:13px;color:${color};white-space:nowrap;">${escapeHtml(value)}</td>
      </tr>`;
  return (
    row("Items", format(totals.itemsTotal), MUTED) +
    row(`Volume discount ${totals.discountPercent}% (${totals.pieces} pieces)`, `−${format(totals.discount)}`, "#1e7d3c")
  );
}

/**
 * Big product photos, one item per block, for the shop owner: sizes, namesets and patches can be
 * checked straight from the email. Tapping a photo opens the full-size picture (not the website).
 */
export function largeItemsList(items: EmailItem[], total: number, format: MoneyFormat = formatIdr): string {
  const blocks = items
    .map(item => {
      const photo = item.imageUrl
        ? `<a href="${escapeHtml(item.imageUrl)}" target="_blank" style="text-decoration:none;"><img src="${escapeHtml(item.imageUrl)}" width="546" alt="${escapeHtml(item.name)}" style="display:block;width:100%;max-width:546px;height:auto;border-radius:10px;background:${PAPER};border:1px solid ${LINE};"></a>
           <p style="margin:6px 0 0;font-size:11px;color:${MUTED};">Tap the photo to open it full size.</p>`
        : "";
      const extras = itemExtras(item);
      return `
        <tr><td colspan="2" style="padding:18px 0;border-bottom:1px solid ${LINE};">
          ${photo}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:12px;">
            <tr>
              <td valign="top" style="font-size:16px;line-height:22px;color:${INK};">
                <strong>${escapeHtml(item.name)}</strong><br>
                <span style="display:inline-block;margin-top:6px;padding:4px 10px;border-radius:6px;background:${INK};color:#ffffff;font-size:14px;font-weight:700;">${escapeHtml(item.size === NO_SIZE ? "No size" : `Size ${item.size}`)}</span>
                <span style="display:inline-block;margin-top:6px;padding:4px 10px;border-radius:6px;background:${PAPER};color:${INK};font-size:14px;font-weight:700;">Qty ${item.quantity}</span>
                <span style="display:inline-block;margin-top:6px;font-size:13px;color:${MUTED};">&nbsp;${escapeHtml(item.color)}</span>
                ${extras.map(extra => `<br><span style="display:inline-block;margin-top:6px;font-size:14px;color:${INK};">• ${escapeHtml(extra)}</span>`).join("")}
              </td>
              <td valign="top" align="right" style="font-size:15px;color:${INK};white-space:nowrap;padding-left:10px;">${escapeHtml(format(item.lineTotal))}</td>
            </tr>
          </table>
        </td></tr>`;
    })
    .join("");
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0;">
      ${blocks}
      ${discountRows(items, format, 1)}
      <tr>
        <td style="padding:14px 0 0;font-size:14px;color:${MUTED};">Total</td>
        <td align="right" style="padding:14px 0 0;font-size:18px;font-weight:700;color:${INK};white-space:nowrap;">${escapeHtml(format(total))}</td>
      </tr>
    </table>`;
}

/** Product rows with photos and a total. `total` is shown as given when it is a string (an exact foreign amount). */
export function itemsTable(items: EmailItem[], total: number | string, totalLabel = "Total", format: MoneyFormat = formatIdr): string {
  const rows = items
    .map(item => {
      const photo = item.imageUrl
        ? `<a href="${escapeHtml(item.imageUrl)}" target="_blank"><img src="${escapeHtml(item.imageUrl)}" width="96" height="96" alt="${escapeHtml(item.name)}" style="display:block;width:96px;height:96px;object-fit:cover;border-radius:8px;background:${PAPER};border:1px solid ${LINE};"></a>`
        : `<div style="width:96px;height:96px;border-radius:8px;background:${PAPER};border:1px solid ${LINE};"></div>`;
      const extras = itemExtras(item);
      return `
        <tr>
          <td width="108" valign="top" style="padding:14px 12px 14px 0;border-bottom:1px solid ${LINE};">${photo}</td>
          <td valign="top" style="padding:14px 8px 14px 0;border-bottom:1px solid ${LINE};font-size:14px;line-height:20px;color:${INK};">
            <strong>${escapeHtml(item.name)}</strong><br>
            <span style="color:${MUTED};font-size:13px;">${escapeHtml(variantLabel(item))} · Qty ${item.quantity}</span>
            ${extras.map(extra => `<br><span style="color:${MUTED};font-size:12px;">${escapeHtml(extra)}</span>`).join("")}
          </td>
          <td valign="top" align="right" style="padding:14px 0;border-bottom:1px solid ${LINE};font-size:14px;color:${INK};white-space:nowrap;">${escapeHtml(format(item.lineTotal))}</td>
        </tr>`;
    })
    .join("");
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 4px;">
      ${rows}
      ${discountRows(items, format, 2)}
      <tr>
        <td colspan="2" style="padding:14px 0 0;font-size:14px;color:${MUTED};">${escapeHtml(totalLabel)}</td>
        <td align="right" style="padding:14px 0 0;font-size:17px;font-weight:700;color:${INK};white-space:nowrap;">${escapeHtml(typeof total === "string" ? total : format(total))}</td>
      </tr>
    </table>`;
}

/** Label/value rows, e.g. customer details or bank details. Values are escaped; links stay clickable. */
export function detailsTable(rows: Array<[label: string, value: string | null | undefined, href?: string]>): string {
  const body = rows
    .filter(([, value]) => value)
    .map(([label, value, href]) => {
      const shown = href
        ? `<a href="${escapeHtml(href)}" style="color:${INK};">${escapeHtml(value)}</a>`
        : escapeHtml(value);
      return `<tr>
        <td valign="top" style="padding:6px 12px 6px 0;font-size:13px;color:${MUTED};white-space:nowrap;">${escapeHtml(label)}</td>
        <td valign="top" style="padding:6px 0;font-size:14px;color:${INK};word-break:break-word;">${shown}</td>
      </tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${body}</table>`;
}

export function sectionTitle(title: string): string {
  return `<p style="margin:28px 0 6px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:${MUTED};font-weight:700;">${escapeHtml(title)}</p>`;
}

export function paragraph(text: string): string {
  return `<p style="margin:0 0 12px;font-size:15px;line-height:23px;color:${INK};">${escapeHtml(text)}</p>`;
}

export function callout(html: string, tone: "info" | "success" | "warning" = "info"): string {
  const colors = { info: ["#eef2ff", "#3949ab"], success: ["#e8f5ec", "#1e7d3c"], warning: ["#fff6e5", "#a15c00"] }[tone];
  return `<div style="margin:18px 0;padding:14px 16px;border-radius:10px;background:${colors[0]};border-left:4px solid ${colors[1]};font-size:14px;line-height:21px;color:${INK};">${html}</div>`;
}

export type EmailButton = { label: string; href: string; secondary?: boolean };

export function buttons(list: EmailButton[]): string {
  // Inline-block links (not table cells) so the buttons wrap onto a new line on narrow phones.
  const links = list
    .map(button => {
      const style = button.secondary
        ? `background:#ffffff;color:${INK};border:1px solid ${INK};`
        : `background:${INK};color:#ffffff;border:1px solid ${INK};`;
      return `<a href="${escapeHtml(button.href)}" style="${style}display:inline-block;margin:0 6px 8px 0;padding:11px 18px;border-radius:999px;font-size:14px;font-weight:600;line-height:18px;text-decoration:none;white-space:nowrap;">${escapeHtml(button.label)}</a>`;
    })
    .join("");
  return `<div style="margin:22px 0 6px;">${links}</div>`;
}

export function statusPill(label: string, tone: "success" | "warning" | "neutral"): string {
  const colors = { success: ["#e8f5ec", "#1e7d3c"], warning: ["#fff6e5", "#a15c00"], neutral: [PAPER, INK] }[tone];
  return `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${colors[0]};color:${colors[1]};font-size:12px;font-weight:700;letter-spacing:0.4px;">${escapeHtml(label)}</span>`;
}

/** The whole email: brand bar, card with the content, and a short footer. */
export function renderEmail(options: { preheader: string; pill?: string; heading: string; body: string; footer?: string }): string {
  const site = ENV.appUrl;
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(options.heading)}</title></head>
<body style="margin:0;padding:0;background:${PAPER};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
      <tr><td style="padding:4px 4px 16px;font-size:13px;letter-spacing:2px;font-weight:800;color:${INK};text-transform:uppercase;">
        ${site ? `<a href="${escapeHtml(site)}" style="color:${INK};text-decoration:none;">CFJ</a>` : "CFJ"}
        <span style="font-weight:400;letter-spacing:0.5px;text-transform:none;color:${MUTED};"> · Classic Football Jersey</span>
      </td></tr>
      <tr><td style="background:#ffffff;border-radius:14px;padding:28px 26px;border:1px solid ${LINE};">
        ${options.pill ?? ""}
        <h1 style="margin:${options.pill ? "12px" : "0"} 0 14px;font-size:22px;line-height:29px;color:${INK};">${escapeHtml(options.heading)}</h1>
        ${options.body}
      </td></tr>
      <tr><td style="padding:16px 6px;font-size:12px;line-height:18px;color:${MUTED};">
        ${options.footer ?? escapeHtml(BRAND)}${site ? ` · <a href="${escapeHtml(site)}" style="color:${MUTED};">${escapeHtml(site.replace(/^https?:\/\//, ""))}</a>` : ""}
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

/** wa.me link for a phone number, or null when it does not look like one. Indonesian 08… becomes 628…. */
export function whatsappLink(phone: string | null | undefined, message?: string): string | null {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
