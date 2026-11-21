import { TRPCError } from "@trpc/server";
import { paymentMethodsForCountry, type PaymentMethod } from "../../../shared/payments";

/**
 * Enforces the country rule on the server as well as in the bag: Indonesian customers pay with
 * Midtrans only, everyone else with Wise or crypto, and nobody pays before choosing a country.
 */
export function assertPaymentMethodAllowed(user: { country?: string | null } | null | undefined, method: PaymentMethod) {
  const country = user?.country;
  if (!country) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Choose your country before paying." });
  }
  if (!paymentMethodsForCountry(country).includes(method)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This payment method is not available in your country." });
  }
}
