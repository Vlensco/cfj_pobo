import { AdminOrder, FULFILLMENT_STAGES, OrderRequestStatus, realEmail, resolveFulfillmentStage } from "@/lib/adminOrders";
import { Copy, ExternalLink, LoaderCircle, Mail, Save, Truck } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";

export type ShippingUpdate = {
  id: number;
  status: OrderRequestStatus;
  fulfillmentStage: string;
  courierName: string;
  trackingNumber: string;
  trackingUrl: string;
};

type Props = {
  order: AdminOrder;
  onSave: (update: ShippingUpdate) => void;
  /** Emails the customer the saved resi again; shown once the order is shipped with a resi. */
  onResendEmail?: () => void;
  isPending: boolean;
  disabled: boolean;
};

const CUSTOM_COURIER = "custom";
const COURIER_PRESETS = [
  { name: "JNE Express", url: "https://www.jne.co.id/tracking" },
  { name: "SiCepat Express", url: "https://sicepat.com/checkAwb" },
  { name: "J&T Express", url: "https://jet.co.id/track" },
  { name: "DHL Express", url: "https://www.dhl.com/en/express/tracking.html" },
  { name: "FedEx", url: "https://www.fedex.com/fedextrack/" },
  { name: "Lion Parcel", url: "https://lionparcel.com/track" },
  { name: "Anteraja", url: "https://anteraja.id/tracking" },
  { name: "POS Indonesia", url: "https://www.posindonesia.co.id/en/tracking" },
];
const DEFAULT_COURIER = COURIER_PRESETS[0];
/** Stages before the parcel leaves: saving a resi from one of them marks the order shipped. */
const BEFORE_SHIPPING = new Set(["placed", "in_packaging"]);

/**
 * Courier, resi and fulfilment stage of one order. Our own order reference is shown read-only
 * (the customer tracks with it on our site); the resi is the courier's number, typed in here.
 * Shipping with a resi emails the customer both tracking links (see server orderShipping.ts).
 */
