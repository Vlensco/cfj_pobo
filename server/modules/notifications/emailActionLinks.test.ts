import { afterEach, describe, expect, it, vi } from "vitest";

const loadModule = async () => {
  vi.resetModules();
  vi.stubEnv("JWT_SECRET", "test-secret-for-email-actions");
  vi.stubEnv("APP_URL", "https://cfjersey.com");
  return import("./emailActionLinks");
};

afterEach(() => vi.unstubAllEnvs());

describe("email action links", () => {
  it("round-trips a signed token and rejects tampering or expiry", async () => {
    const { createActionToken, readActionToken } = await loadModule();
    const now = Date.UTC(2026, 10, 27);
    const token = createActionToken({ a: "pack", r: "TR-MT-ABC12345" }, now);
    expect(readActionToken(token, now)).toMatchObject({ a: "pack", r: "TR-MT-ABC12345" });

    const [body, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ a: "cancel", r: "TR-MT-ABC12345", e: 9e9 })).toString("base64url");
    expect(readActionToken(`${forged}.${signature}`, now)).toBeNull();
    expect(readActionToken(`${body}.x${signature}`, now)).toBeNull();
    expect(readActionToken(token, now + 31 * 24 * 3600 * 1000)).toBeNull();
  });

  it("offers the next steps for where an order stands", async () => {
    const { orderActions } = await loadModule();
    expect(orderActions({ reference: "R", paymentStatus: "pending", fulfillmentStage: "placed" })).toEqual(["paid", "cancel"]);
    expect(orderActions({ reference: "R", paymentStatus: "paid", fulfillmentStage: "placed" })).toEqual(["pack", "ship"]);
    expect(orderActions({ reference: "R", paymentStatus: "paid", fulfillmentStage: "in_packaging" })).toEqual(["ship"]);
    expect(orderActions({ reference: "R", paymentStatus: "paid", fulfillmentStage: "dispatched" })).toEqual(["delivered"]);
    expect(orderActions({ reference: "R", paymentStatus: "cancelled", fulfillmentStage: "placed" })).toEqual([]);
  });

  it("builds buttons that point at the action page on the shop domain", async () => {
    const { orderActionButtons } = await loadModule();
    const [first] = orderActionButtons({ reference: "TR-WS-ABC", paymentStatus: "paid", fulfillmentStage: "placed" });
    expect(first.label).toBe("Start packing");
    expect(first.href).toMatch(/^https:\/\/cfjersey\.com\/api\/email-action\?t=/);
  });
});
