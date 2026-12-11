import { afterEach, describe, expect, it, vi } from "vitest";

type Mail = { to: string; subject: string; text: string };
const mocks = vi.hoisted(() => ({
  sendMail: vi.fn(async (_message: { to: string; subject: string; text: string }) => true),
  getOrderRequestByReference: vi.fn(),
}));
vi.mock("../../_core/mailer", () => ({ sendMail: mocks.sendMail }));
vi.mock("../../db", () => ({ getDb: async () => null, getOrderRequestByReference: mocks.getOrderRequestByReference }));
vi.mock("../payments/wise", () => ({
  getWiseBankAccount: async () => ({
    currency: "USD",
    receiveOptions: [{ title: "Local transfer", details: [{ label: "Account number", value: "364635659731792" }] }],
  }),
}));

const load = async () => {
  vi.resetModules();
  vi.stubEnv("APP_URL", "https://cfjersey.com");
  return import("./customerEmails");
};
const lastMail = (): Mail => mocks.sendMail.mock.calls.at(-1)![0];
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const line = { productId: "milan", name: "AC Milan 1996 Home", quantity: 1, color: "Red", size: "L", unitAmount: 320000, lineTotal: 320000, customization: null } as never;

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.sendMail.mockClear();
});

describe("customer emails", () => {
  it("emails the resi with our tracking page and the courier's tracking link once shipped", async () => {
    const { notifyCustomerOrderShipped } = await load();
    const shippingAddress = JSON.stringify({
      recipientName: "Dimas",
      phone: "081234567890",
      country: "ID",
      province: "Jawa Barat",
      city: "Kota Bandung",
      district: "Coblong",
      subdistrict: "Dago",
      postalCode: "40135",
      street: "Jl. Ir. H. Juanda No. 10",
      landmark: "",
    });
    const result = await notifyCustomerOrderShipped({
      reference: "TR-MT-ABC",
      customerName: "Dimas",
      email: "dimas@gmail.com",
      courierName: "JNE Express",
      trackingNumber: "JP8912839210",
      trackingUrl: "https://www.jne.co.id/tracking",
      shippingAddress,
    });
    expect(result).toBe("sent");
    const mail = lastMail() as Mail & { html: string };
    expect(mail.to).toBe("dimas@gmail.com");
    expect(mail.subject).toBe("Pesanan TR-MT-ABC sudah dikirim · Resi JP8912839210");
    expect(mail.text).toContain("https://cfjersey.com/track?ref=TR-MT-ABC");
    expect(mail.text).toContain("Cek resi di JNE Express: https://www.jne.co.id/tracking");
    expect(mail.text).toContain("Jl. Ir. H. Juanda No. 10");
    expect(mail.html).toContain("JP8912839210");
    if (process.env.EMAIL_PREVIEW_FILE) (await import("node:fs")).writeFileSync(process.env.EMAIL_PREVIEW_FILE, mail.html);
  });
  it("sends no shipping email without a resi or a real email address", async () => {
    const { notifyCustomerOrderShipped } = await load();
    expect(await notifyCustomerOrderShipped({ reference: "TR-WS-ABC", email: "dimas@gmail.com", trackingNumber: "" })).toBe("no_email");
    expect(await notifyCustomerOrderShipped({ reference: "TR-WS-ABC", email: "customer@terrace.study", trackingNumber: "JP1" })).toBe("no_email");
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
  it("reports a shipping email the mail server refused, so the admin can resend it", async () => {
    const { notifyCustomerOrderShipped } = await load();
    mocks.sendMail.mockResolvedValueOnce(false);
    expect(await notifyCustomerOrderShipped({ reference: "TR-WS-ABC", email: "zara@outlook.com", trackingNumber: "LT150220727SG" })).toBe("failed");
  });
  it("writes to Indonesian (Midtrans) customers in Indonesian", async () => {
    const { notifyCustomerOrderReceived } = await load();
    await notifyCustomerOrderReceived({ reference: "TR-MT-ABC", customerName: "Dimas", email: "dimas@gmail.com", subtotal: 320000, lines: [line] });
    expect(lastMail().subject).toBe("Pesanan TR-MT-ABC diterima · CFJ");
    expect(lastMail().text).toContain("Halo Dimas");
    expect(lastMail().text).toContain("https://cfjersey.com/order-success?provider=midtrans&ref=TR-MT-ABC");
  });

  it("gives Wise customers the exact amount, reference and bank details", async () => {
    const { notifyCustomerOrderReceived } = await load();
    await notifyCustomerOrderReceived({
      reference: "TR-WS-ABCD1234",
      customerName: "Jane",
      email: "jane@gmail.com",
      subtotal: 640000,
      lines: [line],
      notes: "Payment: Wise\nWise transfer amount: 35.37 USD",
    });
    expect(lastMail().subject).toBe("Order TR-WS-ABCD1234 received · CFJ");
    expect(lastMail().text).toContain("Amount to transfer: 35.37 USD");
    expect(lastMail().text).toContain("Payment reference: TR-WS-ABCD1234");
    expect(lastMail().text).toContain("Account number: 364635659731792");
    // Prices are in the customer's transfer currency, not rupiah: 320,000 of 640,000 is half of 35.37 USD.
    expect(lastMail().text).toContain("Total: US$35.37");
    expect(lastMail().text).toContain("· US$17.69");
    expect(lastMail().text).not.toContain("Rp");
    expect(lastMail().text).toContain("https://wa.me/6281261003273");
  });

  it("never mails the placeholder address stored when a checkout had no email", async () => {
    const { notifyCustomerOrderReceived } = await load();
    await notifyCustomerOrderReceived({ reference: "TR-WS-X", email: "customer@terrace.study", subtotal: 1, lines: [] });
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it("tells the customer when the payment is confirmed", async () => {
    mocks.getOrderRequestByReference.mockResolvedValue({ reference: "TR-CRYPTO-1", customerName: "Ali", email: "ali@gmail.com", subtotal: 500000 });
    const { notifyCustomerOrderPaid } = await load();
    await notifyCustomerOrderPaid("TR-CRYPTO-1");
    await flush();
    expect(lastMail().subject).toBe("Payment received for TR-CRYPTO-1 · CFJ");
    expect(lastMail().text).toContain("https://cfjersey.com/track?ref=TR-CRYPTO-1");
  });
});
