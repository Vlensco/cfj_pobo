import { and, eq, gte, like } from "drizzle-orm";
import { orderRequests } from "../../../drizzle/schema";
import { getDb } from "../../db";
import { getTransactionStatus, isMidtransConfigured } from "./midtrans";
import { applyMidtransStatus, MIDTRANS_REFERENCE_PREFIX } from "./midtransOrders";

/** Snap payments expire after a day; checking three days back also catches late settlements. */
const PENDING_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * Asks Midtrans about every unpaid Midtrans order from the last few days and marks the paid ones.
 * A safety net for when the notification URL is missing or a notification is lost.
 */
export async function syncMidtransPayments(): Promise<{ checked: number; paid: number }> {
  const db = await getDb();
  if (!db || !isMidtransConfigured()) return { checked: 0, paid: 0 };

  const pending = await db
    .select({ reference: orderRequests.reference })
    .from(orderRequests)
    .where(
      and(
        like(orderRequests.reference, `${MIDTRANS_REFERENCE_PREFIX}%`),
        eq(orderRequests.status, "new"),
        gte(orderRequests.createdAt, new Date(Date.now() - PENDING_WINDOW_MS))
      )
    );

  let paid = 0;
  for (const { reference } of pending) {
    try {
      const status = await getTransactionStatus(reference);
      if (status && (await applyMidtransStatus(status)) === "paid") {
        paid++;
        console.log(`[Midtrans] ${reference} confirmed by the background check.`);
      }
    } catch (error) {
      console.warn(`[Midtrans] Status check for ${reference} failed:`, error instanceof Error ? error.message : error);
    }
  }
  return { checked: pending.length, paid };
}

/** Runs the check every few minutes while the server runs (long-running hosts only). */
export function startMidtransPaymentSync() {
  if (!isMidtransConfigured()) return;
  const run = () => syncMidtransPayments().catch(error => console.warn("[Midtrans] Background check failed:", error));
  setTimeout(run, 45 * 1000).unref();
  setInterval(run, CHECK_EVERY_MS).unref();
}
