import { afterEach, describe, expect, it, vi } from "vitest";

type Mail = { to: string; subject: string; text: string };
const sendMail = vi.fn(async (_message: Mail) => true);
vi.mock("../../_core/mailer", () => ({ sendMail }));

const loadModule = async (env: Record<string, string>) => {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return import("./ownerEmails");
};

afterEach(() => {
  vi.unstubAllEnvs();
  sendMail.mockClear();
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
} as never;

describe("owner emails", () => {
  it("names the payment method from the order reference", async () => {
    const { paymentMethodLabel } = await loadModule({});
    expect(paymentMethodLabel("TR-MT-ABC")).toBe("Midtrans");
    expect(paymentMethodLabel("TR-WS-ABC")).toBe("Wise bank transfer");
    expect(paymentMethodLabel("TR-CRYPTO-ABC")).toBe("Crypto (NOWPayments)");
    expect(paymentMethodLabel("TR-READY12")).toBe("Order request");
  });

  it("emails every owner address with the order, customer and items", async () => {
    const { notifyOwnerNewOrder } = await loadModule({
      OWNER_NOTIFY_EMAIL: "owner@example.com, staff@example.com",
      APP_URL: "https://cfjersey.com",
    });
    notifyOwnerNewOrder({ reference: "TR-MT-ABC", customerName: "Nadia", email: "nadia@example.com", subtotal: 640000, lines: [line] });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const message = sendMail.mock.calls[0][0];
    expect(message.to).toBe("owner@example.com, staff@example.com");
    expect(message.subject).toContain("TR-MT-ABC");
    expect(message.subject).toContain("Midtrans");
    expect(message.text).toContain("Nadia");
    expect(message.text).toContain("2× AC Milan 1996 Home (Custom: MALDINI #3)");
    expect(message.text).toContain("https://cfjersey.com/admin/orders");
  });

  it("stays silent when no owner address is configured", async () => {
    const { notifyOwnerOrderPaid } = await loadModule({ OWNER_NOTIFY_EMAIL: "" });
    notifyOwnerOrderPaid("TR-WS-ABC", "Wise: 35.37 USD");
    expect(sendMail).not.toHaveBeenCalled();
  });
});
