import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { orderRequests } from "../../../drizzle/schema";
import { DEFAULT_PAYMENT_WINDOW_HOURS, PAYMENT_WINDOWS } from "../../../shared/orderPayments";
import { getDb } from "../../db";
import { notifyCustomerOrderPaid } from "../notifications/customerEmails";

/**
 * Columns written when an order's payment is confirmed. `status` "contacted" is kept for the
 * tracking page and older code paths: it means "paid, being prepared".
 */
export function paidFields(at = new Date()) {
  return { status: "contacted" as const, contactedAt: at, paymentStatus: "paid" as const, paidAt: at };
}

const EXPIRY_CHECK_EVERY_MS = 10 * 60 * 1000;

/**
 * Marks pending orders past their payment window as expired. They keep `status` "new", so a
 * payment that still arrives late (a slow bank transfer, a delayed webhook) settles them normally.
 */
export async function expireUnpaidOrders(now = new Date()): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  let expired = 0;
  const knownPrefixes = PAYMENT_WINDOWS.map(window => window.prefix);

  for (const window of PAYMENT_WINDOWS) {
    const rows = await db
      .update(orderRequests)
      .set({ paymentStatus: "expired" })
      .where(
        and(
          eq(orderRequests.paymentStatus, "pending"),
          sql`${orderRequests.reference} LIKE ${`${window.prefix}%`}`,
          lte(orderRequests.createdAt, new Date(now.getTime() - window.hours * 3_600_000))
        )
      )
      .returning({ id: orderRequests.id });
    expired += rows.length;
  }

  const rest = await db
    .update(orderRequests)
    .set({ paymentStatus: "expired" })
    .where(
      and(
        eq(orderRequests.paymentStatus, "pending"),
        ...knownPrefixes.map(prefix => sql`${orderRequests.reference} NOT LIKE ${`${prefix}%`}`),
        lte(orderRequests.createdAt, new Date(now.getTime() - DEFAULT_PAYMENT_WINDOW_HOURS * 3_600_000))
      )
    )
    .returning({ id: orderRequests.id });
  return expired + rest.length;
}

/** Expires overdue unpaid orders shortly after start-up and every few minutes after that. */
export function startPaymentExpiry() {
  const run = () =>
    expireUnpaidOrders()
      .then(count => count > 0 && console.log(`[Orders] ${count} unpaid order(s) expired.`))
      .catch(error => console.warn("[Orders] Expiry check failed:", error instanceof Error ? error.message : error));
  setTimeout(run, 30 * 1000).unref();
  setInterval(run, EXPIRY_CHECK_EVERY_MS).unref();
}

export class OrderPaymentError extends Error {}

/** The admin confirms a payment received outside the automatic checks (e.g. an order request). */
export async function markOrderPaidByAdmin(id: number) {
  const db = await getDb();
  if (!db) throw new OrderPaymentError("The database is not available.");
  const [updated] = await db
    .update(orderRequests)
    .set(paidFields())
    .where(and(eq(orderRequests.id, id), inArray(orderRequests.paymentStatus, ["pending", "expired", "cancelled"])))
    .returning();
  if (!updated) throw new OrderPaymentError("This order is already paid or does not exist.");
  void notifyCustomerOrderPaid(updated.reference);
  return updated;
}

/** The admin cancels an unpaid order. Payments arriving later are no longer matched to it automatically. */
export async function cancelOrder(id: number) {
  const db = await getDb();
  if (!db) throw new OrderPaymentError("The database is not available.");
  const [updated] = await db
    .update(orderRequests)
    .set({ paymentStatus: "cancelled", status: "closed" })
    .where(and(eq(orderRequests.id, id), inArray(orderRequests.paymentStatus, ["pending", "expired"])))
    .returning();
  if (!updated) throw new OrderPaymentError("Only unpaid orders can be cancelled.");
  return updated;
}
