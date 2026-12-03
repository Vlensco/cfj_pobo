import { z } from "zod";
import { addressProblems, emptyAddress, normalizeAddress, type ShippingAddress } from "../../shared/addresses";

const text = z.string().max(400).optional().default("");
const coordinate = z.number().finite().nullable().optional().default(null);

/** A delivery address from the storefront, checked with the same rules the storefront shows. */
export const addressInputSchema = z
  .object({
    label: text,
    recipientName: text,
    phone: text,
    country: text,
    province: text,
    city: text,
    district: text,
    subdistrict: text,
    postalCode: text,
    street: text,
    landmark: text,
    latitude: coordinate,
    longitude: coordinate,
  })
  .transform(value => normalizeAddress(emptyAddress(value)))
  .superRefine((address, ctx) => {
    for (const [field, message] of Object.entries(addressProblems(address))) {
      ctx.addIssue({ code: "custom", path: [field], message });
    }
  });

/** Whether a stored address still passes today's rules. */
export function isCompleteAddress(address: ShippingAddress): boolean {
  return Object.keys(addressProblems(address)).length === 0;
}
