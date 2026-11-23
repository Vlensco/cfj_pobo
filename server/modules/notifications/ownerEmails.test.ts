import { afterEach, describe, expect, it, vi } from "vitest";

type Mail = { to: string; subject: string; text: string; html?: string };
const mocks = vi.hoisted(() => ({
  sendMail: vi.fn(async (_message: { to: string; subject: string; text: string; html?: string }) => true),
  getOrderRequestByReference: vi.fn(),
}));
vi.mock("../../_core/mailer", () => ({ sendMail: mocks.sendMail }));
vi.mock("../../db", () => ({ getDb: async () => null, getOrderRequestByReference: mocks.getOrderRequestByReference }));

const loadModule = async (env: Record<string, string>) => {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return import("./ownerEmails");
};
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const lastMail = (): Mail => mocks.sendMail.mock.calls.at(-1)![0];

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.sendMail.mockClear();
});

const line = {
  productId: "milan-1996",
  name: "AC Milan 1996 Home",
  quantity: 2,
  color: "Red",
  size: "L",
  unitAmount: 320000,
  lineTotal: 640000,
  customization: { nameset: { mode: "custom", name: "MALDINI", number: "3" } },
};

describe("owner emails", () => {
  it("names the payment method from the order reference", async () => {
    const { paymentMethodLabel } = await loadModule({});
    expect(paymentMethodLabel("TR-MT-ABC")).toBe("Midtrans");
    expect(paymentMethodLabel("TR-WS-ABC")).toBe("Wise bank transfer");
    expect(paymentMethodLabel("TR-CRYPTO-ABC")).toBe("Crypto (NOWPayments)");
    expect(paymentMethodLabel("TR-READY12")).toBe("Order request");
  });

  it("emails every owner address with the order request, contact buttons and admin link", async () => {
    const { notifyOwnerNewOrder } = await loadModule({
      OWNER_NOTIFY_EMAIL: "owner@example.com, staff@example.com",
      APP_URL: "https://cfjersey.com",
    });
    notifyOwnerNewOrder({
      reference: "TR-ABC12345",
      customerName: "Nadia",
      email: "nadia@gmail.com",
      phone: "0812-3456-7890",
      subtotal: 640000,
      lines: [line as never],
    });
    await flush();
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    const message = lastMail();
    expect(message.to).toBe("owner@example.com, staff@example.com");
    expect(message.subject).toContain("TR-ABC12345");
    expect(message.text).toContain("Nadia");
    expect(message.text).toContain("2× AC Milan 1996 Home (Custom: MALDINI #3)");
    expect(message.text).toContain("https://cfjersey.com/admin/orders?ref=TR-ABC12345");
    expect(message.html).toContain("https://cfjersey.com/admin/orders?ref=TR-ABC12345");
    expect(message.html).toContain("https://wa.me/6281234567890");
    expect(message.html).toContain("MALDINI");
  });

  it("sends the full paid order once the payment is confirmed", async () => {
    mocks.getOrderRequestByReference.mockResolvedValue({
      reference: "TR-WS-PAID1",
      customerName: "Jane <script>",
      email: "jane@gmail.com",
      phone: "+628123456789",
      subtotal: 640000,
      items: JSON.stringify([line]),
      notes: "Ship to London",
    });
    const { notifyOwnerOrderPaid } = await loadModule({ OWNER_NOTIFY_EMAIL: "owner@example.com", APP_URL: "https://cfjersey.com" });
    await notifyOwnerOrderPaid("TR-WS-PAID1", "Wise: 35.37 USD");
    const message = lastMail();
    expect(message.subject).toContain("Paid TR-WS-PAID1");
    expect(message.html).toContain("PAID");
    expect(message.html).toContain("Ship to London");
    // Customer input is escaped, and the placeholder phone gets no WhatsApp button.
    expect(message.html).toContain("Jane &lt;script&gt;");
    expect(message.html).not.toContain("wa.me");
  });

  it("stays silent when no owner address is configured", async () => {
    mocks.getOrderRequestByReference.mockResolvedValue({ reference: "TR-WS-ABC", subtotal: 1, items: "[]" });
    const { notifyOwnerOrderPaid } = await loadModule({ OWNER_NOTIFY_EMAIL: "" });
    await notifyOwnerOrderPaid("TR-WS-ABC", "Wise: 35.37 USD");
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});
