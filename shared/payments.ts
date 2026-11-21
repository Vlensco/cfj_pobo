import { STORE_REGIONS } from "./regions";

export type PaymentMethod = "midtrans" | "wise" | "crypto";

/** Country code stored for customers outside the listed regions. */
export const OTHER_COUNTRY = "ZZ";

/** Countries a customer can pick at sign-up: the storefront regions plus "Other". */
export const SIGNUP_COUNTRIES = [
  ...STORE_REGIONS.map(region => ({ code: region.code, name: region.country, flag: region.flag })),
  { code: OTHER_COUNTRY, name: "Other country", flag: "🌐" },
];

export function isSignupCountry(code: string | null | undefined): boolean {
  return SIGNUP_COUNTRIES.some(country => country.code === code);
}

/**
 * Payment methods offered to a customer. Indonesian customers pay in rupiah through Midtrans;
 * everyone else by Wise bank transfer or crypto. No country yet means no payment until one is chosen.
 */
export function paymentMethodsForCountry(country: string | null | undefined): PaymentMethod[] {
  if (!country) return [];
  return country === "ID" ? ["midtrans"] : ["wise", "crypto"];
}
