import { describe, expect, it } from "vitest";
import { isOrderRequest, paymentDueAt, paymentWindowHours } from "./orderPayments";

describe("payment windows", () => {
  it("gives each payment method its own deadline", () => {
    expect(paymentWindowHours("TR-MT-ABC")).toBe(24);
    expect(paymentWindowHours("TR-CRYPTO-ABC")).toBe(24);
    expect(paymentWindowHours("TR-WS-ABC")).toBe(72);
    expect(paymentWindowHours("TR-ABC12345")).toBe(168);
  });

  it("counts the deadline from when the order was placed", () => {
    const placed = new Date("2026-11-21T10:00:00Z");
    expect(paymentDueAt({ reference: "TR-WS-ABC", createdAt: placed }).toISOString()).toBe("2026-11-24T10:00:00.000Z");
  });

  it("tells order requests apart from online checkouts", () => {
    expect(isOrderRequest("TR-ABC12345")).toBe(true);
    expect(isOrderRequest("TR-MT-ABC")).toBe(false);
    expect(isOrderRequest("TR-WS-ABC")).toBe(false);
  });
});
