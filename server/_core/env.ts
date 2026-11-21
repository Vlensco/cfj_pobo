import { randomBytes } from "crypto";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Single source of truth for server configuration.
 * Secrets never have a hardcoded fallback: a missing value disables the
 * feature that depends on it instead of silently using a public default.
 */
export const ENV = {
  isProduction,
  appId: process.env.VITE_APP_ID || "terrace_app",
  /** Public origin of the deployed site, e.g. https://cfjersey.com (no trailing slash). */
  appUrl: (process.env.APP_URL ?? "").replace(/\/+$/, ""),
  cookieSecret: process.env.JWT_SECRET ?? "",
  /** Read lazily so scripts that load dotenv after importing this module still work. */
  get databaseUrl() {
    return process.env.DATABASE_URL || process.env.SUPABASE_DATABASE_URL || "";
  },
  adminUsername: (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase(),
  adminEmail: (process.env.ADMIN_EMAIL || "admin@cfjersey.com").trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
  wiseApiToken: process.env.WISE_API_TOKEN ?? "",
  wiseEnv: (process.env.WISE_ENV === "production" ? "production" : "sandbox") as "production" | "sandbox",
  /** Optional: the Wise profile that receives payments. Detected from the token when empty. */
  wiseProfileId: Number(process.env.WISE_PROFILE_ID) || 0,
  wiseCurrencies: (process.env.WISE_CURRENCIES || "USD,EUR,GBP")
    .split(",")
    .map(code => code.trim().toUpperCase())
    .filter(code => /^[A-Z]{3}$/.test(code)),
  /**
   * Optional JSON file with the shop's Wise receiving bank details per currency.
   * Used instead of the account-details API, which personal API tokens cannot read in production.
   */
  wiseAccountsFile: process.env.WISE_ACCOUNTS_FILE || "wise-accounts.json",
  /** Percentage added on top of Wise's mid-market rate when converting rupiah totals. */
  wiseRateMarkupPercent: Math.max(0, Number(process.env.WISE_RATE_MARKUP_PERCENT) || 0),
  /** Incoming Wise payments older than this are never imported (e.g. the go-live date). Empty: last 14 days. */
  wiseSyncSince: process.env.WISE_SYNC_SINCE ? new Date(process.env.WISE_SYNC_SINCE) : null,
  /** Minutes between automatic Wise statement checks; 0 turns the background check off. */
  wiseSyncMinutes: Math.max(0, Number(process.env.WISE_SYNC_MINUTES ?? 5) || 0),
  nowpaymentsIpnSecret: process.env.NOWPAYMENTS_IPN_SECRET ?? "",
  /** Outgoing mail (e.g. Gmail: smtp.gmail.com, 465, the address and an app password). Empty: no emails. */
  smtpHost: process.env.SMTP_HOST ?? "",
  smtpPort: Number(process.env.SMTP_PORT) || 465,
  smtpUser: process.env.SMTP_USER ?? "",
  smtpPass: process.env.SMTP_PASS ?? "",
  /** Sender shown on emails; defaults to the SMTP account. */
  mailFrom: process.env.MAIL_FROM || process.env.SMTP_USER || "",
  /** Where new-order and payment notifications for the shop owner go (comma-separated). */
  ownerNotifyEmail: process.env.OWNER_NOTIFY_EMAIL ?? "",
  /** API key for Snap and the status API (a scoped access key or the merchant server key). */
  midtransServerKey: process.env.MIDTRANS_SERVER_KEY ?? "",
  /** Key Midtrans signs notifications with: the merchant server key. Defaults to MIDTRANS_SERVER_KEY. */
  midtransSignatureKey: process.env.MIDTRANS_SIGNATURE_KEY || process.env.MIDTRANS_SERVER_KEY || "",
  midtransEnv: (process.env.MIDTRANS_ENV === "production" ? "production" : "sandbox") as "production" | "sandbox",
};

let ephemeralSessionSecret: string | null = null;

/**
 * Returns the key used to sign session cookies.
 * Production refuses to run without JWT_SECRET. Development falls back to a
 * random per-process key, so sessions simply reset when the server restarts.
 */
export function getSessionSecret(): string {
  if (ENV.cookieSecret) return ENV.cookieSecret;
  if (ENV.isProduction) {
    throw new Error("JWT_SECRET is not configured. Sessions are disabled until it is set.");
  }
  if (!ephemeralSessionSecret) {
    ephemeralSessionSecret = randomBytes(32).toString("hex");
    console.warn("[Auth] JWT_SECRET is not set. Using a temporary session key for this process.");
  }
  return ephemeralSessionSecret;
}
