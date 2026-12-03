import { TRPCError } from "@trpc/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { getAppOrigin } from "../_core/security";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getOrderRequestByReference } from "../db";
import { recordOnlinePaymentOrder } from "../modules/orders/orderRequests";
import { createSnapTransaction, getTransactionStatus, isMidtransConfigured } from "../modules/payments/midtrans";
import { applyMidtransStatus, MIDTRANS_REFERENCE_PREFIX } from "../modules/payments/midtransOrders";
import { assertPaymentMethodAllowed } from "../modules/payments/paymentAccess";
import { requireShippingAddress, shippingAddressIdSchema } from "./addresses";
import { cartItemsSchema, priceCart } from "./cart";

export const midtransRouter = router({
  config: publicProcedure.query(() => ({ enabled: isMidtransConfigured() })),

  /** Records the order and returns the Midtrans payment page the customer is sent to. */
  createTransaction: protectedProcedure
    .input(
      z.object({
        items: cartItemsSchema,
        customerName: z.string().trim().max(120).optional(),
        customerEmail: z.string().email().optional(),
        shippingAddressId: shippingAddressIdSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isMidtransConfigured()) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Midtrans payments are not available right now." });
      }
      assertPaymentMethodAllowed(ctx.user, "midtrans");
      const shippingAddress = await requireShippingAddress(ctx.user.openId, input.shippingAddressId);

      const { lines, subtotal } = priceCart(input.items);
      const reference = `${MIDTRANS_REFERENCE_PREFIX}${nanoid(8).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`;
      const customerName = input.customerName || ctx.user?.name || undefined;
      const email = input.customerEmail || ctx.user?.email || undefined;
      const origin = getAppOrigin(ctx.req);

      try {
        const { redirectUrl } = await createSnapTransaction({
          orderId: reference,
          grossAmount: subtotal,
          customer: { name: customerName, email, phone: shippingAddress.phone },
          finishUrl: `${origin}/order-success?provider=midtrans&ref=${reference}`,
        });

        await recordOnlinePaymentOrder({
          reference,
          customerName,
          email,
          phone: ctx.user.phone || shippingAddress.phone,
          shippingAddress,
          notes: "Payment: Midtrans (QRIS / VA / e-wallet / card). Marked paid automatically once Midtrans settles.",
          lines,
          subtotal,
          currency: "IDR",
          status: "new",
          userOpenId: ctx.user?.openId,
        });

        return { reference, redirectUrl };
      } catch (error) {
        console.error("[Midtrans] Could not start a payment:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The Midtrans payment could not be started." });
      }
    }),

  /**
   * Payment state for the order confirmation page. An unpaid order is re-checked with Midtrans,
   * so the page still turns paid when the notification has not arrived (yet).
   */
  status: publicProcedure.input(z.object({ reference: z.string().trim().max(32) })).query(async ({ input }) => {
    const reference = input.reference.toUpperCase();
    const order = reference.startsWith(MIDTRANS_REFERENCE_PREFIX) ? await getOrderRequestByReference(reference) : null;
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Midtrans order not found." });

    if (order.paymentStatus === "paid") return { reference, amount: order.subtotal, isPaid: true };

    try {
      const status = await getTransactionStatus(reference);
      const result = status ? await applyMidtransStatus(status) : "pending";
      return { reference, amount: order.subtotal, isPaid: result === "paid" || result === "already_paid" };
    } catch (error) {
      console.warn("[Midtrans] Status check failed:", error);
      return { reference, amount: order.subtotal, isPaid: false };
    }
  }),
});
