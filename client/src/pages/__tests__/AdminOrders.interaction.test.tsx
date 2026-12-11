/** @vitest-environment happy-dom */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  useList: vi.fn(),
  useExport: vi.fn(),
  useUpdate: vi.fn(),
  mutate: vi.fn(),
  markPaid: vi.fn(),
  cancel: vi.fn(),
  resend: vi.fn(),
  invalidate: vi.fn(),
  refetchExport: vi.fn(),
  approve: vi.fn(),
  ignore: vi.fn(),
  wisePayments: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { role: "admin" }, loading: false, isAuthenticated: true }),
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    adminOrders: {
      list: { useQuery: mocks.useList },
      exportRows: { useQuery: mocks.useExport },
      updateStatus: { useMutation: mocks.useUpdate },
      markPaid: { useMutation: () => ({ mutate: mocks.markPaid, isPending: false }) },
      cancel: { useMutation: () => ({ mutate: mocks.cancel, isPending: false }) },
      resendShippingEmail: { useMutation: () => ({ mutate: mocks.resend, isPending: false }) },
    },
    adminWise: {
      list: { useQuery: () => ({ data: { payments: mocks.wisePayments, openCount: mocks.wisePayments.length }, isLoading: false }) },
      sync: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      approve: { useMutation: () => ({ mutate: mocks.approve, isPending: false }) },
      ignore: { useMutation: () => ({ mutate: mocks.ignore, isPending: false }) },
    },
    auth: { logout: { useMutation: () => ({ mutate: vi.fn() }) } },
    analytics: { getStats: { useQuery: () => ({ data: { totalAddToBag: 10, todayAddToBag: 3, topProducts: [] } }) } },
    useUtils: () => ({
      adminOrders: { list: { invalidate: mocks.invalidate }, exportRows: { invalidate: vi.fn() } },
      adminWise: { list: { invalidate: vi.fn() } },
      auth: { me: { invalidate: vi.fn() } },
    }),
  },
}));
vi.mock("@/const", () => ({ startLogin: vi.fn() }));
vi.mock("wouter", () => ({
  Link: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
  useLocation: () => ["/admin/orders", vi.fn()],
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const exportMocks = vi.hoisted(() => ({ downloadOrderReport: vi.fn(), downloadOrderCsv: vi.fn() }));
vi.mock("@/lib/adminExport", () => ({
  downloadOrderReport: exportMocks.downloadOrderReport,
  downloadOrderCsv: exportMocks.downloadOrderCsv,
}));
import AdminOrders from "../AdminOrders";

const orders = [
  {
    id: 1,
    reference: "TR-READY123",
    customerName: "Nadia Pratama",
    email: "nadia@example.com",
    phone: "+628123456789",
    notes: "Please contact after 5pm.",
    items:
      '[{"productId":"junction-ls","name":"Junction Long Sleeve","quantity":1,"color":"Ink","size":"M","unitAmount":1888000,"lineTotal":1888000}]',
    subtotal: 1888000,
    currency: "IDR",
    status: "new",
    paymentStatus: "pending",
    createdAt: new Date("2026-08-26"),
  },
  {
    id: 2,
    reference: "TR-CLOSED456",
    customerName: "Raka",
    email: "raka@example.com",
    phone: "+62811111111",
    notes: null,
    items: "[]",
    subtotal: 928000,
    currency: "IDR",
    status: "closed",
    paymentStatus: "paid",
    fulfillmentStage: "dispatched",
    courierName: "Singapore Post",
    trackingNumber: "LT150220727SG",
    trackingUrl: "https://www.17track.net/en",
    createdAt: new Date("2026-08-25"),
  },
];
describe("admin order dashboard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/admin/orders");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.mutate.mockReset();
    mocks.markPaid.mockReset();
    mocks.cancel.mockReset();
    mocks.resend.mockReset();
    mocks.refetchExport.mockResolvedValue({ data: orders });
    mocks.useList.mockReturnValue({
      data: {
        orders,
        total: 12,
        page: 1,
        pageSize: 10,
        totalPages: 2,
        summary: {
          pending: { count: 9, amount: 3000000, change: 20 },
          paid: { count: 2, amount: 1500000, change: -33 },
          to_ship: { count: 1, amount: 928000, change: 0 },
          lost: { count: 1, amount: 500000, change: 0 },
          comparisonLabel: "previous 30 days",
        },
        trend: [
          { day: "2026-08-25", total: 2 },
          { day: "2026-08-26", total: 2 },
        ],
        overdueCount: 3,
        topProducts: [
          { productId: "junction-ls", name: "Junction Long Sleeve", requestedQuantity: 5, requestCount: 3 },
        ],
      },
      isLoading: false,
      isError: false,
    });
    mocks.useExport.mockReturnValue({ refetch: mocks.refetchExport, isFetching: false });
    mocks.useUpdate.mockReturnValue({ mutate: mocks.mutate, isPending: false });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const lastInput = () => mocks.useList.mock.lastCall?.[0];

  it("shows payment and shipping per order, reveals details and saves the shipping stage", () => {
    render(<AdminOrders />);
    expect(screen.getByText("TR-READY123")).toBeTruthy();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Shipped").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "View TR-READY123" }));
    expect(screen.getByText("Please contact after 5pm.")).toBeTruthy();
    expect(screen.getAllByText("Junction Long Sleeve").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Shipping stage"), { target: { value: "in_packaging" } });
    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ id: 1, fulfillmentStage: "in_packaging" }));
    fireEvent.click(screen.getByRole("button", { name: /^Paid$/ }));
    expect(lastInput()).toMatchObject({ view: "paid", search: undefined, productId: undefined, page: 1, pageSize: 10 });
  });
  it("shows a distinct error state instead of an empty order list", () => {
    mocks.useList.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    render(<AdminOrders />);
    expect(screen.getByText("Orders could not be loaded.")).toBeTruthy();
  });
  it("searches, picks a custom date range, moves to the next page, and exports reports", async () => {
    render(<AdminOrders />);
    fireEvent.change(screen.getByPlaceholderText("Search name, email or order number"), { target: { value: "Nadia" } });
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-08-01" } });
    await waitFor(() =>
      expect(lastInput()).toMatchObject({
        view: "all",
        search: "Nadia",
        startDate: "2026-08-01",
        endDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        page: 1,
        pageSize: 10,
      })
    );
    expect(screen.getByText(/Custom range/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(lastInput()).toMatchObject({ search: "Nadia", startDate: "2026-08-01", page: 2 });
    fireEvent.click(screen.getByRole("button", { name: /Export XLSX/i }));
    await waitFor(() => expect(exportMocks.downloadOrderReport).toHaveBeenCalledWith(orders));
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/i }));
    await waitFor(() => expect(exportMocks.downloadOrderCsv).toHaveBeenCalledWith(orders));
  });
  it("applies today / this week / this month presets and remembers the choice", async () => {
    render(<AdminOrders />);
    expect(screen.getByText("Daily submissions")).toBeTruthy();
    expect(screen.getByText(content => content.includes("3.000.000") && content.includes("waiting for payment"))).toBeTruthy();
    expect(screen.getByText(/\+20% vs previous 30 days/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(lastInput()?.startDate).toBe(lastInput()?.endDate));
    fireEvent.click(screen.getByRole("button", { name: "This week" }));
    await waitFor(() => expect(new Date(`${lastInput()?.startDate}T12:00:00`).getDay()).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "This month" }));
    await waitFor(() => expect(lastInput()?.startDate).toMatch(/^\d{4}-\d{2}-01$/));
    expect(JSON.parse(window.localStorage.getItem("cfj-admin-orders-range") ?? "{}")).toEqual({ preset: "month" });
  });
  it("resends the resi email of an order already shipped with that resi", () => {
    render(<AdminOrders />);
    fireEvent.click(screen.getByRole("button", { name: "View TR-CLOSED456" }));
    expect(screen.getByText(/Saving again does not email the customer/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Resend resi email/ }));
    expect(mocks.resend).toHaveBeenCalledWith({ id: 2 });
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
  it("marks an unpaid order paid and cancels one from the detail panel", async () => {
    render(<AdminOrders />);
    fireEvent.change(screen.getByLabelText("Product type"), { target: { value: "junction-ls" } });
    await waitFor(() => expect(lastInput()).toMatchObject({ productId: "junction-ls", page: 1 }));
    fireEvent.click(screen.getByRole("button", { name: "Mark TR-READY123 as paid" }));
    expect(mocks.markPaid).toHaveBeenCalledWith({ id: 1 });
    // A paid order has no Mark paid button.
    expect(screen.queryByRole("button", { name: "Mark TR-CLOSED456 as paid" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View TR-READY123" }));
    fireEvent.click(screen.getByRole("button", { name: /Cancel order/i }));
    expect(mocks.cancel).toHaveBeenCalledWith({ id: 1 });
  });
  it("offers WhatsApp only for real phone numbers", () => {
    render(<AdminOrders />);
    // +628123456789 is the placeholder stored for checkouts without a phone.
    expect(screen.queryByRole("link", { name: "WhatsApp Nadia Pratama" })).toBeNull();
    const raka = screen.getByRole("link", { name: "WhatsApp Raka" });
    expect(raka.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/62811111111\?text=/);
  });
  it("opens the order linked from an email, searching all dates", async () => {
    window.history.replaceState(null, "", "/admin/orders?ref=tr-ready123");
    render(<AdminOrders />);
    expect(lastInput()).toMatchObject({ search: "TR-READY123", startDate: "2024-01-01" });
    await waitFor(() => expect(screen.getByText("Please contact after 5pm.")).toBeTruthy());
  });
  it("lets an admin confirm a suggested Wise payment or set it aside", () => {
    mocks.wisePayments = [
      {
        id: 4,
        wiseReference: "TRANSFER-1",
        amount: "35.37",
        currency: "USD",
        senderName: "Jane Doe",
        paymentReference: "invoice",
        receivedAt: new Date("2026-11-21T08:00:00Z"),
        status: "suggested",
        orderReference: "TR-WS-DSO5JMMD",
        note: "No reference; the amount 35.37 USD matches this order only.",
      },
    ];
    render(<AdminOrders />);
    expect(screen.getByText("1 to review")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /confirm/i }));
    expect(mocks.approve).toHaveBeenCalledWith({ id: 4, orderReference: "TR-WS-DSO5JMMD" });
    fireEvent.click(screen.getByRole("button", { name: /not a shop payment/i }));
    expect(mocks.ignore).toHaveBeenCalledWith({ id: 4 });
    mocks.wisePayments = [];
  });
  it("shows ranked pieces and jumps to To ship from the overdue banner", async () => {
    render(<AdminOrders />);
    expect(screen.getByText("Top requested pieces")).toBeTruthy();
    expect(screen.getByText("5×")).toBeTruthy();
    fireEvent.click(screen.getByText(/3 paid orders have waited more than 24 hours/));
    await waitFor(() => expect(lastInput()).toMatchObject({ view: "to_ship", page: 1 }));
  });
});
