import { BASE_CURRENCY, DEFAULT_REGION, STORE_REGIONS, findRegion, regionForCountry, type StoreRegion } from "@shared/regions";
import { FALLBACK_IDR_PER_USD, idrToUsd } from "@shared/pricing";
import { useCallback, useSyncExternalStore } from "react";

/** Approximate IDR per dollar from the region list, for converting before live rates load. */
const USD_REGION_FALLBACK_IDR = STORE_REGIONS.find(region => region.currency === "USD")?.fallbackIdrPerUnit ?? 16200;

/**
 * Display currency for the storefront.
 * Catalog prices are stored in IDR and checkout is always priced in IDR by the
 * server; this module only converts amounts for display.
 */
type CurrencyState = {
  region: StoreRegion;
  /** True once the visitor picked a region themselves; auto-detection never overrides it. */
  isManual: boolean;
  /** Live rates (currency units per rupiah) from the server, when available. */
  unitsPerIdr: Record<string, number>;
  /** The shop's USD→IDR rate from the server: rupiah prices are the dollar prices at this rate. */
  idrPerUsd: number;
};

// v2: earlier versions saved a region that never affected prices, so those values are ignored.
const STORAGE_KEY = "cfj_region_v2";
const ZERO_DECIMAL_CURRENCIES = new Set(["IDR", "JPY", "KRW"]);

/** Browser time zones that identify a supported region when the server cannot see the visitor's country. */
const TIME_ZONE_COUNTRIES: Record<string, string> = {
  "Asia/Jakarta": "ID",
  "Asia/Pontianak": "ID",
  "Asia/Makassar": "ID",
  "Asia/Jayapura": "ID",
  "Asia/Singapore": "SG",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Kuching": "MY",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Hong_Kong": "HK",
  "Asia/Dubai": "AE",
  "Asia/Riyadh": "SA",
  "Europe/London": "GB",
  "Europe/Berlin": "DE",
  "Europe/Madrid": "ES",
  "Europe/Paris": "FR",
  "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL",
  "Europe/Zurich": "CH",
  "Europe/Dublin": "IE",
  "Europe/Brussels": "BE",
  "Europe/Lisbon": "PT",
  "Europe/Vienna": "AT",
  "Europe/Helsinki": "FI",
  "Europe/Athens": "GR",
  "Europe/Luxembourg": "LU",
  "Pacific/Auckland": "NZ",
};
const TIME_ZONE_PREFIX_COUNTRIES: Array<[prefix: string, country: string]> = [
  ["Australia/", "AU"],
  ["America/Toronto", "CA"],
  ["America/Vancouver", "CA"],
  ["America/Edmonton", "CA"],
  ["America/Winnipeg", "CA"],
  ["America/Halifax", "CA"],
  ["America/New_York", "US"],
  ["America/Chicago", "US"],
  ["America/Denver", "US"],
  ["America/Los_Angeles", "US"],
  ["America/Phoenix", "US"],
  ["America/Anchorage", "US"],
  ["Pacific/Honolulu", "US"],
];

function readSavedRegion(): StoreRegion | null {
  try {
    return findRegion(localStorage.getItem(STORAGE_KEY)) ?? null;
  } catch {
    return null;
  }
}

const savedRegion = typeof window === "undefined" ? null : readSavedRegion();
let state: CurrencyState = {
  region: savedRegion ?? DEFAULT_REGION,
  isManual: Boolean(savedRegion),
  unitsPerIdr: {},
  idrPerUsd: FALLBACK_IDR_PER_USD,
};
const listeners = new Set<() => void>();

