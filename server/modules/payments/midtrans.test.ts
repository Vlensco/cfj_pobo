import { createHash } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getOrderRequestByReference: vi.fn(),
  where: vi.fn(),
}));

vi.mock("../notifications/orderNotifications", () => ({ notifyOrderPaid: vi.fn() }));
vi.mock("../../db", () => ({
  getOrderRequestByReference: mocks.getOrderRequestByReference,
  getDb: async () => ({
    update: () => ({ set: () => ({ where: (...args: unknown[]) => ({ returning: async () => mocks.where(...args) ?? [{ id: 7 }] }) }) }),
  }),
}));

const SIGNATURE_KEY = "SB-Mid-server-signature";

const loadModules = async () => {
  vi.resetModules();
  vi.stubEnv("MIDTRANS_SERVER_KEY", "SB-Mid-server-api");
  vi.stubEnv("MIDTRANS_SIGNATURE_KEY", SIGNATURE_KEY);
  return { ...(await import("./midtrans")), ...(await import("./midtransOrders")) };
};

const sign = (orderId: string, statusCode: string, grossAmount: string) =>
  createHash("sha512").update(`${orderId}${statusCode}${grossAmount}${SIGNATURE_KEY}`).digest("hex");

beforeEach(() => {
  mocks.getOrderRequestByReference.mockReset();
  mocks.where.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("Midtrans notification signature", () => {
  it("accepts the signature Midtrans computes with the signature key and rejects anything else", async () => {
    const { verifyMidtransSignature } = await loadModules();
    const payload = { order_id: "TR-MT-ABC", status_code: "200", gross_amount: "640000.00" };
    expect(verifyMidtransSignature({ ...payload, signature_key: sign("TR-MT-ABC", "200", "640000.00") })).toBe(true);
    expect(verifyMidtransSignature({ ...payload, gross_amount: "1.00", signature_key: sign("TR-MT-ABC", "200", "640000.00") })).toBe(false);
    expect(verifyMidtransSignature({ ...payload, signature_key: "deadbeef" })).toBe(false);
    expect(verifyMidtransSignature(payload)).toBe(false);
  });
});

describe("Midtrans payment status", () => {
  it("treats settlement and fraud-accepted captures as paid", async () => {
    const { isMidtransPaid } = await loadModules();
    expect(isMidtransPaid({ transaction_status: "settlement" })).toBe(true);
    expect(isMidtransPaid({ transaction_status: "capture", fraud_status: "accept" })).toBe(true);
    expect(isMidtransPaid({ transaction_status: "capture", fraud_status: "challenge" })).toBe(false);
    expect(isMidtransPaid({ transaction_status: "pending" })).toBe(false);
    expect(isMidtransPaid({ transaction_status: "expire" })).toBe(false);
  });

  it("marks a new order paid once Midtrans settles the full amount", async () => {
    const { applyMidtransStatus } = await loadModules();
    mocks.getOrderRequestByReference.mockResolvedValue({ id: 7, status: "new", paymentStatus: "pending", subtotal: 640000 });
    await expect(
      applyMidtransStatus({ order_id: "TR-MT-ABC", transaction_status: "settlement", gross_amount: "640000.00" })
    ).resolves.toBe("paid");
    expect(mocks.where).toHaveBeenCalledTimes(1);
  });

  it("does not mark underpaid, pending, already-paid or foreign orders", async () => {
    const { applyMidtransStatus } = await loadModules();
    mocks.getOrderRequestByReference.mockResolvedValue({ id: 7, status: "new", paymentStatus: "pending", subtotal: 640000 });
    await expect(
      applyMidtransStatus({ order_id: "TR-MT-ABC", transaction_status: "settlement", gross_amount: "1000.00" })
    ).resolves.toBe("amount_mismatch");
    await expect(applyMidtransStatus({ order_id: "TR-MT-ABC", transaction_status: "pending", gross_amount: "640000.00" })).resolves.toBe(
      "pending"
    );
    await expect(applyMidtransStatus({ order_id: "TR-WS-ABC", transaction_status: "settlement" })).resolves.toBe("unknown_order");

    mocks.getOrderRequestByReference.mockResolvedValue({ id: 7, status: "contacted", paymentStatus: "paid", subtotal: 640000 });
    await expect(
      applyMidtransStatus({ order_id: "TR-MT-ABC", transaction_status: "settlement", gross_amount: "640000.00" })
    ).resolves.toBe("already_paid");

    // Cancelled by the admin: a late payment is left for a manual check.
    mocks.getOrderRequestByReference.mockResolvedValue({ id: 7, status: "closed", paymentStatus: "cancelled", subtotal: 640000 });
    await expect(
      applyMidtransStatus({ order_id: "TR-MT-ABC", transaction_status: "settlement", gross_amount: "640000.00" })
    ).resolves.toBe("pending");
    expect(mocks.where).not.toHaveBeenCalled();
  });
});
