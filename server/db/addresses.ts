import { and, asc, count, desc, eq, ne } from "drizzle-orm";
import { customerAddresses, type CustomerAddress } from "../../drizzle/schema";
import { MAX_SAVED_ADDRESSES, type SavedAddress, type ShippingAddress } from "../../shared/addresses";
import { getDb } from "./client";

// -------------------------------------------------------------
// Customer address book
// -------------------------------------------------------------

function toSavedAddress(row: CustomerAddress): SavedAddress {
  return {
    id: row.id,
    isDefault: row.isDefault,
    label: row.label,
    recipientName: row.recipientName,
    phone: row.phone,
    country: row.country,
    province: row.province,
    city: row.city,
    district: row.district,
    subdistrict: row.subdistrict,
    postalCode: row.postalCode,
    street: row.street,
    landmark: row.landmark,
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("Your addresses are unavailable right now. Please try again shortly.");
  return db;
}

/** The account's addresses, default first. */
export async function listCustomerAddresses(userOpenId: string): Promise<SavedAddress[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(customerAddresses)
    .where(eq(customerAddresses.userOpenId, userOpenId))
    .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.updatedAt), asc(customerAddresses.id));
  return rows.map(toSavedAddress);
}

/** One address, only when it belongs to this account. */
export async function getCustomerAddress(userOpenId: string, id: number): Promise<SavedAddress | null> {
  const db = await requireDb();
  const [row] = await db
    .select()
    .from(customerAddresses)
    .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userOpenId, userOpenId)))
    .limit(1);
  return row ? toSavedAddress(row) : null;
}

/**
 * Adds an address, or updates one of the account's own when `id` is given. The first address
 * becomes the default, and `makeDefault` moves the default to this one.
 */
export async function saveCustomerAddress(
  userOpenId: string,
  address: ShippingAddress,
  options: { id?: number; makeDefault?: boolean } = {}
): Promise<SavedAddress> {
  const db = await requireDb();
  const fields = {
    label: address.label,
    recipientName: address.recipientName,
    phone: address.phone,
    country: address.country,
    province: address.province,
    city: address.city,
    district: address.district,
    subdistrict: address.subdistrict,
    postalCode: address.postalCode,
    street: address.street,
    landmark: address.landmark,
    latitude: address.latitude ?? null,
    longitude: address.longitude ?? null,
    updatedAt: new Date(),
  };

  return db.transaction(async tx => {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(customerAddresses)
      .where(eq(customerAddresses.userOpenId, userOpenId));

    let saved: CustomerAddress | undefined;
    if (options.id) {
      [saved] = await tx
        .update(customerAddresses)
        .set(fields)
        .where(and(eq(customerAddresses.id, options.id), eq(customerAddresses.userOpenId, userOpenId)))
        .returning();
      if (!saved) throw new Error("This address was not found.");
    } else {
      if (Number(total) >= MAX_SAVED_ADDRESSES) {
        throw new Error(`You can save up to ${MAX_SAVED_ADDRESSES} addresses. Remove one first.`);
      }
      [saved] = await tx
        .insert(customerAddresses)
        .values({ ...fields, userOpenId, isDefault: Number(total) === 0 })
        .returning();
    }

    if (options.makeDefault && !saved.isDefault) {
      await tx
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(and(eq(customerAddresses.userOpenId, userOpenId), ne(customerAddresses.id, saved.id)));
      [saved] = await tx.update(customerAddresses).set({ isDefault: true }).where(eq(customerAddresses.id, saved.id)).returning();
    }
    return toSavedAddress(saved);
  });
}

/** Makes one of the account's addresses the default. */
export async function setDefaultCustomerAddress(userOpenId: string, id: number): Promise<boolean> {
  const db = await requireDb();
  return db.transaction(async tx => {
    const [target] = await tx
      .select({ id: customerAddresses.id })
      .from(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userOpenId, userOpenId)))
      .limit(1);
    if (!target) return false;
    await tx.update(customerAddresses).set({ isDefault: false }).where(eq(customerAddresses.userOpenId, userOpenId));
    await tx.update(customerAddresses).set({ isDefault: true }).where(eq(customerAddresses.id, id));
    return true;
  });
}

/** Removes one of the account's addresses; when it was the default, the newest other one takes over. */
export async function deleteCustomerAddress(userOpenId: string, id: number): Promise<boolean> {
  const db = await requireDb();
  return db.transaction(async tx => {
    const [removed] = await tx
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userOpenId, userOpenId)))
      .returning();
    if (!removed) return false;
    if (removed.isDefault) {
      const [next] = await tx
        .select({ id: customerAddresses.id })
        .from(customerAddresses)
        .where(eq(customerAddresses.userOpenId, userOpenId))
        .orderBy(desc(customerAddresses.updatedAt))
        .limit(1);
      if (next) await tx.update(customerAddresses).set({ isDefault: true }).where(eq(customerAddresses.id, next.id));
    }
    return true;
  });
}
