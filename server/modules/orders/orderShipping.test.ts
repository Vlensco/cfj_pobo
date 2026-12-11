import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getOrderRequestById: vi.fn(),
  updateOrderRequestStatus: vi.fn(),
  notifyCustomerOrderShipped: vi.fn(),
}));
vi.mock("../../db", () => ({
  getOrderRequestById: mocks.getOrderRequestById,
  updateOrderRequestStatus: mocks.updateOrderRequestStatus,
}));
vi.mock("../notifications/customerEmails", () => ({ notifyCustomerOrderShipped: mocks.notifyCustomerOrderShipped }));

import { OrderShippingError, resendShippingEmail, shouldNotifyShipped, updateOrderShipping } from "./orderShipping";

const packing = { id: 7, reference: "TR-MT-ABC", fulfillmentStage: "in_packaging", courierName: null, trackingNumber: null, trackingUrl: null };
const shipped = { ...packing, fulfillmentStage: "dispatched", courierName: "JNE Express", trackingNumber: "JP123", trackingUrl: "https://www.jne.co.id/tracking" };

describe("order shipping", () => {
  beforeEach(() => vi.clearAllMocks());

  it("emails only when an order ships with a resi, or its resi changes", () => {
    expect(shouldNotifyShipped(packing, shipped)).toBe(true);
    expect(shouldNotifyShipped(shipped, shipped)).toBe(false);
    expect(shouldNotifyShipped(shipped, { ...shipped, trackingNumber: "JP999" })).toBe(true);
    expect(shouldNotifyShipped(packing, { ...shipped, trackingNumber: "  " })).toBe(false);
    expect(shouldNotifyShipped(shipped, { ...shipped, fulfillmentStage: "delivered" })).toBe(false);
  });

  it("saves the resi and emails the customer once shipped", async () => {
    mocks.getOrderRequestById.mockResolvedValueOnce(packing);
    mocks.updateOrderRequestStatus.mockResolvedValueOnce(shipped);
    mocks.notifyCustomerOrderShipped.mockResolvedValueOnce("sent");
    const result = await updateOrderShipping(7, { fulfillmentStage: "dispatched", courierName: "JNE Express", trackingNumber: "JP123" });
    expect(mocks.notifyCustomerOrderShipped).toHaveBeenCalledWith(shipped);
    expect(result?.shippingEmail).toBe("sent");
  });

  it("reports no email when saving an already shipped order unchanged", async () => {
    mocks.getOrderRequestById.mockResolvedValueOnce(shipped);
    mocks.updateOrderRequestStatus.mockResolvedValueOnce(shipped);
    const result = await updateOrderShipping(7, { fulfillmentStage: "dispatched", courierName: "JNE Express", trackingNumber: "JP123" });
    expect(mocks.notifyCustomerOrderShipped).not.toHaveBeenCalled();
    expect(result?.shippingEmail).toBeNull();
  });

  it("resends the shipping email only for an order shipped with a resi", async () => {
    mocks.getOrderRequestById.mockResolvedValueOnce(shipped);
    mocks.notifyCustomerOrderShipped.mockResolvedValueOnce("sent");
    await expect(resendShippingEmail(7)).resolves.toBe("sent");
    expect(mocks.notifyCustomerOrderShipped).toHaveBeenCalledWith(shipped);

    mocks.getOrderRequestById.mockResolvedValueOnce(packing);
    await expect(resendShippingEmail(7)).rejects.toBeInstanceOf(OrderShippingError);
  });

  it("refuses to mark an order shipped without a resi", async () => {
    mocks.getOrderRequestById.mockResolvedValueOnce(packing);
    await expect(updateOrderShipping(7, { fulfillmentStage: "dispatched", trackingNumber: "" })).rejects.toBeInstanceOf(OrderShippingError);
    expect(mocks.updateOrderRequestStatus).not.toHaveBeenCalled();
    expect(mocks.notifyCustomerOrderShipped).not.toHaveBeenCalled();
  });

  it("does not email for other stage changes", async () => {
    mocks.getOrderRequestById.mockResolvedValueOnce({ ...packing, fulfillmentStage: "placed" });
    mocks.updateOrderRequestStatus.mockResolvedValueOnce(packing);
    await updateOrderShipping(7, { fulfillmentStage: "in_packaging" });
    expect(mocks.notifyCustomerOrderShipped).not.toHaveBeenCalled();
  });
});
