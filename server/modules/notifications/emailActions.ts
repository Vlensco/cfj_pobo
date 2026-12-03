import type { Express, Request, Response } from "express";
import { getOrderRequestByReference } from "../../db";
import { updateOrderShipping } from "../orders/orderShipping";
import { parseRequestedPieces } from "../../../shared/orderRequests";
import { paymentMethodLabel, PAYMENT_STATUS_LABELS, SHIPPED_STAGES, type PaymentStatus } from "../../../shared/orderPayments";
import { orderTotals } from "../../../shared/pricing";
import { cancelOrder, markOrderPaidByAdmin, OrderPaymentError } from "../orders/orderPayments";
import { type OrderRequestLine } from "../orders/orderRequests";
import { approveWisePayment, ignoreWisePayment, WiseReviewError } from "../payments/wiseSync";
import { ACTION_LABELS, actionLink, EMAIL_ACTION_PATH, orderActions, readActionToken, type ActionPayload, type EmailAction } from "./emailActionLinks";
import { escapeHtml, largeItemsList, whatsappLink, withProductImages } from "./emailLayout";

/**
 * One-tap order actions for the shop owner, straight from the notification email: each button is a
 * signed link to a small standalone page (not the storefront or the admin). Opening a link never
 * changes anything, because mail scanners open links too; the change happens when the owner taps
 * the confirm button on that page.
 */

