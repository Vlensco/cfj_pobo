import { and, count, desc, eq, gte, ilike, inArray, isNull, like, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { InsertOrderRequest, orderRequests } from "../../drizzle/schema";
import { SHIPPED_STAGES, type OrderView } from "../../shared/orderPayments";
import { calculatePercentChange, getComparisonWindows } from "../modules/orders/adminMetrics";
import { OrderRequestStatus } from "../modules/orders/adminOrders";
import { getOverdueCutoff, rankRequestedProducts } from "../modules/followUp/followUpMonitoring";
import { getDb } from "./client";

type OrderQuery = {
  view?: OrderView;
  search?: string;
  productId?: string;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
};
type OrderScope = Omit<OrderQuery, "page" | "pageSize" | "view"> & { view?: OrderView | SummaryView };
type SummaryScope = Omit<OrderScope, "view">;
type Totals = { count: number; amount: number };
type ComparisonTotals = Totals & { change: number | null };

/** The views counted in the summary cards at the top of the admin. */
/** "lost": expired or cancelled, orders that will not be paid. */
const SUMMARY_VIEWS = ["pending", "paid", "to_ship", "lost"] as const;
type SummaryView = (typeof SUMMARY_VIEWS)[number];

// -------------------------------------------------------------
// Order requests (admin dashboard)
// -------------------------------------------------------------

function dateStart(date: string) {
  return new Date(`${date}T00:00:00.000+07:00`);
}
function dateEnd(date: string) {
  return new Date(`${date}T23:59:59.999+07:00`);
}

const notShipped = () =>
  or(isNull(orderRequests.fulfillmentStage), notInArray(orderRequests.fulfillmentStage, [...SHIPPED_STAGES]));

function viewCondition(view: OrderView | SummaryView | undefined): SQL | undefined {
  switch (view) {
    case "pending":
    case "paid":
    case "expired":
    case "cancelled":
      return eq(orderRequests.paymentStatus, view);
    case "lost":
      return inArray(orderRequests.paymentStatus, ["expired", "cancelled"]);
    case "to_ship":
      return and(eq(orderRequests.paymentStatus, "paid"), notShipped());
    case "shipped":
      return and(eq(orderRequests.paymentStatus, "paid"), inArray(orderRequests.fulfillmentStage, [...SHIPPED_STAGES]));
    default:
      return undefined;
  }
}

function buildOrderConditions({ view, search, productId, startDate, endDate }: OrderScope) {
  const conditions: Array<SQL | undefined> = [
    viewCondition(view),
    gte(orderRequests.createdAt, dateStart(startDate)),
    lte(orderRequests.createdAt, dateEnd(endDate)),
  ];
  const keyword = search?.trim();
  if (keyword) {
    const pattern = `%${keyword}%`;
    conditions.push(
      or(ilike(orderRequests.customerName, pattern), ilike(orderRequests.reference, pattern), ilike(orderRequests.email, pattern))
    );
  }
  if (productId) {
    conditions.push(like(orderRequests.items, `%"productId":"${productId}"%`));
  }
  return and(...conditions);
}

async function scopedTotals(view: SummaryView, scope: SummaryScope): Promise<Totals | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select({ total: count(), amount: sql<number>`COALESCE(SUM(${orderRequests.subtotal}), 0)` })
    .from(orderRequests)
    .where(buildOrderConditions({ ...scope, view }));
  return { count: Number(result[0]?.total ?? 0), amount: Number(result[0]?.amount ?? 0) };
}

async function getOrderSummary(scope: SummaryScope): Promise<Record<SummaryView, Totals> | null> {
  const totals = await Promise.all(SUMMARY_VIEWS.map(view => scopedTotals(view, scope)));
  if (totals.some(value => !value)) return null;
  return Object.fromEntries(SUMMARY_VIEWS.map((view, index) => [view, totals[index]!])) as Record<SummaryView, Totals>;
}

