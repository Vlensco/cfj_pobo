import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure, router } from "../_core/trpc";
import {
  approveWisePayment,
  ignoreWisePayment,
  listWisePayments,
  syncWisePayments,
  WiseReviewError,
} from "../modules/payments/wiseSync";

const asBadRequest = (error: unknown): never => {
  if (error instanceof WiseReviewError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
  throw error;
};

/** Incoming Wise payments that need an admin's decision, and the actions to settle them. */
export const adminWiseRouter = router({
  list: adminProcedure
    .input(z.object({ filter: z.enum(["open", "matched", "ignored"]).default("open") }))
    .query(({ input }) => listWisePayments(input.filter)),

  /** Reads Wise right away instead of waiting for the next automatic check. */
  sync: adminProcedure.mutation(async () => {
    try {
      return await syncWisePayments();
    } catch (error) {
      console.warn("[Wise] Manual payment check failed:", error);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Wise could not be checked. Try again in a minute." });
    }
  }),

  approve: adminProcedure
    .input(z.object({ id: z.number().int().positive(), orderReference: z.string().trim().toUpperCase().min(4).max(32) }))
    .mutation(({ input }) => approveWisePayment(input.id, input.orderReference).catch(asBadRequest)),

  ignore: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(({ input }) => ignoreWisePayment(input.id).catch(asBadRequest)),
});