// -------------------------------------------------------------
// Pages
// -------------------------------------------------------------

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title>
<style>
  body{margin:0;background:#f4f2ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111}
  main{max-width:600px;margin:0 auto;padding:20px 14px 40px}
  .card{background:#fff;border:1px solid #e7e5e1;border-radius:14px;padding:22px 20px;margin-bottom:14px}
  h1{font-size:21px;line-height:28px;margin:0 0 8px}
  p{font-size:15px;line-height:22px;margin:0 0 10px}
  .muted{color:#6b6b6b;font-size:13px}
  .ok{background:#e8f5ec;border-left:4px solid #1e7d3c;padding:12px 14px;border-radius:10px;margin:0 0 14px}
  .err{background:#fdecec;border-left:4px solid #b3261e;padding:12px 14px;border-radius:10px;margin:0 0 14px}
  label{display:block;font-size:13px;color:#6b6b6b;margin:12px 0 4px}
  input{width:100%;box-sizing:border-box;font-size:16px;padding:11px 12px;border:1px solid #cfcac2;border-radius:10px}
  button,.btn{display:inline-block;box-sizing:border-box;width:100%;margin-top:14px;padding:14px 18px;border-radius:999px;border:1px solid #111;background:#111;color:#fff;font-size:16px;font-weight:600;text-align:center;text-decoration:none;cursor:pointer}
  .btn.secondary{background:#fff;color:#111}
  .danger{background:#b3261e;border-color:#b3261e}
</style></head>
<body><main>
  <p style="font-size:13px;letter-spacing:2px;font-weight:800;text-transform:uppercase;margin:4px 4px 14px">CFJ <span style="font-weight:400;letter-spacing:.5px;text-transform:none;color:#6b6b6b">· Order actions</span></p>
  ${body}
</main></body></html>`;
}

function send(res: Response, status: number, title: string, body: string) {
  res
    .status(status)
    .set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" })
    .type("html")
    .send(page(title, body));
}

const notice = (kind: "ok" | "err", text: string) => `<div class="${kind}"><p style="margin:0">${escapeHtml(text)}</p></div>`;

type LoadedOrder = NonNullable<Awaited<ReturnType<typeof getOrderRequestByReference>>>;

async function orderSummary(order: LoadedOrder): Promise<string> {
  const lines = parseRequestedPieces(order.items) as OrderRequestLine[];
  const items = await withProductImages(lines);
  const stage = order.fulfillmentStage || "placed";
  const payment = PAYMENT_STATUS_LABELS[order.paymentStatus as PaymentStatus] ?? order.paymentStatus;
  const shipped = (SHIPPED_STAGES as readonly string[]).includes(stage);
  const tracking = order.trackingNumber ? ` · ${order.courierName || "Courier"} ${order.trackingNumber}` : "";
  const totals = orderTotals(lines);
  return `
    <div class="card">
      <h1>${escapeHtml(order.reference)}</h1>
      <p class="muted">${escapeHtml(paymentMethodLabel(order.reference))} · Payment: ${escapeHtml(payment)} · ${escapeHtml(shipped ? `Shipped${tracking}` : stage === "in_packaging" ? "Packing" : "Not packed yet")}</p>
      <p><strong>${escapeHtml(order.customerName)}</strong><br><span class="muted">${escapeHtml(order.email)} · ${escapeHtml(order.phone)}</span></p>
      ${order.notes ? `<p class="muted" style="white-space:pre-wrap;background:#f4f2ee;border-radius:8px;padding:10px 12px">${escapeHtml(order.notes)}</p>` : ""}
      ${largeItemsList(items, order.subtotal || totals.total)}
    </div>`;
}

function confirmForm(token: string, action: EmailAction, fields = ""): string {
  const danger = action === "cancel" || action === "wise_ignore";
  return `<form method="post" action="${EMAIL_ACTION_PATH}?t=${escapeHtml(token)}">
      ${fields}
      <button type="submit"${danger ? ' class="danger"' : ""}>${escapeHtml(ACTION_LABELS[action])}</button>
    </form>`;
}

const shipFields = (order?: LoadedOrder) => `
      <label for="courier">Courier</label>
      <input id="courier" name="courier" maxlength="120" placeholder="JNE, J&amp;T, DHL…" value="${escapeHtml(order?.courierName ?? "")}" required>
      <label for="tracking">Tracking number (resi)</label>
      <input id="tracking" name="tracking" maxlength="120" value="${escapeHtml(order?.trackingNumber ?? "")}" required>
      <label for="trackingUrl">Tracking link (optional)</label>
      <input id="trackingUrl" name="trackingUrl" type="url" maxlength="500" placeholder="https://" value="${escapeHtml(order?.trackingUrl ?? "")}">`;

/** Next-step buttons (fresh links) after an action, so the owner can keep going from the same page. */
function nextSteps(order: LoadedOrder): string {
  const actions = orderActions(order);
  const whatsapp = whatsappLink(order.phone, `Halo ${order.customerName}, ini dari CFJ soal pesanan ${order.reference}.`);
  const links = [
    ...actions.map((action, index) =>
      `<a class="btn${index > 0 ? " secondary" : ""}" href="${escapeHtml(actionLink({ a: action, r: order.reference }))}">${escapeHtml(ACTION_LABELS[action])}</a>`
    ),
    whatsapp ? `<a class="btn secondary" href="${escapeHtml(whatsapp)}">WhatsApp customer</a>` : "",
  ].join("");
  return links ? `<div class="card"><p><strong>Next</strong></p>${links}</div>` : "";
}

async function showOrderAction(res: Response, token: string, payload: ActionPayload) {
  const order = payload.r ? await getOrderRequestByReference(payload.r) : null;
  if (!order) return send(res, 404, "Order not found", notice("err", "This order no longer exists."));

  const allowed = orderActions(order).includes(payload.a);
  const body = allowed
    ? `<div class="card"><h1>${escapeHtml(ACTION_LABELS[payload.a])}?</h1>
        <p class="muted">${escapeHtml(describeAction(payload.a))}</p>
        ${confirmForm(token, payload.a, payload.a === "ship" ? shipFields(order) : "")}</div>`
    : notice("ok", "This step is already done for this order. Here is where it stands now.") + nextSteps(order);
  send(res, 200, `${ACTION_LABELS[payload.a]} · ${order.reference}`, body + (await orderSummary(order)));
}

function describeAction(action: EmailAction): string {
  switch (action) {
    case "pack":
      return "Marks the order as being packed.";
    case "ship":
      return "Saves the courier and tracking number and marks the order as shipped. The customer sees it on their order page.";
    case "delivered":
      return "Marks the parcel as delivered.";
    case "paid":
      return "Confirms you received the full payment. The customer gets a payment confirmation email.";
    case "cancel":
      return "Cancels this unpaid order. Payments arriving later are no longer matched to it automatically.";
    default:
      return "";
  }
}

const field = (req: Request, name: string, max: number) => {
  const value = (req.body as Record<string, unknown> | undefined)?.[name];
  return typeof value === "string" ? value.trim().slice(0, max) : "";
};

async function runOrderAction(req: Request, res: Response, token: string, payload: ActionPayload) {
  const order = payload.r ? await getOrderRequestByReference(payload.r) : null;
  if (!order) return send(res, 404, "Order not found", notice("err", "This order no longer exists."));
  if (!orderActions(order).includes(payload.a)) {
    return send(res, 409, order.reference, notice("ok", "This step was already done.") + nextSteps(order) + (await orderSummary(order)));
  }

  try {
    if (payload.a === "pack") await updateOrderShipping(order.id, { fulfillmentStage: "in_packaging" });
    if (payload.a === "delivered") await updateOrderShipping(order.id, { fulfillmentStage: "delivered" });
    if (payload.a === "paid") await markOrderPaidByAdmin(order.id);
    if (payload.a === "cancel") await cancelOrder(order.id);
    if (payload.a === "ship") {
      const courierName = field(req, "courier", 120);
      const trackingNumber = field(req, "tracking", 120);
      const trackingUrl = field(req, "trackingUrl", 500);
      if (!courierName || !trackingNumber || (trackingUrl && !/^https?:\/\//i.test(trackingUrl))) {
        const body = `<div class="card"><h1>${escapeHtml(ACTION_LABELS.ship)}</h1>
          ${notice("err", "Fill in the courier and tracking number. A tracking link must start with https://.")}
          ${confirmForm(token, "ship", shipFields(order))}</div>`;
        return send(res, 400, order.reference, body + (await orderSummary(order)));
      }
      await updateOrderShipping(order.id, { fulfillmentStage: "dispatched", courierName, trackingNumber, trackingUrl: trackingUrl || null });
    }
  } catch (error) {
    const message = error instanceof OrderPaymentError ? error.message : "Something went wrong. Try again or use the admin.";
    if (!(error instanceof OrderPaymentError)) console.error("[EmailAction]", payload.a, order.reference, error);
    return send(res, 400, order.reference, notice("err", message) + (await orderSummary(order)));
  }

  const updated = (await getOrderRequestByReference(order.reference)) ?? order;
  send(res, 200, `Done · ${order.reference}`, notice("ok", `Done: ${ACTION_LABELS[payload.a]} for ${order.reference}.`) + nextSteps(updated) + (await orderSummary(updated)));
}

async function showWiseAction(res: Response, token: string, payload: ActionPayload) {
  const order = payload.r ? await getOrderRequestByReference(payload.r) : null;
  const fields =
    payload.a === "wise_approve"
      ? `<label for="orderReference">Order reference</label>
         <input id="orderReference" name="orderReference" maxlength="32" value="${escapeHtml(payload.r ?? "")}" placeholder="TR-WS-…" required>`
      : "";
  const text =
    payload.a === "wise_approve"
      ? "Links this Wise transfer to the order and marks the order paid. The customer gets a payment confirmation email."
      : "Marks this Wise transfer as not belonging to any order.";
  send(
    res,
    200,
    ACTION_LABELS[payload.a],
    `<div class="card"><h1>${escapeHtml(ACTION_LABELS[payload.a])}?</h1><p class="muted">${escapeHtml(text)}</p>${confirmForm(token, payload.a, fields)}</div>` +
      (order ? await orderSummary(order) : "")
  );
}

async function runWiseAction(req: Request, res: Response, payload: ActionPayload) {
  try {
    if (payload.a === "wise_ignore") {
      await ignoreWisePayment(payload.w!);
      return send(res, 200, "Done", notice("ok", "Done: the transfer is marked as not an order payment."));
    }
    const reference = field(req, "orderReference", 32).toUpperCase();
    if (reference.length < 4) throw new WiseReviewError("Enter the order reference.");
    await approveWisePayment(payload.w!, reference);
    const order = await getOrderRequestByReference(reference);
    send(res, 200, `Done · ${reference}`, notice("ok", `Done: payment confirmed for ${reference}.`) + (order ? nextSteps(order) + (await orderSummary(order)) : ""));
  } catch (error) {
    const message = error instanceof WiseReviewError ? error.message : "Something went wrong. Try again or use the admin.";
    if (!(error instanceof WiseReviewError)) console.error("[EmailAction]", payload.a, error);
    send(res, 400, "Not done", notice("err", message));
  }
}

export function registerEmailActionRoutes(app: Express) {
  const handle = async (req: Request, res: Response) => {
    const token = typeof req.query.t === "string" ? req.query.t : "";
    const payload = token ? readActionToken(token) : null;
    if (!payload) {
      return send(res, 403, "Link expired", notice("err", "This link is invalid or has expired. Open the order in the admin instead."));
    }
    const isWise = payload.a === "wise_approve" || payload.a === "wise_ignore";
    try {
      if (req.method === "POST") {
        await (isWise ? runWiseAction(req, res, payload) : runOrderAction(req, res, token, payload));
      } else {
        await (isWise ? showWiseAction(res, token, payload) : showOrderAction(res, token, payload));
      }
    } catch (error) {
      console.error("[EmailAction] failed:", error);
      send(res, 500, "Error", notice("err", "Something went wrong. Try again in a minute."));
    }
  };
  app.get(EMAIL_ACTION_PATH, handle);
  app.post(EMAIL_ACTION_PATH, handle);
}
