import { and, desc, eq, gte, inArray, like, sql } from "drizzle-orm";
import { orderRequests, wisePayments, type WisePayment } from "../../../drizzle/schema";
import { ENV } from "../../_core/env";
import { getDb, getOrderRequestByReference } from "../../db";
import { notifyOrderPaid } from "../notifications/orderNotifications";
import { notifyOwnerWiseReview } from "../notifications/ownerEmails";
import { paidFields } from "../orders/orderPayments";
import { fetchWiseCredits, isWiseConfigured, type WiseCredit } from "./wise";
import { decideWiseMatch, findWiseOrderCode, readWiseOrderAmount, WISE_REFERENCE_PREFIX, type WiseOrder } from "./wiseMatching";

const DEFAULT_LOOKBACK_MS = 14 * 24 * 60 * 60 * 1000;
const PENDING_ORDER_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

type OrderRow = { reference: string; status: "new" | "contacted" | "closed"; notes: string | null; createdAt: Date };

function toWiseOrder(row: OrderRow): WiseOrder | null {
  const amount = readWiseOrderAmount(row.notes);
  return amount ? { reference: row.reference, status: row.status, createdAt: row.createdAt, ...amount } : null;
}

/** Unpaid Wise orders from the last 30 days, with the amount each one expects. */
export async function loadPendingWiseOrders(): Promise<WiseOrder[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({ reference: orderRequests.reference, status: orderRequests.status, notes: orderRequests.notes, createdAt: orderRequests.createdAt })
    .from(orderRequests)
    .where(
      and(
        like(orderRequests.reference, `${WISE_REFERENCE_PREFIX}%`),
        eq(orderRequests.status, "new"),
        gte(orderRequests.createdAt, new Date(Date.now() - PENDING_ORDER_WINDOW_MS))
      )
    );
  return rows.map(toWiseOrder).filter((order): order is WiseOrder => order !== null);
}

async function loadWiseOrder(reference: string): Promise<WiseOrder | null> {
  const row = await getOrderRequestByReference(reference);
  return row ? toWiseOrder(row) : null;
}

/** Marks an unpaid order paid (status "contacted") and notes which Wise payment settled it. */
async function markOrderPaid(orderReference: string, payment: Pick<WisePayment, "wiseReference" | "amount" | "currency">) {
  const db = await getDb();
  if (!db) return false;
  const line = `Wise payment received: ${payment.amount} ${payment.currency} (${payment.wiseReference}).`;
  const updated = await db
    .update(orderRequests)
    .set({
      ...paidFields(),
      notes: sql`coalesce(${orderRequests.notes} || E'\n', '') || ${line}`,
    })
    .where(and(eq(orderRequests.reference, orderReference), eq(orderRequests.status, "new")))
    .returning({ id: orderRequests.id });
  if (updated.length === 0) return false;
  notifyOrderPaid(orderReference, `Wise: ${payment.amount} ${payment.currency} received (${payment.wiseReference}).`);
  return true;
}

export type WiseSyncResult = { checked: number; imported: number; matched: number; needsReview: number };

let running: Promise<WiseSyncResult> | null = null;

/**
 * Reads new incoming payments from Wise, stores each one once and settles the orders it can match
 * with certainty. Safe to call repeatedly: a payment already stored is skipped.
 */
export function syncWisePayments(): Promise<WiseSyncResult> {
  running ??= runSync().finally(() => {
    running = null;
  });
  return running;
}

async function runSync(): Promise<WiseSyncResult> {
  const result: WiseSyncResult = { checked: 0, imported: 0, matched: 0, needsReview: 0 };
  const db = await getDb();
  if (!db || !isWiseConfigured()) return result;

  const lookback = new Date(Date.now() - DEFAULT_LOOKBACK_MS);
  const since = ENV.wiseSyncSince && ENV.wiseSyncSince > lookback ? ENV.wiseSyncSince : lookback;
  const credits = (await fetchWiseCredits(since)).sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  result.checked = credits.length;
  if (credits.length === 0) return result;

  const known = await db
    .select({ wiseReference: wisePayments.wiseReference })
    .from(wisePayments)
    .where(inArray(wisePayments.wiseReference, credits.map(credit => credit.wiseReference)));
  const knownReferences = new Set(known.map(row => row.wiseReference));

  for (const credit of credits) {
    if (knownReferences.has(credit.wiseReference)) continue;
    // Re-read the unpaid orders for every credit: the previous one may have just settled an order.
    const outcome = await importCredit(credit, await loadPendingWiseOrders());
    if (!outcome) continue;
    result.imported++;
    if (outcome === "matched") result.matched++;
    if (outcome === "suggested" || outcome === "review") result.needsReview++;
  }
  return result;
}

