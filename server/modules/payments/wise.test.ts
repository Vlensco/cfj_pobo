import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("axios", () => ({ default: { create: () => ({ get }) } }));

const loadModule = async (env: Record<string, string>) => {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return import("./wise");
};

afterEach(() => {
  vi.unstubAllEnvs();
  get.mockReset();
});

describe("Wise accounts file", () => {
  it("keeps the order of options and details and skips malformed entries", async () => {
    const { parseAccountsFile } = await loadModule({});
    const accounts = parseAccountsFile(
      JSON.stringify({
        usd: {
          "Local transfer": { "Account holder": "NEXORA PACIFIC PTE. LTD.", "Routing number (ACH)": " 084009519 ", Empty: "" },
          Blank: {},
        },
        EURO: { "Bank transfer": { IBAN: "BE72" } },
      })
    );
    expect(Array.from(accounts.keys())).toEqual(["USD"]);
    expect(accounts.get("USD")?.receiveOptions).toEqual([
      {
        title: "Local transfer",
        details: [
          { label: "Account holder", value: "NEXORA PACIFIC PTE. LTD." },
          { label: "Routing number (ACH)", value: "084009519" },
        ],
      },
    ]);
  });

  it("refuses Wise-masked details in production", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "wise-")), "accounts.json");
    writeFileSync(file, JSON.stringify({ USD: { "Local transfer": { "Account number": "8xx00xxxxx" } } }));
    const { getWiseBankAccount } = await loadModule({ WISE_API_TOKEN: "token", WISE_ENV: "production", WISE_ACCOUNTS_FILE: file });
    await expect(getWiseBankAccount("USD")).rejects.toThrow(/not activated/);
  });

  it("parses the committed example file", async () => {
    const { parseAccountsFile } = await loadModule({});
    const raw = readFileSync(resolve(__dirname, "../../../wise-accounts.example.json"), "utf8");
    expect(Array.from(parseAccountsFile(raw).keys())).toEqual(["USD", "EUR"]);
  });

  it("serves production bank details from the file without calling the account-details API", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "wise-")), "accounts.json");
    writeFileSync(file, JSON.stringify({ EUR: { "Bank transfer": { IBAN: "BE72 9056 2575 7616", "SWIFT/BIC": "TRWIBEB1XXX" } } }));
    const { getWiseBankAccount } = await loadModule({ WISE_API_TOKEN: "token", WISE_ENV: "production", WISE_ACCOUNTS_FILE: file });
    const account = await getWiseBankAccount("eur");
    expect(account.isSandboxPreview).toBe(false);
    expect(account.receiveOptions[0].details.map(detail => detail.label)).toContain("IBAN");
    expect(get).not.toHaveBeenCalled();
  });
});

describe("Wise IDR conversion", () => {
  it("charges the exact dollar price for USD transfers, without a rate lookup", async () => {
    const { convertIdrWithWise } = await loadModule({ WISE_API_TOKEN: "token", WISE_RATE_MARKUP_PERCENT: "3" });
    await expect(convertIdrWithWise(800_000, "USD", 16000)).resolves.toEqual({ amount: 50, rate: 1 / 16000 });
    expect(get).not.toHaveBeenCalled();
  });

  it("converts the dollar price with the mid-market rate when no markup is set", async () => {
    get.mockResolvedValue({ data: [{ rate: 0.8 }] });
    const { convertIdrWithWise } = await loadModule({ WISE_API_TOKEN: "token" });
    await expect(convertIdrWithWise(800_000, "GBP", 16000)).resolves.toEqual({ amount: 40, rate: 0.8 / 16000 });
    expect(get).toHaveBeenCalledWith("/v1/rates", { params: { source: "USD", target: "GBP" } });
  });

  it("adds the configured markup and rounds up to the cent", async () => {
    get.mockResolvedValue({ data: [{ rate: 0.8 }] });
    const { convertIdrWithWise } = await loadModule({ WISE_API_TOKEN: "token", WISE_RATE_MARKUP_PERCENT: "3" });
    const { amount } = await convertIdrWithWise(800_000, "GBP", 16000);
    expect(amount).toBe(41.2);
  });
});
