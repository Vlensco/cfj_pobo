import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { ShippingAddress } from "../../shared/addresses";
import { addressInputSchema, isCompleteAddress } from "./addressSchema";
import * as db from "../db";
import { protectedProcedure, router } from "../_core/trpc";

const idSchema = z.number().int().positive();

function asBadRequest(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  console.warn("[Addresses]", error);
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: error instanceof Error ? error.message : "Your address could not be saved.",
  });
}

/**
 * The delivery address an order ships to: one of the signed-in account's saved addresses.
 * Every checkout calls this, so no order can be placed without a complete address.
 */
export async function requireShippingAddress(userOpenId: string, addressId: number): Promise<ShippingAddress> {
  const saved = await db.getCustomerAddress(userOpenId, addressId).catch(asBadRequest);
  if (!saved) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a delivery address before paying." });
  }
  const { id: _id, isDefault: _isDefault, ...address } = saved;
  // Re-check addresses saved before a rule was tightened, so the courier always gets a full address.
  if (!isCompleteAddress(address)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Your delivery address is incomplete. Edit it and fill in every field before paying.",
    });
  }
  return address;
}

/** Checkout input field naming the saved address to ship to. */
export const shippingAddressIdSchema = idSchema;

export const addressRouter = router({
  list: protectedProcedure.query(({ ctx }) => db.listCustomerAddresses(ctx.user.openId).catch(asBadRequest)),

  /** Adds an address, or edits one of the account's own when `id` is given. */
  save: protectedProcedure
    .input(z.object({ id: idSchema.optional(), makeDefault: z.boolean().optional(), address: addressInputSchema }))
    .mutation(({ ctx, input }) =>
      db
        .saveCustomerAddress(ctx.user.openId, input.address, { id: input.id, makeDefault: input.makeDefault })
        .catch(asBadRequest)
    ),

  setDefault: protectedProcedure.input(z.object({ id: idSchema })).mutation(async ({ ctx, input }) => {
    const done = await db.setDefaultCustomerAddress(ctx.user.openId, input.id).catch(asBadRequest);
    if (!done) throw new TRPCError({ code: "NOT_FOUND", message: "This address was not found." });
    return { id: input.id };
  }),

  remove: protectedProcedure.input(z.object({ id: idSchema })).mutation(async ({ ctx, input }) => {
    const done = await db.deleteCustomerAddress(ctx.user.openId, input.id).catch(asBadRequest);
    if (!done) throw new TRPCError({ code: "NOT_FOUND", message: "This address was not found." });
    return { id: input.id };
  }),
});