async function getOrderRequestTrend(scope: OrderScope) {
  const db = await getDb();
  if (!db) return null;
  const day = sql<string>`TO_CHAR(${orderRequests.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;
  const rows = await db
    .select({ day, total: count() })
    .from(orderRequests)
    .where(buildOrderConditions(scope))
    .groupBy(day)
    .orderBy(day)
    .limit(400);
  return rows.map(row => ({ day: row.day, total: Number(row.total) }));
}

async function getSummaryWithComparison(scope: SummaryScope) {
  const periods = getComparisonWindows(scope.startDate, scope.endDate);
  const [current, previous] = await Promise.all([
    getOrderSummary(scope),
    getOrderSummary({ ...scope, startDate: periods.previous.startDate, endDate: periods.previous.endDate }),
  ]);
  if (!current || !previous) return null;
  const withChange = (view: SummaryView): ComparisonTotals => ({
    ...current[view],
    change: calculatePercentChange(current[view].count, previous[view].count),
  });
  return {
    pending: withChange("pending"),
    paid: withChange("paid"),
    to_ship: withChange("to_ship"),
    lost: withChange("lost"),
    comparisonLabel: periods.previous.label,
  };
}

/** Paid orders not yet shipped a day after payment, across all dates. */
export async function countOverdueOrderRequests() {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select({ total: count() })
    .from(orderRequests)
    .where(and(viewCondition("to_ship"), lte(orderRequests.paidAt, getOverdueCutoff())));
  return Number(result[0]?.total ?? 0);
}

async function getProductPopularity(scope: OrderScope) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select({ items: orderRequests.items })
    .from(orderRequests)
    .where(buildOrderConditions(scope))
    .orderBy(desc(orderRequests.createdAt))
    .limit(1000);
  return rankRequestedProducts(rows.map(row => row.items));
}

export async function listOrderRequests({ view, search, productId, startDate, endDate, page, pageSize }: OrderQuery) {
  const db = await getDb();
  if (!db) return null;
  const summaryScope = { search, productId, startDate, endDate };
  const scope = { ...summaryScope, view };
  const conditions = buildOrderConditions(scope);
  const rows = await db
    .select()
    .from(orderRequests)
    .where(conditions)
    .orderBy(desc(orderRequests.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const counts = await db.select({ total: count() }).from(orderRequests).where(conditions);
  const [summary, trend, overdueCount, topProducts] = await Promise.all([
    getSummaryWithComparison(summaryScope),
    getOrderRequestTrend(scope),
    countOverdueOrderRequests(),
    getProductPopularity(scope),
  ]);
  if (!summary || !trend || overdueCount === null || !topProducts) return null;
  const total = Number(counts[0]?.total ?? 0);
  return {
    orders: rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    summary,
    trend,
    overdueCount,
    topProducts,
  };
}

export async function exportOrderRequests(scope: OrderScope) {
  const db = await getDb();
  if (!db) return null;
  return db
    .select()
    .from(orderRequests)
    .where(buildOrderConditions(scope))
    .orderBy(desc(orderRequests.createdAt))
    .limit(1000);
}

export type UpdateOrderRequestInput = {
  status?: OrderRequestStatus;
  fulfillmentStage?: string;
  courierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
};

/**
 * `status` follows the payment and the shipping stage; it is never set by hand. Payment checks
 * treat `status` "new" as unpaid, so a paid order must never go back to "new", and an unpaid
 * order keeps its status until a payment (or the admin's Mark paid / Cancel) changes it.
 */
function statusForUpdate(paymentStatus: string, input: UpdateOrderRequestInput): OrderRequestStatus | undefined {
  if (paymentStatus !== "paid") return undefined;
  if (input.fulfillmentStage !== undefined) {
    return (SHIPPED_STAGES as readonly string[]).includes(input.fulfillmentStage) ? "closed" : "contacted";
  }
  return input.status === "new" ? "contacted" : input.status;
}

export async function updateOrderRequestStatus(id: number, statusOrInput: OrderRequestStatus | UpdateOrderRequestInput) {
  const db = await getDb();
  if (!db) return null;

  const requested: UpdateOrderRequestInput = typeof statusOrInput === "string" ? { status: statusOrInput } : statusOrInput;
  const [current] = await db
    .select({ paymentStatus: orderRequests.paymentStatus })
    .from(orderRequests)
    .where(eq(orderRequests.id, id))
    .limit(1);
  if (!current) return null;
  const input = { ...requested, status: statusForUpdate(current.paymentStatus, requested) };

  const statusFields: Partial<InsertOrderRequest> = {};
  if (input.status) {
    statusFields.status = input.status;
    if (input.status === "contacted") statusFields.contactedAt = new Date();
  }

  const shippingFields: Partial<InsertOrderRequest> = {};
  if (input.fulfillmentStage !== undefined) shippingFields.fulfillmentStage = input.fulfillmentStage;
  if (input.courierName !== undefined) shippingFields.courierName = input.courierName;
  if (input.trackingNumber !== undefined) shippingFields.trackingNumber = input.trackingNumber;
  if (input.trackingUrl !== undefined) shippingFields.trackingUrl = input.trackingUrl;

  const updateFields = { ...statusFields, ...shippingFields };
  if (Object.keys(updateFields).length > 0) {
    try {
      await db.update(orderRequests).set(updateFields).where(eq(orderRequests.id, id));
    } catch (error) {
      // Databases that have not run the shipping-columns migration yet can
      // still record the status change.
      console.warn("[Database] Shipping update failed, retrying with status only:", error);
      if (Object.keys(statusFields).length === 0) throw error;
      await db.update(orderRequests).set(statusFields).where(eq(orderRequests.id, id));
    }
  }

  const result = await db.select().from(orderRequests).where(eq(orderRequests.id, id)).limit(1);
  return result[0] ?? null;
}

/**
 * Looks up one order request by its exact reference (case-insensitive).
 * The reference is the only thing protecting a customer's contact details on
 * the public tracking page, so partial matches are never allowed.
 */
export async function getOrderRequestByReference(reference: string) {
  const db = await getDb();
  if (!db) return null;
  const cleaned = reference.trim().toUpperCase();
  if (!cleaned) return null;
  const rows = await db
    .select()
    .from(orderRequests)
    .where(sql`UPPER(${orderRequests.reference}) = ${cleaned}`)
    .limit(1);
  return rows[0] ?? null;
}

/** One order request by its id. */
export async function getOrderRequestById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(orderRequests).where(eq(orderRequests.id, id)).limit(1);
  return rows[0] ?? null;
}
