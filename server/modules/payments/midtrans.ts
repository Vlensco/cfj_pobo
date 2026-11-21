import axios from "axios";
import { createHash, timingSafeEqual } from "crypto";
import { ENV } from "../../_core/env";

/**
 * Midtrans Snap checkout for Indonesian customers (QRIS, virtual accounts, e-wallets, cards).
 * The server creates a Snap transaction and redirects the customer to Midtrans; payment is
 * confirmed by the HTTP notification and, as a fallback, by asking Midtrans for the status.
 */

const HOSTS = {
  sandbox: { snap: "https://app.sandbox.midtrans.com", api: "https://api.sandbox.midtrans.com" },
  production: { snap: "https://app.midtrans.com", api: "https://api.midtrans.com" },
} as const;

export function isMidtransConfigured(): boolean {
  return Boolean(ENV.midtransServerKey);
}

function midtransClient(kind: "snap" | "api") {
  if (!ENV.midtransServerKey) throw new Error("Midtrans is not configured. Set MIDTRANS_SERVER_KEY on the server.");
  return axios.create({
    baseURL: HOSTS[ENV.midtransEnv][kind],
    timeout: 10000,
    // Basic auth with the server key as the user name and an empty password.
    auth: { username: ENV.midtransServerKey, password: "" },
    headers: { Accept: "application/json", "Content-Type": "application/json" },
  });
}

export type SnapTransactionInput = {
  orderId: string;
  /** Whole rupiah. */
  grossAmount: number;
  customer?: { name?: string; email?: string; phone?: string };
  finishUrl: string;
};

export async function createSnapTransaction(input: SnapTransactionInput): Promise<{ token: string; redirectUrl: string }> {
  const { data } = await midtransClient("snap").post<{ token: string; redirect_url: string }>("/snap/v1/transactions", {
    transaction_details: { order_id: input.orderId, gross_amount: Math.round(input.grossAmount) },
    customer_details: {
      first_name: input.customer?.name?.slice(0, 50) || undefined,
      email: input.customer?.email || undefined,
      phone: input.customer?.phone || undefined,
    },
    callbacks: { finish: input.finishUrl },
  });
  if (!data?.redirect_url) throw new Error("Midtrans returned no payment page.");
  return { token: data.token, redirectUrl: data.redirect_url };
}

export type MidtransStatus = {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
  transaction_id?: string;
  signature_key?: string;
};

/** Asks Midtrans for the current state of a transaction; null when Midtrans does not know the order yet. */
export async function getTransactionStatus(orderId: string): Promise<MidtransStatus | null> {
  const { data } = await midtransClient("api").get<MidtransStatus>(`/v2/${encodeURIComponent(orderId)}/status`, {
    validateStatus: status => status < 500,
  });
  // Midtrans answers HTTP 200 with status_code "404" for orders the customer never paid or opened.
  if (!data?.transaction_status || data.status_code === "404") return null;
  return data;
}

/** Signature Midtrans attaches to notifications: SHA512(order_id + status_code + gross_amount + server key). */
export function verifyMidtransSignature(payload: MidtransStatus): boolean {
  const key = ENV.midtransSignatureKey;
  if (!key || !payload.signature_key || !payload.order_id || !payload.status_code || !payload.gross_amount) return false;
  const expected = createHash("sha512")
    .update(`${payload.order_id}${payload.status_code}${payload.gross_amount}${key}`)
    .digest("hex");
  const received = payload.signature_key.toLowerCase();
  return received.length === expected.length && timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

/** Settled bank, QRIS and e-wallet payments, and captured card payments that passed the fraud check. */
export function isMidtransPaid(status: Pick<MidtransStatus, "transaction_status" | "fraud_status">): boolean {
  if (status.transaction_status === "settlement") return true;
  return status.transaction_status === "capture" && (!status.fraud_status || status.fraud_status === "accept");
}