async function importCredit(credit: WiseCredit, pendingOrders: WiseOrder[]) {
  const db = await getDb();
  if (!db) return null;
  const code = findWiseOrderCode(credit.paymentReference, credit.description);
  const decision = decideWiseMatch(credit, code ? await loadWiseOrder(code) : null, pendingOrders, code);

  const [inserted] = await db
    .insert(wisePayments)
    .values({
      wiseReference: credit.wiseReference,
      currency: credit.currency,
      amount: credit.amount.toFixed(2),
      senderName: credit.senderName,
      paymentReference: credit.paymentReference,
      description: credit.description,
      receivedAt: credit.receivedAt,
      status: decision.status,
      orderReference: decision.orderReference,
      note: decision.note,
      resolvedAt: decision.status === "matched" ? new Date() : null,
    })
    .onConflictDoNothing({ target: wisePayments.wiseReference })
    .returning();
  if (!inserted) return null;
  if (decision.status === "suggested" || decision.status === "review") notifyOwnerWiseReview(inserted);

  if (decision.status === "matched" && decision.orderReference) {
    const paid = await markOrderPaid(decision.orderReference, inserted);
    if (!paid) {
      // The order changed in the meantime (e.g. an admin marked it): leave the payment for review.
      await db
        .update(wisePayments)
        .set({ status: "review", note: "Order was no longer unpaid when this payment arrived.", resolvedAt: null })
        .where(eq(wisePayments.id, inserted.id));
      return "review" as const;
    }
    console.log(`[Wise] ${credit.wiseReference} settled ${decision.orderReference}.`);
  }
  return decision.status;
}

// -------------------------------------------------------------
// Admin review
// -------------------------------------------------------------

export type WisePaymentFilter = "open" | "matched" | "ignored";

const FILTER_STATUSES: Record<WisePaymentFilter, WisePayment["status"][]> = {
  open: ["suggested", "review"],
  matched: ["matched"],
  ignored: ["ignored"],
};

export async function listWisePayments(filter: WisePaymentFilter) {
  const db = await getDb();
  if (!db) return { payments: [] as WisePayment[], openCount: 0 };
  const [payments, [open]] = await Promise.all([
    db
      .select()
      .from(wisePayments)
      .where(inArray(wisePayments.status, FILTER_STATUSES[filter]))
      .orderBy(desc(wisePayments.receivedAt))
      .limit(100),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(wisePayments)
      .where(inArray(wisePayments.status, FILTER_STATUSES.open)),
  ]);
  return { payments, openCount: open?.count ?? 0 };
}

export class WiseReviewError extends Error {}

/** An admin confirms that a payment belongs to an order: the order is marked paid. */
export async function approveWisePayment(id: number, orderReference: string) {
  const db = await getDb();
  if (!db) throw new WiseReviewError("The database is not available.");
  const [payment] = await db.select().from(wisePayments).where(eq(wisePayments.id, id)).limit(1);
  if (!payment) throw new WiseReviewError("Payment not found.");
  if (payment.status === "matched") throw new WiseReviewError("This payment is already linked to an order.");

  const order = await getOrderRequestByReference(orderReference);
  if (!order) throw new WiseReviewError(`Order ${orderReference} not found.`);
  // An order that is already paid can still take the payment (e.g. a second instalment), without changing its status.
  if (order.status === "new") await markOrderPaid(order.reference, payment);

  await db
    .update(wisePayments)
    .set({ status: "matched", orderReference: order.reference, resolvedAt: new Date() })
    .where(eq(wisePayments.id, id));
}

/** An admin decides the payment is not for the shop (or was handled outside the site). */
export async function ignoreWisePayment(id: number) {
  const db = await getDb();
  if (!db) throw new WiseReviewError("The database is not available.");
  await db.update(wisePayments).set({ status: "ignored", resolvedAt: new Date() }).where(eq(wisePayments.id, id));
}

// -------------------------------------------------------------
// Background check
// -------------------------------------------------------------

/** Checks Wise for new payments every few minutes while the server runs (long-running hosts only). */
export function startWisePaymentSync() {
  if (!isWiseConfigured() || ENV.wiseEnv !== "production" || ENV.wiseSyncMinutes === 0) return;
  const run = () =>
    syncWisePayments()
      .then(result => {
        if (result.imported > 0) console.log("[Wise] Payment check:", result);
      })
      .catch(error => console.warn("[Wise] Payment check failed:", error instanceof Error ? error.message : error));
  setTimeout(run, 30 * 1000).unref();
  setInterval(run, ENV.wiseSyncMinutes * 60 * 1000).unref();
  console.log(`[Wise] Checking for incoming payments every ${ENV.wiseSyncMinutes} minutes.`);
}