function setState(next: Partial<CurrencyState>) {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getState = () => state;

/** Best guess at the visitor's country from the browser alone (time zone first, then language). */
export function detectBrowserCountry(): string | null {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    const byZone =
      TIME_ZONE_COUNTRIES[timeZone] ?? TIME_ZONE_PREFIX_COUNTRIES.find(([prefix]) => timeZone.startsWith(prefix))?.[1];
    if (byZone) return byZone;

    const languageRegion = navigator.language?.split("-")[1];
    return languageRegion ? languageRegion.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** The visitor chose a region themselves: remember it and stop auto-detecting. */
export function selectRegion(region: StoreRegion) {
  setState({ region, isManual: true });
  try {
    localStorage.setItem(STORAGE_KEY, region.code);
  } catch {
    // Storage unavailable: the choice still applies for this visit.
  }
}

/**
 * Applies a detected country unless the visitor already chose a region. Countries without a region of
 * their own see US dollars; only Indonesia (or an unknown country) stays in rupiah.
 */
export function applyDetectedCountry(countryCode: string | null | undefined) {
  if (state.isManual) return;
  const region = regionForCountry(countryCode);
  if (region && region.code !== state.region.code) setState({ region });
}

export function applyLiveRates(unitsPerIdr: Record<string, number>, idrPerUsd?: number) {
  const next: Partial<CurrencyState> = {};
  if (Object.keys(unitsPerIdr).length > 0) next.unitsPerIdr = unitsPerIdr;
  if (idrPerUsd && idrPerUsd > 0 && idrPerUsd !== state.idrPerUsd) next.idrPerUsd = idrPerUsd;
  if (Object.keys(next).length > 0) setState(next);
}

/** The shop's current USD→IDR rate, for pricing products and the bag. */
export function useShopRate(): number {
  return useSyncExternalStore(subscribe, getState, getState).idrPerUsd;
}

/** Formats an IDR amount in the given region's currency. */
export function formatInRegion(
  amountIdr: number,
  region: StoreRegion,
  unitsPerIdr: Record<string, number> = {},
  idrPerUsd: number = state.idrPerUsd
) {
  const isBase = region.currency === BASE_CURRENCY;
  return new Intl.NumberFormat(isBase ? "id-ID" : "en-US", {
    style: "currency",
    currency: region.currency,
    maximumFractionDigits: ZERO_DECIMAL_CURRENCIES.has(region.currency) ? 0 : 2,
  }).format(isBase ? amountIdr : idrToUsd(amountIdr, idrPerUsd) * unitsPerUsd(region, unitsPerIdr));
}

/**
 * Prices are set in US dollars (shared/pricing.ts), so other currencies are converted from the dollar
 * price: a $50 shirt shows as exactly $50, and as today's euro value of $50 in Europe.
 */
function unitsPerUsd(region: StoreRegion, unitsPerIdr: Record<string, number>): number {
  if (region.currency === "USD") return 1;
  const live = unitsPerIdr[region.currency];
  const liveUsd = unitsPerIdr.USD;
  if (live && liveUsd) return live / liveUsd;
  return USD_REGION_FALLBACK_IDR / region.fallbackIdrPerUnit;
}

/** Formats an IDR amount in any currency (e.g. the one a Wise transfer is made in), as an estimate. */
export function formatInCurrency(
  amountIdr: number,
  currency: string,
  unitsPerIdr: Record<string, number> = {},
  idrPerUsd: number = state.idrPerUsd
) {
  const region = STORE_REGIONS.find(candidate => candidate.currency === currency);
  if (!region && !unitsPerIdr[currency]) return formatInRegion(amountIdr, DEFAULT_REGION, unitsPerIdr, idrPerUsd);
  return formatInRegion(
    amountIdr,
    region ?? { ...DEFAULT_REGION, currency, fallbackIdrPerUnit: 1 / unitsPerIdr[currency] },
    unitsPerIdr,
    idrPerUsd
  );
}

export function useFormatInCurrency() {
  const { unitsPerIdr, idrPerUsd } = useSyncExternalStore(subscribe, getState, getState);
  return useCallback(
    (amountIdr: number, currency: string) => formatInCurrency(amountIdr, currency, unitsPerIdr, idrPerUsd),
    [unitsPerIdr, idrPerUsd]
  );
}

export function useRegion() {
  const { region } = useSyncExternalStore(subscribe, getState, getState);
  return { region, isBaseCurrency: region.currency === BASE_CURRENCY };
}

/** Price formatter for storefront components: converts IDR amounts into the visitor's display currency. */
export function useFormatPrice() {
  const { region, unitsPerIdr, idrPerUsd } = useSyncExternalStore(subscribe, getState, getState);
  return useCallback(
    (amountIdr: number) => formatInRegion(amountIdr, region, unitsPerIdr, idrPerUsd),
    [region, unitsPerIdr, idrPerUsd]
  );
}
