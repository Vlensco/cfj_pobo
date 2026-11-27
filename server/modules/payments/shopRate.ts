import { FALLBACK_IDR_PER_USD, roundShopRate } from "../../../shared/pricing";
import { getUsdToIdrRate } from "./exchangeRate";
import { getWiseMidRate, isWiseConfigured } from "./wise";

/**
 * The USD→IDR rate the shop prices rupiah with (shared/pricing.ts). Read every 30 minutes, from
 * Wise's live mid-market rate when Wise is configured, otherwise from the public rate feeds.
 * `SHOP_IDR_PER_USD` in the environment pins a fixed rate instead.
 */

const REFRESH_EVERY_MS = 30 * 60 * 1000;
/** A reading this far from the last one is only trusted once a second reading confirms it. */
const MAX_JUMP = 0.15;
let unconfirmedJump: number | null = null;

const pinned = Number(process.env.SHOP_IDR_PER_USD);
let current: { idrPerUsd: number; source: string; updatedAt: Date | null } = {
  idrPerUsd: pinned > 0 ? roundShopRate(pinned) : FALLBACK_IDR_PER_USD,
  source: pinned > 0 ? "fixed (SHOP_IDR_PER_USD)" : "fallback",
  updatedAt: null,
};

/** The rate to price with right now. Read it once per checkout and pass it along, so one order uses one rate. */
export function getShopIdrPerUsd(): number {
  // Hosts without the background timer (serverless) refresh on use instead.
  const stale = !current.updatedAt || Date.now() - current.updatedAt.getTime() > REFRESH_EVERY_MS;
  if (stale && !inFlight && !(pinned > 0) && process.env.NODE_ENV !== "test" && !process.env.VITEST) {
    inFlight = refreshShopRate()
      .catch(error => console.warn("[ShopRate] Update failed:", error instanceof Error ? error.message : error))
      .finally(() => (inFlight = null));
  }
  return current.idrPerUsd;
}
let inFlight: Promise<unknown> | null = null;
export const getShopRateInfo = () => ({ ...current });

async function readMarketRate(): Promise<{ rate: number; source: string }> {
  if (isWiseConfigured()) {
    try {
      return { rate: await getWiseMidRate("USD", "IDR"), source: "Wise" };
    } catch (error) {
      console.warn("[ShopRate] Wise rate unavailable, using the public feed:", error instanceof Error ? error.message : error);
    }
  }
  return { rate: await getUsdToIdrRate(), source: "public rate feed" };
}

export async function refreshShopRate(): Promise<number> {
  if (pinned > 0) return current.idrPerUsd;
  const { rate, source } = await readMarketRate();
  if (!(rate > 10000 && rate < 40000)) throw new Error(`Implausible USD→IDR rate ${rate} from ${source}.`);
  const jump = current.updatedAt ? Math.abs(rate - current.idrPerUsd) / current.idrPerUsd : 0;
  const confirmed = unconfirmedJump !== null && Math.abs(rate - unconfirmedJump) / unconfirmedJump < 0.02;
  if (jump > MAX_JUMP && !confirmed) {
    unconfirmedJump = rate;
    throw new Error(`USD→IDR rate ${rate} from ${source} moved more than ${MAX_JUMP * 100}%; keeping ${current.idrPerUsd} until it is confirmed.`);
  }
  unconfirmedJump = null;
  const rounded = roundShopRate(rate);
  if (rounded !== current.idrPerUsd) console.log(`[ShopRate] 1 USD = Rp${rounded} (${source}, was Rp${current.idrPerUsd}).`);
  current = { idrPerUsd: rounded, source, updatedAt: new Date() };
  return rounded;
}

/** Reads the rate at start-up and every 30 minutes after that. */
export function startShopRateUpdates() {
  const run = () => {
    if (inFlight) return;
    inFlight = refreshShopRate()
      .catch(error => console.warn("[ShopRate] Update failed:", error instanceof Error ? error.message : error))
      .finally(() => (inFlight = null));
  };
  run();
  setInterval(run, REFRESH_EVERY_MS).unref();
}
