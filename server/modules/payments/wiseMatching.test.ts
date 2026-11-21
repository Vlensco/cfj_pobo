import { describe, expect, it } from "vitest";
import { paymentMethodsForCountry } from "../../../shared/payments";
import { assertPaymentMethodAllowed } from "./paymentAccess";
import { decideWiseMatch, findWiseOrderCode, makeAmountUnique, readWiseOrderAmount, type WiseOrder } from "./wiseMatching";

const order = (overrides: Partial<WiseOrder> = {}): WiseOrder => ({
  reference: "TR-WS-DSO5JMMD",
  status: "new",
  amount: 35.37,
  currency: "USD",
  createdAt: new Date("2026-11-20T10:00:00Z"),
  ...overrides,
});
const credit = (overrides: Partial<Parameters<typeof decideWiseMatch>[0]> = {}) => ({
  amount: 35.37,
  currency: "USD",
  paymentReference: "TR-WS-DSO5JMMD",
  description: null,
  receivedAt: new Date("2026-11-21T08:00:00Z"),
  ...overrides,
});

describe("order code detection", () => {
  it("finds the code however the sender typed it", () => {
    expect(findWiseOrderCode("TR-WS-DSO5JMMD")).toBe("TR-WS-DSO5JMMD");
    expect(findWiseOrderCode("payment tr ws dso5jmmd thanks")).toBe("TR-WS-DSO5JMMD");
    expect(findWiseOrderCode("TRWSDSO5JMMD")).toBe("TR-WS-DSO5JMMD");
    expect(findWiseOrderCode("", "Received money from A with reference TR-WS-ABCD1234")).toBe("TR-WS-ABCD1234");
    expect(findWiseOrderCode("West Ham", "NOREF", null)).toBeNull();
  });

  it("reads the expected amount from the order notes", () => {
    expect(readWiseOrderAmount("Payment: Wise\nWise transfer amount: 35.37 USD\nRate: 1")).toEqual({ amount: 35.37, currency: "USD" });
    expect(readWiseOrderAmount("no amount")).toBeNull();
  });
});

describe("Wise payment matching", () => {
  it("settles an order when the code and the full amount arrive", () => {
    expect(decideWiseMatch(credit(), order(), [order()])).toEqual({ status: "matched", orderReference: "TR-WS-DSO5JMMD", note: null });
    expect(decideWiseMatch(credit({ amount: 36 }), order(), [])).toMatchObject({ status: "matched", note: "Overpaid by 0.63 USD." });
  });

  it("sends coded payments with a problem to review instead of settling them", () => {
    expect(decideWiseMatch(credit({ amount: 30 }), order(), [])).toMatchObject({ status: "review", note: expect.stringMatching(/^Underpaid/) });
    expect(decideWiseMatch(credit(), order({ status: "contacted" }), [])).toMatchObject({ status: "review", note: expect.stringMatching(/already paid/) });
    expect(decideWiseMatch(credit({ currency: "EUR" }), order(), [])).toMatchObject({ status: "review" });
    expect(decideWiseMatch(credit(), null, [])).toMatchObject({ status: "review", orderReference: null });
  });

  it("only suggests an order from the amount when exactly one unpaid order expects it", () => {
    const noCode = credit({ paymentReference: "invoice", description: "Received money from Jane" });
    expect(decideWiseMatch(noCode, null, [order(), order({ reference: "TR-WS-OTHER001", amount: 12.5 })])).toMatchObject({
      status: "suggested",
      orderReference: "TR-WS-DSO5JMMD",
    });
    expect(decideWiseMatch(noCode, null, [order(), order({ reference: "TR-WS-OTHER001" })])).toMatchObject({
      status: "review",
      orderReference: null,
    });
    // Orders created after the money arrived, or more than a week before, are not candidates.
    expect(decideWiseMatch(noCode, null, [order({ createdAt: new Date("2026-11-22T00:00:00Z") })]).status).toBe("ignored");
    expect(decideWiseMatch(noCode, null, [order({ createdAt: new Date("2026-11-01T00:00:00Z") })]).status).toBe("ignored");
  });

  it("keeps unrelated money on the shared account out of the review queue", () => {
    expect(decideWiseMatch(credit({ paymentReference: "West Ham", amount: 38, currency: "GBP" }), null, [order()]).status).toBe("ignored");
  });
});

describe("unique Wise amounts", () => {
  it("adds cents that no other unpaid order in that currency uses", () => {
    const pending = [order({ amount: 35.01 }), order({ amount: 35.02 }), order({ amount: 35.03, currency: "EUR" })];
    expect(makeAmountUnique(35, "USD", pending, () => 0)).toBe(35.03);
    expect(makeAmountUnique(35, "EUR", pending, () => 0)).toBe(35.01);
    const amount = makeAmountUnique(35, "USD", pending);
    expect(amount).toBeGreaterThan(35);
    expect(amount).toBeLessThan(36);
    expect([35.01, 35.02]).not.toContain(amount);
  });
});

describe("payment methods by country", () => {
  it("offers Midtrans in Indonesia and Wise or crypto elsewhere", () => {
    expect(paymentMethodsForCountry("ID")).toEqual(["midtrans"]);
    expect(paymentMethodsForCountry("SG")).toEqual(["wise", "crypto"]);
    expect(paymentMethodsForCountry("ZZ")).toEqual(["wise", "crypto"]);
    expect(paymentMethodsForCountry(null)).toEqual([]);
  });

  it("refuses a method the customer's country does not allow", () => {
    expect(() => assertPaymentMethodAllowed({ country: "ID" }, "wise")).toThrow(/not available in your country/);
    expect(() => assertPaymentMethodAllowed({ country: "US" }, "midtrans")).toThrow(/not available in your country/);
    expect(() => assertPaymentMethodAllowed({ country: null }, "wise")).toThrow(/Choose your country/);
    expect(() => assertPaymentMethodAllowed({ country: "ID" }, "midtrans")).not.toThrow();
  });
});
