import type { WiseCredit } from "./wise";

export const WISE_REFERENCE_PREFIX = "TR-WS-";
/** Written into Wise order notes at checkout: "Wise transfer amount: 35.37 USD". */
export const WISE_AMOUNT_NOTE = /^Wise transfer amount: ([\d.]+) ([A-Z]{3})$/m;
/** How long an unpaid Wise order can still be matched by its amount alone. */
const AMOUNT_MATCH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type WiseOrder = {
  reference: string;
  status: "new" | "contacted" | "closed";
  amount: number;
  currency: string;
  createdAt: Date;
};

export type MatchDecision = {
  /**
   * matched: certain, the order is marked paid. suggested: one likely order, an admin confirms.
   * review: concerns a shop order but needs a decision. ignored: not a shop payment (shared account).
   */
  status: "matched" | "suggested" | "review" | "ignored";
  orderReference: string | null;
  note: string | null;
};

const cents = (value: number) => Math.round(value * 100);
const formatAmount = (value: number, currency: string) => `${value.toFixed(2)} ${currency}`;

/**
 * Finds an order reference in what the sender typed, tolerating lost dashes, spaces and lower case
 * ("tr ws dso5jmmd", "TRWSDSO5JMMD"). Returns it in the canonical "TR-WS-XXXXXXXX" form.
 */
export function findWiseOrderCode(...texts: Array<string | null | undefined>): string | null {
  for (const text of texts) {
    const compact = (text ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const match = compact.match(/TRWS([A-Z0-9]{8})/);
    if (match) return `${WISE_REFERENCE_PREFIX}${match[1]}`;
  }
  return null;
}

/** Reads the amount and currency the customer was asked to transfer from the order notes. */
export function readWiseOrderAmount(notes: string | null | undefined): { amount: number; currency: string } | null {
  const match = notes?.match(WISE_AMOUNT_NOTE);
  return match ? { amount: Number(match[1]), currency: match[2] } : null;
}

/**
 * Decides what an incoming Wise payment belongs to. The order code is the key; the exact amount is
 * only used to suggest an order when the code is missing, never to mark one paid on its own.
 */
export function decideWiseMatch(
  credit: Pick<WiseCredit, "amount" | "currency" | "paymentReference" | "description" | "receivedAt">,
  codeOrder: WiseOrder | null,
  pendingOrders: WiseOrder[],
  code = findWiseOrderCode(credit.paymentReference, credit.description)
): MatchDecision {
  const received = formatAmount(credit.amount, credit.currency);

  if (code) {
    if (!codeOrder) return { status: "review", orderReference: null, note: `Reference ${code} does not match any order.` };
    const expected = formatAmount(codeOrder.amount, codeOrder.currency);
    if (codeOrder.status !== "new") {
      return { status: "review", orderReference: codeOrder.reference, note: `Order is already paid: possible double payment (${received}).` };
    }
    if (codeOrder.currency !== credit.currency) {
      return { status: "review", orderReference: codeOrder.reference, note: `Paid in ${credit.currency}, order expects ${expected}.` };
    }
    const difference = cents(credit.amount) - cents(codeOrder.amount);
    if (difference < 0) {
      return { status: "review", orderReference: codeOrder.reference, note: `Underpaid: received ${received}, expected ${expected}.` };
    }
    return {
      status: "matched",
      orderReference: codeOrder.reference,
      note: difference > 0 ? `Overpaid by ${formatAmount(difference / 100, credit.currency)}.` : null,
    };
  }

  const receivedAt = credit.receivedAt.getTime();
  const candidates = pendingOrders.filter(
    order =>
      order.status === "new" &&
      order.currency === credit.currency &&
      cents(order.amount) === cents(credit.amount) &&
      order.createdAt.getTime() <= receivedAt &&
      receivedAt - order.createdAt.getTime() <= AMOUNT_MATCH_WINDOW_MS
  );
  if (candidates.length === 1) {
    return { status: "suggested", orderReference: candidates[0].reference, note: `No reference; the amount ${received} matches this order only.` };
  }
  if (candidates.length > 1) {
    return { status: "review", orderReference: null, note: `No reference; ${candidates.length} unpaid orders expect ${received}.` };
  }
  // The Wise account also receives money unrelated to the shop: keep it out of the review queue.
  return { status: "ignored", orderReference: null, note: "No order reference and no unpaid order with this amount." };
}

/**
 * Adds 0.01–0.99 to a Wise amount so no two unpaid orders in the same currency expect the same
 * total. A transfer without the reference can then still be traced back to one order.
 */
export function makeAmountUnique(amount: number, currency: string, pendingOrders: WiseOrder[], random = Math.random): number {
  const taken = new Set(pendingOrders.filter(order => order.currency === currency).map(order => cents(order.amount)));
  const base = cents(amount);
  const start = 1 + Math.floor(random() * 99);
  for (let step = 0; step < 99; step++) {
    const offset = ((start - 1 + step) % 99) + 1;
    if (!taken.has(base + offset)) return (base + offset) / 100;
  }
  return amount;
}
