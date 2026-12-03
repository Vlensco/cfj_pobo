import { TRPCError } from "@trpc/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getOrderRequestByReference } from "../db";
import { recordOnlinePaymentOrder } from "../modules/orders/orderRequests";
import { convertIdrWithWise, getWiseBankAccount, getWiseCurrencies, isWiseConfigured } from "../modules/payments/wise";
import { assertPaymentMethodAllowed } from "../modules/payments/paymentAccess";
import {
  makeAmountUnique,
  WISE_AMOUNT_NOTE as AMOUNT_NOTE,
  WISE_REFERENCE_PREFIX as REFERENCE_PREFIX,
} from "../modules/payments/wiseMatching";
import { loadPendingWiseOrders } from "../modules/payments/wiseSync";
import { requireShippingAddress, shippingAddressIdSchema } from "./addresses";
import { cartItemsSchema, priceCart } from "./cart";

function toWiseError(error: unknown, fallback: string): TRPCError {
  if (error instanceof TRPCError) return error;
  console.error("[Wise]", error);
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error instanceof Error ? error.message : fallback });
}

async function buildInstructions(reference: string, amount: number, currency: string) {
  const account = await getWiseBankAccount(currency);
  return { reference, amount, ...account };
}

export const wiseRouter = router({
  config: publicProcedure.query(() => ({ enabled: isWiseConfigured(), currencies: getWiseCurrencies() })),

  /** Records the order and returns the bank details and exact amount the customer transfers. */
  createTransfer: protectedProcedure
    .input(
      z.object({
        items: cartItemsSchema,
        currency: z.string().length(3),
        customerName: z.string().trim().max(120).optional(),
        customerEmail: z.string().email().optional(),
        shippingAddressId: shippingAddressIdSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const currency = input.currency.toUpperCase();
      if (!isWiseConfigured()) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Wise payments are not available right now." });
      }
      assertPaymentMethodAllowed(ctx.user, "wise");
      const shippingAddress = await requireShippingAddress(ctx.user.openId, input.shippingAddressId);
      if (!getWiseCurrencies().includes(currency)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Payments in ${currency} are not accepted.` });
      }

      const { lines, subtotal, idrPerUsd } = priceCart(input.items);
      const reference = `${REFERENCE_PREFIX}${nanoid(8).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`;

      try {
        const converted = await convertIdrWithWise(subtotal, currency, idrPerUsd);
        const rate = converted.rate;
        // A few extra cents make the amount unique among unpaid orders, so a transfer that is
        // missing the reference can still be traced to this order.
        const amount = makeAmountUnique(converted.amount, currency, await loadPendingWiseOrders());
        const instructions = await buildInstructions(reference, amount, currency);

        await recordOnlinePaymentOrder({
          reference,
          customerName: input.customerName || ctx.user?.name || undefined,
          email: input.customerEmail || ctx.user?.email || undefined,
          phone: ctx.user.phone || shippingAddress.phone,
          shippingAddress,
          notes: [
            "Payment: Wise bank transfer (awaiting payment, confirm in Wise before processing).",
            `Wise transfer amount: ${amount.toFixed(2)} ${currency}`,
            `Rate: 1 IDR = ${rate} ${currency}`,
          ].join("\n"),
          lines,
          subtotal,
          currency: "IDR",
          status: "new",
          userOpenId: ctx.user?.openId,
        });

        return instructions;
      } catch (error) {
        throw toWiseError(error, "The Wise payment could not be started.");
      }
    }),

  /** Shows the transfer instructions of an unpaid Wise order again. */
  instructions: publicProcedure.input(z.object({ reference: z.string().trim().max(32) })).query(async ({ input }) => {
    const reference = input.reference.toUpperCase();
    const order = reference.startsWith(REFERENCE_PREFIX) ? await getOrderRequestByReference(reference) : null;
    const match = order?.notes?.match(AMOUNT_NOTE);
    if (!order || !match) throw new TRPCError({ code: "NOT_FOUND", message: "Wise order not found." });

    try {
      return { ...(await buildInstructions(order.reference, Number(match[1]), match[2])), isPaid: order.paymentStatus === "paid" };
    } catch (error) {
      throw toWiseError(error, "The Wise bank details could not be loaded.");
    }
  }),
});