export function OrderShippingForm({ order, onSave, onResendEmail, isPending, disabled }: Props) {
  const [courier, setCourier] = useState(order.courierName || DEFAULT_COURIER.name);
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || "");
  const [trackingUrl, setTrackingUrl] = useState(order.trackingUrl || DEFAULT_COURIER.url);
  const [stage, setStage] = useState(resolveFulfillmentStage(order));
  const [resiMissing, setResiMissing] = useState(false);

  // Reload the form whenever another order is selected or this one is updated.
  useEffect(() => {
    setCourier(order.courierName || DEFAULT_COURIER.name);
    setTrackingNumber(order.trackingNumber || "");
    setTrackingUrl(order.trackingUrl || DEFAULT_COURIER.url);
    setStage(resolveFulfillmentStage(order));
    setResiMissing(false);
  }, [order.id, order.status, order.courierName, order.trackingNumber, order.trackingUrl, order.fulfillmentStage]);

  const locked = disabled || isPending;
  const resi = trackingNumber.trim();
  const savedStage = resolveFulfillmentStage(order);
  const isShipped = savedStage === "dispatched" || savedStage === "delivered";
  // Saving a resi on an order not yet shipped marks it shipped, which emails the customer.
  const submitStage = resi && BEFORE_SHIPPING.has(stage) ? "dispatched" : stage;
  const willEmail =
    Boolean(resi) &&
    submitStage === "dispatched" &&
    (savedStage !== "dispatched" ||
      resi !== (order.trackingNumber || "").trim() ||
      courier.trim() !== (order.courierName || "").trim() ||
      trackingUrl.trim() !== (order.trackingUrl || "").trim());
  // Already shipped with this resi: saving again sends nothing, so offer to resend the email.
  const canResend = Boolean(onResendEmail) && isShipped && Boolean((order.trackingNumber || "").trim()) && !willEmail;

  const save = (nextStage: string) => {
    if (nextStage === "dispatched" && !resi) {
      setResiMissing(true);
      toast.error("Enter the courier's resi before marking the order as shipped.");
      return;
    }
    // The server derives the order status from the payment and the stage.
    onSave({
      id: order.id,
      status: order.status,
      fulfillmentStage: nextStage,
      courierName: courier.trim(),
      trackingNumber: resi,
      trackingUrl: trackingUrl.trim(),
    });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setStage(submitStage);
    save(submitStage);
  };

  // Changing the stage saves immediately (except "Shipped", which needs a resi first).
  const changeStage = (nextStage: string) => {
    setStage(nextStage);
    if (nextStage === "dispatched" && !resi) {
      setResiMissing(true);
      return;
    }
    save(nextStage);
  };

  const selectCourier = (name: string) => {
    const preset = COURIER_PRESETS.find(option => option.name === name);
    if (!preset) return;
    setCourier(preset.name);
    setTrackingUrl(preset.url);
  };

  const copyReference = () =>
    navigator.clipboard
      .writeText(order.reference)
      .then(() => toast.success("Order reference copied"))
      .catch(() => toast.error("Could not copy"));

  return (
    <form onSubmit={handleSubmit} className="shipping-form">
      <p className="detail-label">
        <Truck size={13} /> Shipping, Resi & Fulfillment
      </p>

      <div className="shipping-field">
        <div className="shipping-field-head">
          <label htmlFor="shipping-reference">Order reference (CFJ)</label>
          <a
            href={`/track?ref=${encodeURIComponent(order.reference)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="shipping-link"
          >
            Our tracking page <ExternalLink size={10} />
          </a>
        </div>
        <div className="shipping-readonly">
          <input id="shipping-reference" className="is-mono" type="text" value={order.reference} readOnly aria-readonly="true" />
          <button type="button" className="shipping-link" onClick={copyReference} aria-label="Copy order reference">
            <Copy size={12} />
          </button>
        </div>
      </div>

      <div className="shipping-field">
        <label htmlFor="shipping-stage">Shipping stage</label>
        <select
          id="shipping-stage"
          className="is-strong"
          aria-label="Shipping stage"
          value={stage}
          disabled={locked}
          onChange={event => changeStage(event.target.value)}
        >
          {FULFILLMENT_STAGES.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="shipping-field">
        <label htmlFor="shipping-courier">Courier / Ekspedisi</label>
        <select
          id="shipping-courier"
          value={COURIER_PRESETS.some(option => option.name === courier) ? courier : CUSTOM_COURIER}
          disabled={locked}
          onChange={event => selectCourier(event.target.value)}
        >
          {COURIER_PRESETS.map(option => (
            <option key={option.name} value={option.name}>
              {option.name}
            </option>
          ))}
          <option value={CUSTOM_COURIER}>Other / Custom Courier...</option>
        </select>
        <input
          type="text"
          aria-label="Courier name"
          placeholder="Courier Name (e.g. JNE YES, SiCepat BEST)"
          value={courier}
          disabled={locked}
          onChange={event => setCourier(event.target.value)}
        />
      </div>

      <div className={`shipping-field ${resiMissing && !resi ? "has-error" : ""}`}>
        <label htmlFor="shipping-waybill">Resi from the courier (Nomor Resi)</label>
        <input
          id="shipping-waybill"
          className="is-mono"
          type="text"
          placeholder="Paste the resi from the courier receipt (e.g. JP8912839210)"
          value={trackingNumber}
          disabled={locked}
          maxLength={120}
          onChange={event => {
            setTrackingNumber(event.target.value);
            setResiMissing(false);
          }}
        />
        {resiMissing && !resi && <small className="shipping-error">Enter the resi to mark this order as shipped.</small>}
      </div>

      <div className="shipping-field">
        <div className="shipping-field-head">
          <label htmlFor="shipping-url">Tracking Website URL (Link Cek Resi)</label>
          {/^https?:\/\//i.test(trackingUrl) && (
            <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className="shipping-link">
              Test Link <ExternalLink size={10} />
            </a>
          )}
        </div>
        <input
          id="shipping-url"
          type="url"
          placeholder="https://sicepat.com/checkAwb or tracking link"
          value={trackingUrl}
          disabled={locked}
          onChange={event => setTrackingUrl(event.target.value)}
        />
      </div>

      <p className={`shipping-hint ${willEmail ? "is-active" : ""}`}>
        <Mail size={12} />
        {willEmail
          ? isShipped
            ? "Saving emails the customer the corrected resi and tracking links."
            : "Saving marks the order as shipped and emails the customer the resi, the courier's tracking link and our tracking page."
          : canResend
            ? "This order is already shipped with this resi. Saving again does not email the customer; use \"Resend resi email\" below."
            : "Once the order is shipped with a resi, the customer is emailed the resi and both tracking links."}
      </p>

      <button type="submit" className={`shipping-save ${isPending ? "is-saving" : ""}`} disabled={locked}>
        {isPending ? <LoaderCircle size={14} className="button-spinner" /> : <Save size={14} />}
        {isPending ? "Saving..." : willEmail ? "Save resi & email customer" : "Save Dispatch & Resi"}
      </button>

      {canResend && (
        <button type="button" className="shipping-resend" onClick={onResendEmail} disabled={locked}>
          <Mail size={14} /> Resend resi email{realEmail(order.email) ? ` to ${order.email}` : ""}
        </button>
      )}
    </form>
  );
}
