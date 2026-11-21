import { trpc } from "@/lib/trpc";
import { Check, EyeOff, Landmark, LoaderCircle, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type Filter = "open" | "matched" | "ignored";

const FILTER_LABELS: Record<Filter, string> = {
  open: "Needs review",
  matched: "Matched",
  ignored: "Other incoming",
};

const STATUS_LABELS: Record<string, string> = {
  suggested: "Suggested match",
  review: "Needs review",
  matched: "Matched",
  ignored: "Not a shop payment",
};

const formatDateTime = (value: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(
    new Date(value)
  );

/**
 * Incoming Wise transfers. Payments with the order reference settle their order automatically;
 * the rest are listed here so an admin can link them to an order or set them aside.
 */
export function WisePaymentsPanel() {
  const [filter, setFilter] = useState<Filter>("open");
  const [assignTo, setAssignTo] = useState<Record<number, string>>({});
  const utils = trpc.useUtils();
  const list = trpc.adminWise.list.useQuery({ filter }, { refetchInterval: 60 * 1000 });

  const refresh = () => {
    utils.adminWise.list.invalidate();
    utils.adminOrders.list.invalidate();
  };
  const sync = trpc.adminWise.sync.useMutation({
    onSuccess: result => {
      refresh();
      toast.success(
        result.imported
          ? `${result.imported} new Wise payment(s): ${result.matched} matched, ${result.needsReview} to review.`
          : "No new Wise payments."
      );
    },
    onError: error => toast.error(error.message),
  });
  const approve = trpc.adminWise.approve.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Payment linked; the order is marked paid.");
    },
    onError: error => toast.error(error.message),
  });
  const ignore = trpc.adminWise.ignore.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Payment set aside.");
    },
    onError: error => toast.error(error.message),
  });

  const payments = list.data?.payments ?? [];
  const openCount = list.data?.openCount ?? 0;
  const busy = approve.isPending || ignore.isPending;

  return (
    <section className="wise-payments-panel" aria-label="Wise payments">
      <div className="wise-payments-head">
        <h2>
          <Landmark size={16} /> Wise payments
          {openCount > 0 && <span className="wise-payments-count">{openCount} to review</span>}
        </h2>
        <div className="wise-payments-actions">
          <div className="status-filters">
            {(Object.keys(FILTER_LABELS) as Filter[]).map(value => (
              <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>
                {FILTER_LABELS[value]}
              </button>
            ))}
          </div>
          <button className="admin-export secondary" onClick={() => sync.mutate()} disabled={sync.isPending}>
            {sync.isPending ? <LoaderCircle size={15} className="button-spinner" /> : <RefreshCw size={15} />}
            Check Wise now
          </button>
        </div>
      </div>

      {list.isLoading ? (
        <p className="wise-payments-empty">Loading Wise payments…</p>
      ) : payments.length === 0 ? (
        <p className="wise-payments-empty">
          {filter === "open"
            ? "Nothing to review. Payments with the order reference are matched automatically."
            : "No payments here yet."}
        </p>
      ) : (
        <ul className="wise-payments-list">
          {payments.map(payment => (
            <li key={payment.id} className={`wise-payment is-${payment.status}`}>
              <div className="wise-payment-main">
                <strong>
                  {payment.amount} {payment.currency}
                </strong>
                <span>{payment.senderName || "Unknown sender"}</span>
                <span className="wise-payment-meta">
                  {formatDateTime(payment.receivedAt)} · Reference: “{payment.paymentReference || "none"}” · {payment.wiseReference}
                </span>
                {payment.note && <span className="wise-payment-note">{payment.note}</span>}
              </div>

              <div className="wise-payment-side">
                <span className={`wise-payment-status is-${payment.status}`}>{STATUS_LABELS[payment.status]}</span>
                {payment.orderReference && <span className="wise-payment-order">Order {payment.orderReference}</span>}

                {payment.status !== "matched" && (
                  <div className="wise-payment-controls">
                    <input
                      aria-label={`Order reference for ${payment.wiseReference}`}
                      placeholder="TR-WS-…"
                      value={assignTo[payment.id] ?? payment.orderReference ?? ""}
                      onChange={event => setAssignTo(current => ({ ...current, [payment.id]: event.target.value }))}
                    />
                    <button
                      className="primary-button"
                      disabled={busy || !(assignTo[payment.id] ?? payment.orderReference)}
                      onClick={() =>
                        approve.mutate({ id: payment.id, orderReference: (assignTo[payment.id] ?? payment.orderReference ?? "").trim() })
                      }
                    >
                      <Check size={14} /> {payment.status === "suggested" ? "Confirm" : "Link & mark paid"}
                    </button>
                    {payment.status !== "ignored" && (
                      <button className="secondary-button" disabled={busy} onClick={() => ignore.mutate({ id: payment.id })}>
                        <EyeOff size={14} /> Not a shop payment
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
