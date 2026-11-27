import axios from "axios";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { ENV } from "../../_core/env";

/**
 * Wise has no hosted checkout: customers pay by bank transfer into the shop's
 * Wise account, quoting the order reference. This module reads the account's
 * receiving bank details and Wise's live rate through the Wise API.
 */

const BASE_URLS = {
  sandbox: "https://api.wise-sandbox.com",
  production: "https://api.wise.com",
} as const;

const DETAILS_TTL_MS = 60 * 60 * 1000;

export type WiseBankDetail = { label: string; value: string };
export type WiseReceiveOption = { title: string; details: WiseBankDetail[] };
export type WiseBankAccount = { currency: string; receiveOptions: WiseReceiveOption[] };

type AccountDetailsResponse = Array<{
  currency?: { code?: string };
  receiveOptions?: Array<{
    type?: string;
    title?: string;
    details?: Array<{ type?: string; title?: string; body?: string; hidden?: boolean }>;
  }>;
}>;

let cachedProfileId: number | null = null;
let cachedAccounts: { byCurrency: Map<string, WiseBankAccount>; fetchedAt: number } | null = null;

export function isWiseConfigured(): boolean {
  return Boolean(ENV.wiseApiToken);
}

/** Currencies customers may pay in, limited to the ones the Wise account can receive. */
export function getWiseCurrencies(): string[] {
  return ENV.wiseCurrencies;
}

function wiseClient() {
  if (!ENV.wiseApiToken) throw new Error("Wise is not configured. Set WISE_API_TOKEN on the server.");
  return axios.create({
    baseURL: BASE_URLS[ENV.wiseEnv],
    timeout: 8000,
    headers: { Authorization: `Bearer ${ENV.wiseApiToken}` },
  });
}

async function getProfileId(): Promise<number> {
  if (ENV.wiseProfileId) return ENV.wiseProfileId;
  if (cachedProfileId) return cachedProfileId;

  const { data } = await wiseClient().get<Array<{ id: number; type?: string }>>("/v2/profiles");
  // A business profile is the one that receives shop payments; fall back to the personal one.
  const profile = data.find(item => item.type?.toUpperCase() === "BUSINESS") ?? data[0];
  if (!profile) throw new Error("The Wise API token has no profile.");
  cachedProfileId = profile.id;
  return profile.id;
}

/**
 * Wise masks account details that have not been activated yet with lowercase x (e.g. "8xx00xxxxx").
 * Case-sensitive on purpose: real SWIFT codes end in an uppercase branch code such as "TRWIUS35XXX".
 */
const isMasked = (value: string) => /x{2,}/.test(value);

/**
 * Shape of the accounts file: currency → receive option title → ordered label/value pairs, e.g.
 * { "USD": { "Local transfer": { "Account holder": "…", "Routing number (ACH)": "…" } } }
 */
type AccountsFile = Record<string, Record<string, Record<string, string>>>;

/** Parses the accounts file, skipping malformed currencies and empty values. */
export function parseAccountsFile(raw: string): Map<string, WiseBankAccount> {
  const parsed = JSON.parse(raw) as AccountsFile;
  const byCurrency = new Map<string, WiseBankAccount>();
  for (const [code, options] of Object.entries(parsed ?? {})) {
    const currency = code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency) || !options || typeof options !== "object") continue;
    const receiveOptions = Object.entries(options)
      .map(([title, details]) => ({
        title,
        details: Object.entries(details ?? {})
          .filter(([label, value]) => label.trim() && typeof value === "string" && value.trim())
          .map(([label, value]) => ({ label: label.trim(), value: value.trim() })),
      }))
      .filter(option => option.details.length > 0);
    if (receiveOptions.length > 0) byCurrency.set(currency, { currency, receiveOptions });
  }
  return byCurrency;
}

function loadAccountsFile(): Map<string, WiseBankAccount> | null {
  const path = resolve(process.cwd(), ENV.wiseAccountsFile);
  if (!existsSync(path)) return null;
  return parseAccountsFile(readFileSync(path, "utf8"));
}

async function loadAccounts(): Promise<Map<string, WiseBankAccount>> {
  if (cachedAccounts && Date.now() - cachedAccounts.fetchedAt < DETAILS_TTL_MS) return cachedAccounts.byCurrency;

  const fromFile = loadAccountsFile();
  if (fromFile) {
    cachedAccounts = { byCurrency: fromFile, fetchedAt: Date.now() };
    return fromFile;
  }

  const profileId = await getProfileId();
  const { data } = await wiseClient().get<AccountDetailsResponse>(`/v1/profiles/${profileId}/account-details`);

  const byCurrency = new Map<string, WiseBankAccount>();
  for (const account of data) {
    const currency = account.currency?.code?.toUpperCase();
    if (!currency) continue;
    const receiveOptions = (account.receiveOptions ?? [])
      .map(option => ({
        title: option.type === "INTERNATIONAL" ? "International (SWIFT)" : "Local transfer",
        details: (option.details ?? [])
          .filter(detail => !detail.hidden && detail.title && detail.body)
          .map(detail => ({ label: detail.title!, value: detail.body!.trim() })),
      }))
      .filter(option => option.details.length > 0);
    if (receiveOptions.length > 0) byCurrency.set(currency, { currency, receiveOptions });
  }

  cachedAccounts = { byCurrency, fetchedAt: Date.now() };
  return byCurrency;
}

