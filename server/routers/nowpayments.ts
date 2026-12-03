import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getAppOrigin } from "../_core/security";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getOrderRequestByReference } from "../db";
import { createCryptoInvoice } from "../modules/payments/nowpayments";
import { describeOrderLine, recordOnlinePaymentOrder } from "../modules/orders/orderRequests";
import { assertPaymentMethodAllowed } from "../modules/payments/paymentAccess";
import { requireShippingAddress, shippingAddressIdSchema } from "./addresses";
import { cartItemsSchema, priceCart } from "./cart";

/** NOWPayments caps `order_description`; keep the summary well inside it. */
const MAX_DESCRIPTION_LENGTH = 480;

export const nowpaymentsRouter = router({
  createInvoice: protectedProcedure
    .input(
      z.object({
        items: cartItemsSchema,
        customerEmail: z.string().email().optional(),
        shippingAddressId: shippingAddressIdSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertPaymentMethodAllowed(ctx.user, "crypto");
      const shippingAddress = await requireShippingAddress(ctx.user.openId, input.shippingAddressId);
      const { lines, subtotal, idrPerUsd } = priceCart(input.items);
      const orderDescription = lines
        .map(line => `${line.quantity}x ${describeOrderLine(line)}`)
        .join(", ")
        .slice(0, MAX_DESCRIPTION_LENGTH);
      const origin = getAppOrigin(ctx.req);
      const orderId = `TR-CRYPTO-${Date.now().toString(36).toUpperCase()}`;
      const customerEmail = input.customerEmail || ctx.user?.email || undefined;

      const invoice = await createCryptoInvoice({
        amount: subtotal,
        idrPerUsd,
        orderId,
        orderDescription,
        customerEmail,
        successUrl: `${origin}/order-success?provider=nowpayments&order_id=${orderId}`,
        cancelUrl: `${origin}/shop?checkout_cancelled=true`,
        ipnCallbackUrl: `${origin}/api/nowpayments/webhook`,
      });

      // Mirror into order_requests so it shows up in the admin dashboard and live tracking right away.
      try {
        await recordOnlinePaymentOrder({
          reference: orderId,
          customerName: ctx.user?.name ?? undefined,
          email: customerEmail,
          phone: ctx.user.phone || shippingAddress.phone,
          shippingAddress,
          notes: `NOWPayments Invoice: ${invoice.id}`,
          lines,
          subtotal,
          currency: "IDR",
          status: "new",
          // Links the order to the account so it shows under "My Orders".
          userOpenId: ctx.user?.openId,
        });
      } catch (error) {
        console.warn("[NOWPayments] Failed to pre-record order_request:", error);
      }

      return { invoiceId: invoice.id, orderId: invoice.order_id, invoiceUrl: invoice.invoice_url };
    }),

  /**
   * Whether a crypto order is paid. NOWPayments sends customers back before the payment is
   * confirmed on-chain, so the confirmation page asks here instead of assuming success.
   */
  status: publicProcedure.input(z.object({ reference: z.string().trim().max(40) })).query(async ({ input }) => {
    const reference = input.reference.toUpperCase();
    const order = reference.startsWith("TR-CRYPTO-") ? await getOrderRequestByReference(reference) : null;
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Crypto order not found." });
    return { reference, isPaid: order.paymentStatus === "paid" };
  }),
});
