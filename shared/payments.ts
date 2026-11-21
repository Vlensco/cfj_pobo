export type PaymentMethod = "midtrans" | "wise" | "crypto";

/**
 * Payment methods offered to a customer. Indonesian customers pay in rupiah through Midtrans;
 * everyone else by Wise bank transfer or crypto. No country yet means no payment until one is chosen.
 */
export function paymentMethodsForCountry(country: string | null | undefined): PaymentMethod[] {
  if (!country) return [];
  return country === "ID" ? ["midtrans"] : ["wise", "crypto"];
}
