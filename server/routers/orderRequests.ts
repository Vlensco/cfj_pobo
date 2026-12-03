import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { isSelfDeclaredCustomer } from "../_core/sdk";
import { notifyOrderPlaced } from "../modules/notifications/orderNotifications";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { createOrderRequest, getCustomerOrders, getOrderTrackingDetails } from "../modules/orders/orderRequests";
import { requireShippingAddress, shippingAddressIdSchema } from "./addresses";
import { cartItemsSchema } from "./cart";

const referenceSchema = z.string().trim().min(1, "Order reference is required").max(64);

const requestInput = z.object({
  customerName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(320),
  phone: z.string().trim().min(6).max(40),
  notes: z.string().trim().max(2000).optional(),
  items: cartItemsSchema,
  shippingAddressId: shippingAddressIdSchema,
});

export const orderRequestRouter = router({
  create: protectedProcedure.input(requestInput).mutation(async ({ ctx, input }) => {
    const { shippingAddressId, ...request } = input;
    const shippingAddress = await requireShippingAddress(ctx.user.openId, shippingAddressId);
    let created;
    try {
      created = await createOrderRequest({ ...request, shippingAddress, userOpenId: ctx.user.openId });
    } catch (error) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: error instanceof Error ? error.message : "Your request could not be saved.",
      });
    }

    notifyOrderPlaced({
      reference: created.reference,
      customerName: input.customerName,
      email: input.email,
      phone: input.phone,
      subtotal: created.subtotal,
      lines: created.lines,
      notes: input.notes,
      shippingAddress,
    });

    return { reference: created.reference, subtotal: created.subtotal };
  }),

  track: publicProcedure.input(z.object({ reference: referenceSchema })).query(async ({ input }) => {
    const details = await getOrderTrackingDetails(input.reference);
    if (!details) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `Order reference "${input.reference}" was not found. Please check your reference code and try again.`,
      });
    }
    return details;
  }),

  /** Order history of the signed-in account. Visitors who are not signed in get nothing. */
  myOrders: publicProcedure.query(async ({ ctx }) => {
    if (!ctx.user) return [];
    // Customer accounts use an unverified email, so they only see orders the
    // account itself placed. A proven email (OAuth sign-in) also matches by email.
    const verifiedEmail = !isSelfDeclaredCustomer(ctx.user) ? ctx.user.email : null;
    return getCustomerOrders({ userOpenId: ctx.user.openId, verifiedEmail });
  }),
});