/** Bank details for paying into the shop's Wise account in `currency`. */
export async function getWiseBankAccount(currency: string): Promise<WiseBankAccount & { isSandboxPreview: boolean }> {
  const account = (await loadAccounts()).get(currency.toUpperCase());
  if (!account) throw new Error(`The Wise account cannot receive ${currency} yet.`);

  const hasMaskedValues = account.receiveOptions.some(option => option.details.some(detail => isMasked(detail.value)));
  if (hasMaskedValues && ENV.wiseEnv === "production") {
    throw new Error(`The Wise ${currency} account details are not activated yet. Activate them in Wise first.`);
  }
  return { ...account, isSandboxPreview: ENV.wiseEnv !== "production" };
}

/**
 * Converts a rupiah amount into `currency` with Wise's live mid-market rate plus the configured
 * markup, rounded up to the cent. The returned rate is the one the customer is charged.
 */
export async function convertIdrWithWise(
  idrAmount: number,
  currency: string,
  idrPerUsd: number
): Promise<{ amount: number; rate: number }> {
  // Prices are set in dollars; `idrPerUsd` is the rate the rupiah amount was priced with, so a dollar
  // transfer is the exact dollar price.
  const usd = idrAmount / idrPerUsd;
  const target = currency.toUpperCase();
  if (target === "USD") return { amount: Math.ceil(Math.round(usd * 1e4) / 100) / 100, rate: 1 / idrPerUsd };

  const usdRate = (await getWiseMidRate("USD", target)) * (1 + ENV.wiseRateMarkupPercent / 100);
  // Round before ceil so float noise (e.g. 35.0000000001) does not add a cent.
  return { amount: Math.ceil(Math.round(usd * usdRate * 1e6) / 1e4) / 100, rate: usdRate / idrPerUsd };
}

export type WiseCredit = {
  /** Wise's transaction reference, unique per credit, e.g. "TRANSFER-2504220975". */
  wiseReference: string;
  currency: string;
  amount: number;
  senderName: string | null;
  paymentReference: string | null;
  description: string | null;
  receivedAt: Date;
};

type StatementTransaction = {
  type?: string;
  date?: string;
  amount?: { value?: number; currency?: string };
  referenceNumber?: string;
  details?: { type?: string; description?: string; senderName?: string; paymentReference?: string };
};

/** Incoming bank transfers (deposits) on the shop's Wise balances since `since`, for the accepted currencies. */
export async function fetchWiseCredits(since: Date, until = new Date()): Promise<WiseCredit[]> {
  const profileId = await getProfileId();
  const client = wiseClient();
  const { data: balances } = await client.get<Array<{ id: number; currency: string }>>(
    `/v4/profiles/${profileId}/balances`,
    { params: { types: "STANDARD" } }
  );

  const credits: WiseCredit[] = [];
  for (const balance of balances.filter(item => ENV.wiseCurrencies.includes(item.currency))) {
    const { data } = await client.get<{ transactions?: StatementTransaction[] }>(
      `/v1/profiles/${profileId}/balance-statements/${balance.id}/statement.json`,
      {
        params: {
          currency: balance.currency,
          intervalStart: since.toISOString(),
          intervalEnd: until.toISOString(),
          type: "COMPACT",
        },
      }
    );
    for (const transaction of data.transactions ?? []) {
      // Only money sent in by someone; top-ups, conversions and refunds are not customer payments.
      if (transaction.type !== "CREDIT" || transaction.details?.type !== "DEPOSIT") continue;
      if (!transaction.referenceNumber || !transaction.amount?.value || !transaction.date) continue;
      credits.push({
        wiseReference: transaction.referenceNumber,
        currency: (transaction.amount.currency || balance.currency).toUpperCase(),
        amount: transaction.amount.value,
        senderName: transaction.details.senderName?.trim() || null,
        paymentReference: transaction.details.paymentReference?.trim() || null,
        description: transaction.details.description?.trim() || null,
        receivedAt: new Date(transaction.date),
      });
    }
  }
  return credits;
}

/** Wise's live mid-market rate, e.g. USD→IDR. Throws when Wise is not configured or answers nothing. */
export async function getWiseMidRate(source: string, target: string): Promise<number> {
  const { data } = await wiseClient().get<Array<{ rate: number }>>("/v1/rates", { params: { source, target } });
  const rate = data[0]?.rate;
  if (!rate || rate <= 0) throw new Error(`Wise returned no ${source}→${target} rate.`);
  return rate;
}
