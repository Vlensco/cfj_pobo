import { isCountryCode } from "./countries";

/**
 * Delivery addresses. Customers keep a small address book on their account and must pick one of
 * them at checkout; the chosen address is copied onto the order (`ShippingAddress`) so later edits
 * to the address book never change where an order already placed is sent.
 *
 * Kept free of zod so the storefront can use the same rules without bundling it; the server
 * wraps `addressProblems` in a schema (server/routers/addressSchema.ts).
 */

/** Indonesia's 38 provinces, for the province picker of Indonesian addresses. */
export const INDONESIAN_PROVINCES = [
  "Aceh",
  "Sumatera Utara",
  "Sumatera Barat",
  "Riau",
  "Kepulauan Riau",
  "Jambi",
  "Sumatera Selatan",
  "Kepulauan Bangka Belitung",
  "Bengkulu",
  "Lampung",
  "DKI Jakarta",
  "Banten",
  "Jawa Barat",
  "Jawa Tengah",
  "DI Yogyakarta",
  "Jawa Timur",
  "Bali",
  "Nusa Tenggara Barat",
  "Nusa Tenggara Timur",
  "Kalimantan Barat",
  "Kalimantan Tengah",
  "Kalimantan Selatan",
  "Kalimantan Timur",
  "Kalimantan Utara",
  "Sulawesi Utara",
  "Gorontalo",
  "Sulawesi Tengah",
  "Sulawesi Barat",
  "Sulawesi Selatan",
  "Sulawesi Tenggara",
  "Maluku",
  "Maluku Utara",
  "Papua",
  "Papua Barat",
  "Papua Barat Daya",
  "Papua Tengah",
  "Papua Pegunungan",
  "Papua Selatan",
] as const;

/** At most this many saved addresses per account. */
export const MAX_SAVED_ADDRESSES = 10;

/** One delivery address, as stored on the account and copied onto each order. */
export type ShippingAddress = {
  /** Optional name such as "Home" or "Office". */
  label: string;
  recipientName: string;
  phone: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** Province (Indonesia) or state / region elsewhere. */
  province: string;
  /** City or regency (kota / kabupaten). */
  city: string;
  /** Kecamatan, for Indonesian addresses. */
  district: string;
  /** Kelurahan / desa, for Indonesian addresses. */
  subdistrict: string;
  postalCode: string;
  /** Street, house number, RT/RW, building, floor / unit. */
  street: string;
  /** Landmark or note for the courier. */
  landmark: string;
  /** Spot pinned from the customer's device, when they shared it. */
  latitude: number | null;
  longitude: number | null;
};

/** A saved address of the signed-in account. */
export type SavedAddress = ShippingAddress & { id: number; isDefault: boolean };

export type AddressField = keyof ShippingAddress;

/** Field length limits, matching the database columns. */
export const ADDRESS_MAX_LENGTH: Record<Exclude<AddressField, "latitude" | "longitude">, number> = {
  label: 40,
  recipientName: 120,
  phone: 40,
  country: 2,
  province: 120,
  city: 120,
  district: 120,
  subdistrict: 120,
  postalCode: 12,
  street: 300,
  landmark: 200,
};

export const emptyAddress = (defaults: Partial<ShippingAddress> = {}): ShippingAddress => ({
  label: "",
  recipientName: "",
  phone: "",
  country: "",
  province: "",
  city: "",
  district: "",
  subdistrict: "",
  postalCode: "",
  street: "",
  landmark: "",
  latitude: null,
  longitude: null,
  ...defaults,
});

/** Trims every text field. */
export function normalizeAddress(address: ShippingAddress): ShippingAddress {
  const clean = { ...address };
  for (const field of Object.keys(ADDRESS_MAX_LENGTH) as Array<keyof typeof ADDRESS_MAX_LENGTH>) {
    clean[field] = String(address[field] ?? "").trim();
  }
  clean.country = clean.country.toUpperCase();
  clean.latitude = typeof address.latitude === "number" && Number.isFinite(address.latitude) ? address.latitude : null;
  clean.longitude = typeof address.longitude === "number" && Number.isFinite(address.longitude) ? address.longitude : null;
  return clean;
}

/**
 * What is missing or wrong in an address, by field (English messages, translated by the
 * storefront). Empty when a courier can deliver to it. Indonesian addresses need every field
 * couriers ask for: province, city, kecamatan, kelurahan and a 5-digit postal code.
 */
export function addressProblems(input: ShippingAddress): Partial<Record<AddressField, string>> {
  const address = normalizeAddress(input);
  const problems: Partial<Record<AddressField, string>> = {};
  const isIndonesia = address.country === "ID";

  for (const [field, max] of Object.entries(ADDRESS_MAX_LENGTH) as Array<[keyof typeof ADDRESS_MAX_LENGTH, number]>) {
    if (address[field].length > max) problems[field] = `Use at most ${max} characters.`;
  }
  if (address.recipientName.length < 2) problems.recipientName = "Enter the recipient's name.";
  if (!/^\+?[0-9][0-9\s-]{5,}$/.test(address.phone)) problems.phone = "Enter a valid phone number.";
  if (!isCountryCode(address.country)) problems.country = "Choose the country.";
  if (address.city.length < 2) problems.city = "Enter the city or regency.";
  if (address.street.length < 8) problems.street = "Enter the full street address: street, house number, RT/RW.";

  if (isIndonesia) {
    if (!(INDONESIAN_PROVINCES as readonly string[]).includes(address.province)) problems.province = "Choose the province.";
    if (address.district.length < 2) problems.district = "Enter the district (kecamatan).";
    if (address.subdistrict.length < 2) problems.subdistrict = "Enter the village (kelurahan / desa).";
    if (!/^\d{5}$/.test(address.postalCode)) problems.postalCode = "Indonesian postal codes have 5 digits.";
  } else if (address.postalCode.length < 3) {
    problems.postalCode = "Enter the postal code.";
  }

  if ((address.latitude === null) !== (address.longitude === null)) problems.latitude = "The pinned location is incomplete.";
  if (address.latitude !== null && Math.abs(address.latitude) > 90) problems.latitude = "The pinned location is invalid.";
  if (address.longitude !== null && Math.abs(address.longitude) > 180) problems.longitude = "The pinned location is invalid.";
  return problems;
}

/** English country name for a code ("ID" → "Indonesia"), or the code when unknown. */
export function countryNameOf(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The lines a courier label needs, e.g. for the admin and the owner email. */
export function formatAddressLines(address: ShippingAddress, countryName?: string): string[] {
  const area = [address.subdistrict, address.district].filter(Boolean).join(", ");
  const region = [address.city, address.province].filter(Boolean).join(", ");
  return [
    address.street,
    area,
    [region, address.postalCode].filter(Boolean).join(" "),
    countryName ?? countryNameOf(address.country),
    address.landmark ? `Patokan / landmark: ${address.landmark}` : "",
  ].filter(Boolean);
}

/** Google Maps link of the pinned spot, when the customer shared one. */
export function addressMapLink(address: Pick<ShippingAddress, "latitude" | "longitude">): string | null {
  if (address.latitude == null || address.longitude == null) return null;
  return `https://www.google.com/maps?q=${address.latitude},${address.longitude}`;
}

/** Reads the address stored on an order; null for older orders placed before addresses were asked. */
export function parseShippingAddress(serialized: string | null | undefined): ShippingAddress | null {
  if (!serialized) return null;
  try {
    const value = JSON.parse(serialized) as Partial<ShippingAddress> | null;
    return value && typeof value === "object" && value.street && value.city ? emptyAddress(value) : null;
  } catch {
    return null;
  }
}
