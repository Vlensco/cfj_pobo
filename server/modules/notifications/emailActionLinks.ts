import { createHmac } from "crypto";
import { ENV, getSessionSecret } from "../../_core/env";
import { safeEqual } from "../../_core/security";
import type { EmailButton } from "./emailLayout";

/**
 * Signed links behind the one-tap order buttons in owner emails (see emailActions.ts for the pages
 * they open). Kept free of database imports so any email module can build them.
 */

export type EmailAction = "pack" | "ship" | "delivered" | "paid" | "cancel" | "wise_approve" | "wise_ignore";

export type ActionPayload = {
  a: EmailAction;
  /** Order reference. */
  r?: string;
  /** Wise payment id. */
  w?: number;
  /** Expiry, seconds since epoch. */
  e: number;
};

const LINK_LIFETIME_S = 30 * 24 * 60 * 60;
export const EMAIL_ACTION_PATH = "/api/email-action";

export const ACTION_LABELS: Record<EmailAction, string> = {
  pack: "Start packing",
  ship: "Mark shipped + tracking",
  delivered: "Mark delivered",
  paid: "Confirm payment received",
  cancel: "Cancel order",
  wise_approve: "Confirm this payment",
  wise_ignore: "Not an order payment",
};

const sign = (body: string) => createHmac("sha256", getSessionSecret()).update(`email-action:${body}`).digest("base64url");

export function createActionToken(payload: Omit<ActionPayload, "e">, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...payload, e: Math.floor(now / 1000) + LINK_LIFETIME_S })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readActionToken(token: string, now = Date.now()): ActionPayload | null {
  const [body, signature] = token.split(".");
  if (!body || !signature || !safeEqual(signature, sign(body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ActionPayload;
    if (!payload.a || !(payload.a in ACTION_LABELS) || payload.e * 1000 < now) return null;
    return payload;
  } catch {
    return null;
  }
}

export function actionLink(payload: Omit<ActionPayload, "e">): string {
  return `${ENV.appUrl}${EMAIL_ACTION_PATH}?t=${createActionToken(payload)}`;
}

/** Signed links are only possible with a configured session secret. */
function canSign(): boolean {
  try {
    return Boolean(getSessionSecret());
  } catch {
    return false;
  }
}

type OrderState = { reference: string; paymentStatus: string; fulfillmentStage: string | null };

/** The next steps for an order, given where it stands. */
export function orderActions(order: OrderState): EmailAction[] {
  if (order.paymentStatus === "paid") {
    const stage = order.fulfillmentStage || "placed";
    if (stage === "delivered") return [];
    if (stage === "dispatched") return ["delivered"];
    if (stage === "in_packaging") return ["ship"];
    return ["pack", "ship"];
  }
  if (order.paymentStatus === "pending" || order.paymentStatus === "expired") return ["paid", "cancel"];
  return [];
}

/** Buttons for an order email; empty when links cannot be signed. */
export function orderActionButtons(order: OrderState): EmailButton[] {
  if (!canSign()) return [];
  return orderActions(order).map((action, index) => ({
    label: ACTION_LABELS[action],
    href: actionLink({ a: action, r: order.reference }),
    secondary: index > 0,
  }));
}

export function wiseActionButtons(payment: { id: number; orderReference: string | null }): EmailButton[] {
  if (!canSign()) return [];
  return [
    { label: payment.orderReference ? `Confirm for ${payment.orderReference}` : "Link to an order", href: actionLink({ a: "wise_approve", w: payment.id, r: payment.orderReference ?? undefined }) },
    { label: ACTION_LABELS.wise_ignore, href: actionLink({ a: "wise_ignore", w: payment.id }), secondary: true },
  ];
}

