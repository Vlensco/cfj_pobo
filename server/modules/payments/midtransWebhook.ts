import type { Request, Response } from "express";
import { readJsonBody } from "../../_core/webhooks";
import { getTransactionStatus, verifyMidtransSignature, type MidtransStatus } from "./midtrans";
import { applyMidtransStatus } from "./midtransOrders";

/**
 * Midtrans HTTP notification. The signature proves the call came from Midtrans; the status is then
 * re-read from the Midtrans API so a replayed or stale notification cannot mark an order paid.
 */
export async function midtransNotificationHandler(req: Request, res: Response) {
  let payload: MidtransStatus;
  try {
    payload = readJsonBody<MidtransStatus>(req);
  } catch {
    res.status(400).json({ error: "Invalid JSON" });
    return;
  }

  if (!verifyMidtransSignature(payload)) {
    console.warn("[Midtrans] Rejected a notification with an invalid signature for", payload.order_id);
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  try {
    const status = await getTransactionStatus(payload.order_id!);
    const result = status ? await applyMidtransStatus(status) : "unknown_order";
    console.log(`[Midtrans] ${payload.order_id}: ${status?.transaction_status ?? "unknown"} -> ${result}`);
    // Midtrans only needs a 200; unknown orders (e.g. dashboard test notifications) are acknowledged too.
    res.json({ received: true });
  } catch (error) {
    console.error("[Midtrans] Notification processing failed:", error);
    // A 5xx makes Midtrans retry the notification later.
    res.status(500).json({ error: "Processing failed" });
  }
}
