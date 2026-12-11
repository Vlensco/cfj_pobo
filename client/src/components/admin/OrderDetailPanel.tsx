import { CustomizationBadges } from "@/components/orders/CustomizationBadges";
import {
  AdminOrder,
  customerPaysLabel,
  parseRequestedPieces,
  paymentStatusOf,
  type PieceImages,
  type RequestedPiece,
  realEmail,
  timeLeftToPay,
  whatsappLink,
} from "@/lib/adminOrders";
import { formatPrice } from "@/lib/money";
import { PAYMENT_STATUS_LABELS, paymentDueAt, paymentMethodLabel } from "@shared/orderPayments";
import { addressMapLink, formatAddressLines, parseShippingAddress } from "@shared/addresses";
import { Ban, CheckCircle2, Copy, ExternalLink, Mail, MapPin, MessageCircle, PackageOpen, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";
import { OrderShippingForm, type ShippingUpdate } from "./OrderShippingForm";
import { PhotoLightbox } from "./PhotoLightbox";

type Props = {
  order: AdminOrder | null;
  isSaving: boolean;
  readOnly: boolean;
  onClose: () => void;
  onSave: (update: ShippingUpdate) => void;
  onMarkPaid: (order: AdminOrder) => void;
  onCancel: (order: AdminOrder) => void;
  onResendShippingEmail?: (order: AdminOrder) => void;
};

const formatDateTime = (date: Date | string) =>
  new Date(date).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

type Photo = { key: string; src: string; label: string; detail?: string; main?: boolean };

/** Where the order ships, ready to copy onto a courier label. */
function ShipToSection({ order }: { order: AdminOrder }) {
  const address = parseShippingAddress(order.shippingAddress);
  if (!address) {
    return (
      <div className="detail-section">
        <p className="detail-label">Ship to</p>
        <p className="customer-note ship-to-missing">No delivery address on this order. Ask the customer before shipping.</p>
      </div>
    );
  }
  const lines = [`${address.recipientName} · ${address.phone}`, ...formatAddressLines(address)];
  const map = addressMapLink(address);
  const copy = () =>
    navigator.clipboard
      .writeText(lines.join("\n"))
      .then(() => toast.success("Address copied"))
      .catch(() => toast.error("Could not copy the address"));
  return (
    <div className="detail-section">
      <p className="detail-label">Ship to{address.label ? ` · ${address.label}` : ""}</p>
      <p className="customer-note">{lines.join("\n")}</p>
      <div className="detail-contact-buttons">
        <button type="button" className="contact-button" onClick={copy}>
          <Copy size={14} /> Copy address
        </button>
        {map && (
          <a href={map} target="_blank" rel="noopener noreferrer" className="contact-button">
            <MapPin size={14} /> Pinned location
          </a>
        )}
      </div>
    </div>
  );
}

/** The shirt photo plus the patch and nameset going on it; a click enlarges one in a zoomable viewer. */
function PiecePhotos({ piece, images }: { piece: RequestedPiece; images?: PieceImages }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  if (!images) return null;
  const { nameset, patch } = piece.customization ?? {};
  const photos: Photo[] = [];
  if (images.product) photos.push({ key: "product", src: images.product, label: piece.name, detail: `${piece.color} · ${piece.size}`, main: true });
  if (patch && images.patch) photos.push({ key: "patch", src: images.patch, label: "Patch", detail: patch.name });
  if (nameset && images.nameset) {
    const isReady = nameset.mode === "ready";
    photos.push({
      key: "nameset",
      src: images.nameset,
      label: isReady ? "Nameset" : "Font ref",
      detail: isReady ? nameset.name : `${nameset.name} #${nameset.number}`,
    });
  }
  if (!photos.length) return null;

  return (
    <div className="piece-photos">
      {photos.map((photo, photoIndex) => (
        <button
          type="button"
          key={photo.key}
          onClick={() => setOpenIndex(photoIndex)}
          className={`piece-photo${photo.main ? " is-main" : ""}`}
          title={`Enlarge ${photo.detail ? `${photo.label}: ${photo.detail}` : photo.label}`}
        >
          <img src={photo.src} alt={photo.detail ? `${photo.label}: ${photo.detail}` : photo.label} loading="lazy" />
          {!photo.main && (
            <em>
              {photo.label}
              {photo.detail && <i>{photo.detail}</i>}
            </em>
          )}
        </button>
      ))}
      <PhotoLightbox photos={photos} index={openIndex} onIndexChange={setOpenIndex} />
    </div>
  );
}

/** Side panel with the selected order's payment, customer, pieces, note, and shipping editor. */
export function OrderDetailPanel({ order, isSaving, readOnly, onClose, onSave, onMarkPaid, onCancel, onResendShippingEmail }: Props) {
  if (!order) {
    return (
      <aside className="order-detail" aria-live="polite">
        <div className="detail-placeholder">
          <PackageOpen size={29} strokeWidth={1.2} />
          <p>Select an order to view its payment, customer details and pieces.</p>
        </div>
      </aside>
    );
  }

  const payment = paymentStatusOf(order);
  const customerPays = customerPaysLabel(order);
  const isUnpaid = payment === "pending" || payment === "expired";
  const whatsapp = whatsappLink(order);
  const email = realEmail(order.email);
  const timeLeft = payment === "pending" ? timeLeftToPay(order) : null;

  return (
    <aside className="order-detail" aria-live="polite">
      <div className="detail-title">
        <div>
          <p className="eyebrow">{order.reference}</p>
          <h2>{order.customerName}</h2>
        </div>
        <button className="icon-button" aria-label="Close order detail" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      <div className="detail-payment">
        <div className="detail-payment-head">
          <span className={`payment-badge ${payment}`}>{PAYMENT_STATUS_LABELS[payment]}</span>
          <span>{paymentMethodLabel(order.reference)}</span>
        </div>
        <dl>
          <dt>Ordered</dt>
          <dd>{formatDateTime(order.createdAt)}</dd>
          {payment === "paid" && order.paidAt && (
            <>
              <dt>Paid</dt>
              <dd>{formatDateTime(order.paidAt)}</dd>
            </>
          )}
          {isUnpaid && (
            <>
              <dt>{payment === "pending" ? "Pay before" : "Expired"}</dt>
              <dd>
                {formatDateTime(paymentDueAt(order))}
                {timeLeft ? ` · ${timeLeft}` : ""}
              </dd>
            </>
          )}
        </dl>
        {isUnpaid && !readOnly && (
          <div className="detail-payment-actions">
            <button type="button" onClick={() => onMarkPaid(order)} disabled={isSaving}>
              <CheckCircle2 size={14} /> Mark as paid
            </button>
            <button type="button" className="danger" onClick={() => onCancel(order)} disabled={isSaving}>
              <Ban size={14} /> Cancel order
            </button>
          </div>
        )}
      </div>

      <div className="detail-contact">
        <div className="detail-contact-buttons">
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="contact-button whatsapp">
              <MessageCircle size={14} /> WhatsApp
            </a>
          )}
          {email && (
            <a href={`mailto:${email}?subject=${encodeURIComponent(`Your CFJ order ${order.reference}`)}`} className="contact-button">
              <Mail size={14} /> Email
            </a>
          )}
        </div>
        {email && <a href={`mailto:${email}`}>{email}</a>}
        {whatsapp && (
          <a href={`tel:${order.phone}`}>
            <Phone size={13} /> {order.phone}
          </a>
        )}
        <a
          href={`/track?ref=${encodeURIComponent(order.reference)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="detail-tracking-link"
        >
          Customer tracking page <ExternalLink size={12} />
        </a>
      </div>

      <ShipToSection order={order} />

      <div className="detail-section">
        <p className="detail-label">Pieces</p>
        {parseRequestedPieces(order.items).map((piece, index) => (
          <div className="requested-piece-block" key={`${piece.productId}-${piece.color}-${piece.size}-${index}`}>
            <div className="requested-piece">
              <div className="requested-piece-info">
                <span>
                  <strong>
                    {piece.quantity}× {piece.name}
                  </strong>
                  <small>
                    {piece.color} · {piece.size}
                  </small>
                </span>
                <CustomizationBadges customization={piece.customization} />
              </div>
              <b>{formatPrice(piece.lineTotal)}</b>
            </div>
            <PiecePhotos piece={piece} images={order.pieceImages?.[index]} />
          </div>
        ))}
        <div className="detail-total">
          <span>Total</span>
          <strong>{formatPrice(order.subtotal)}</strong>
        </div>
        {customerPays && (
          <div className="detail-total detail-customer-pays">
            <span>Customer transfers</span>
            <strong>{customerPays}</strong>
          </div>
        )}
      </div>

      {order.notes && (
        <div className="detail-section">
          <p className="detail-label">Notes</p>
          <p className="customer-note">{order.notes}</p>
        </div>
      )}

      <OrderShippingForm
        order={order}
        isPending={isSaving}
        disabled={readOnly}
        onSave={onSave}
        onResendEmail={onResendShippingEmail ? () => onResendShippingEmail(order) : undefined}
      />
    </aside>
  );
}
