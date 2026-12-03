import { addressRouter } from "./addresses";
import { adminOrderRouter } from "./adminOrders";
import { adminProductRouter } from "./adminProducts";
import { adminWiseRouter } from "./adminWise";
import { analyticsRouter } from "./analytics";
import { authRouter } from "./auth";
import { catalogRouter } from "./catalog";
import { midtransRouter } from "./midtrans";
import { nowpaymentsRouter } from "./nowpayments";
import { orderRequestRouter } from "./orderRequests";
import { regionRouter } from "./region";
import { stripeRouter } from "./stripe";
import { wiseRouter } from "./wise";
import { systemRouter } from "../_core/systemRouter";
import { router } from "../_core/trpc";

export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  addresses: addressRouter,
  adminOrders: adminOrderRouter,
  adminProducts: adminProductRouter,
  adminWise: adminWiseRouter,
  analytics: analyticsRouter,
  orderRequests: orderRequestRouter,
  stripe: stripeRouter,
  wise: wiseRouter,
  catalog: catalogRouter,
  crypto: nowpaymentsRouter,
  midtrans: midtransRouter,
  region: regionRouter,
});

export type AppRouter = typeof appRouter;
