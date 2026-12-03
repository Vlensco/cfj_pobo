import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  listOrderRequests: vi.fn(),
  updateOrderRequestStatus: vi.fn(),
  exportOrderRequests: vi.fn(),
  getOrderRequestById: vi.fn(async (id: number) => (id === 1 ? { id: 1, fulfillmentStage: "placed", trackingNumber: null } : null)),
}));
vi.mock("../db", () => ({
  listOrderRequests: mocks.listOrderRequests,
  updateOrderRequestStatus: mocks.updateOrderRequestStatus,
  exportOrderRequests: mocks.exportOrderRequests,
  getOrderRequestById: mocks.getOrderRequestById,
}));
vi.mock("../modules/notifications/customerEmails", () => ({ notifyCustomerOrderShipped: vi.fn() }));
import { adminOrderRouter } from "./adminOrders";

const adminContext = {
  user: {
    id: 1,
    openId: "admin",
    name: "Admin",
    email: "admin@example.com",
    loginMethod: "manus",
    role: "admin",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  },
} as any;
describe("admin order procedures", () => {
  it("lists the requested view and product filters with the selected date window", async () => {
    const order = {
      id: 1,
      reference: "TR-ONE",
      items: JSON.stringify([{ productId: "junction-ls", name: "Junction Long Sleeve", quantity: 1, color: "Ink", size: "M" }]),
    };
    const page = { orders: [order], total: 1, page: 1, pageSize: 10, totalPages: 1 };
    mocks.listOrderRequests.mockResolvedValue(page);
    const input = {
      view: "to_ship" as const,
      productId: "junction-ls",
      startDate: "2026-08-20",
      endDate: "2026-08-26",
      page: 1,
      pageSize: 10,
    };
    const result = await adminOrderRouter.createCaller(adminContext).list(input);
    expect(mocks.listOrderRequests).toHaveBeenCalledWith(input);
    // Each order comes back with a photo slot per piece; this one has no patch or nameset.
    expect(result).toEqual({ ...page, orders: [{ ...order, pieceImages: [expect.objectContaining({ patch: null, nameset: null })] }] });
  });
  it("updates a request status and reports missing requests", async () => {
    mocks.updateOrderRequestStatus.mockResolvedValueOnce({ id: 1, status: "contacted" });
    await expect(
      adminOrderRouter.createCaller(adminContext).updateStatus({ id: 1, status: "contacted" })
    ).resolves.toMatchObject({ status: "contacted" });
    mocks.updateOrderRequestStatus.mockResolvedValueOnce(null);
    await expect(
      adminOrderRouter.createCaller(adminContext).updateStatus({ id: 2, status: "closed" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("fails clearly when the request store is unavailable", async () => {
    mocks.listOrderRequests.mockResolvedValue(null);
    await expect(
      adminOrderRouter
        .createCaller(adminContext)
        .list({ startDate: "2026-08-20", endDate: "2026-08-26", page: 1, pageSize: 10 })
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
  it("rejects an end date before the start date", async () => {
    await expect(
      adminOrderRouter
        .createCaller(adminContext)
        .list({
          startDate: "2026-08-26",
          endDate: "2026-08-20",
          page: 1,
          pageSize: 10,
        })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
