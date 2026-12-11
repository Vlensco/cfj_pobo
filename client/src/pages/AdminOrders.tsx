import { useAuth } from "@/_core/hooks/useAuth";
import "@/components/admin/admin-orders.css";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { OrderDetailPanel } from "@/components/admin/OrderDetailPanel";
import {
  AddToBagTelemetryPanel,
  ChangeIndicator,
  PopularityPanel,
  TrendChart,
} from "@/components/admin/OrderInsights";
import { PaginationControl } from "@/components/PaginationControl";
import { productCatalog } from "@/data/catalog";
import { downloadOrderCsv, downloadOrderReport } from "@/lib/adminExport";
import { DATE_PRESETS, useAdminDateRange } from "@/lib/adminDateRange";
import {
  AdminOrder,
  customerPaysLabel,
  paymentStatusOf,
  resolveFulfillmentStage,
  STAGE_SHORT_LABELS,
  timeLeftToPay,
  whatsappLink,
} from "@/lib/adminOrders";
import { WisePaymentsPanel } from "@/components/admin/WisePaymentsPanel";
import { formatPrice } from "@/lib/money";
import { trpc } from "@/lib/trpc";
import { ORDER_VIEW_LABELS, orderViews, PAYMENT_STATUS_LABELS, paymentMethodLabel, type OrderView } from "@shared/orderPayments";
import {
  AlertTriangle,
  CalendarDays,
  ClipboardList,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  LogIn,
  MessageCircle,
  PackageOpen,
  RefreshCw,
  Search,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

type PageSize = (typeof PAGE_SIZES)[number];

const PAGE_SIZES = [10, 15, 25] as const;

const EMPTY_TOTALS = { count: 0, amount: 0, change: 0 as number | null };
const EMPTY_SUMMARY = {
  pending: EMPTY_TOTALS,
  paid: EMPTY_TOTALS,
  to_ship: EMPTY_TOTALS,
  lost: EMPTY_TOTALS,
  comparisonLabel: "previous period",
};

/** Summary cards: what each counts and which tab it opens. */
const SUMMARY_CARDS = [
  { key: "pending", view: "pending", label: "Pending payment", note: "waiting for payment" },
  { key: "paid", view: "paid", label: "Paid", note: "received" },
  { key: "to_ship", view: "to_ship", label: "To ship", note: "paid, not shipped yet" },
  { key: "lost", view: "expired", label: "Expired / cancelled", note: "not paid" },
] as const;

// ---- Development-only preview (?preview=order / ?detail=1) -------------------
const previewOrder: AdminOrder = {
  id: 0,
  reference: "TR-WS-PREVIEW1",
  customerName: "Nadia Pratama",
  email: "nadia@gmail.com",
  phone: "+628129876543",
  notes: "Please contact after 5pm.",
  items:
    '[{"productId":"junction-ls","name":"Junction Long Sleeve","quantity":1,"color":"Ink","size":"M","unitAmount":1888000,"lineTotal":1888000,"customization":{"nameset":{"mode":"custom","name":"FRANSCO","number":"7","price":160000},"patch":{"name":"Premier League Badge","sku":"PL-BADGE-26","price":320000}}}]',
  pieceImages: [{ product: "/cfj_90s_study.jpg", patch: "/cfj-logo.png", nameset: "/cfj_70s_study.jpg" }],
  subtotal: 1888000,
  currency: "IDR",
  status: "new",
  paymentStatus: "pending",
  createdAt: new Date(),
};
const previewResult = {
  orders: [previewOrder],
  total: 1,
  totalPages: 1,
  summary: {
    pending: { count: 1, amount: 1888000, change: 25 },
    paid: { count: 0, amount: 0, change: 0 },
    to_ship: { count: 0, amount: 0, change: 0 },
    lost: { count: 0, amount: 0, change: -100 },
    comparisonLabel: "previous 30 days",
  },
  trend: [{ day: "2026-08-25", total: 1 }],
  overdueCount: 0,
  topProducts: [{ productId: "junction-ls", name: "Junction Long Sleeve", requestedQuantity: 1, requestCount: 1 }],
};
const hasDevFlag = (name: string, value: string) =>
  import.meta.env.DEV && new URLSearchParams(window.location.search).get(name) === value;

/** `/admin/orders?ref=TR-…` (the link in the owner emails) opens that order. */
const linkedReference = () => new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() || "";

const formatOrderDate = (date: Date | string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const formatOrderTime = (date: Date | string) =>
  new Date(date).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Tells the admin when the customer's resi email could not go out, so it is not missed silently. */
function reportShippingEmailProblem(result: "sent" | "failed" | "no_email" | null | undefined) {
  if (result === "failed") {
    toast.error("The resi email to the customer could not be sent. Try \"Resend resi email\" or contact them on WhatsApp.", { duration: 10_000 });
  } else if (result === "no_email") {
    toast.warning("This order has no customer email, so the resi was not emailed. Send it on WhatsApp.", { duration: 10_000 });
  }
}

export default function AdminOrders() {
  const { user, loading, isAuthenticated } = useAuth();
  const [initialRef] = useState(linkedReference);
  const dateRange = useAdminDateRange({ preset: "last30" }, initialRef ? { preset: "all" } : undefined);
  const { startDate, endDate, choice } = dateRange;
  const [view, setView] = useState<OrderView>("all");
  const [search, setSearch] = useState(initialRef);
  const [productId, setProductId] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(PAGE_SIZES[0]);
  const [selected, setSelected] = useState<AdminOrder | null>(() => (hasDevFlag("detail", "1") ? previewOrder : null));
  const pendingRef = useRef(initialRef);
  const isPreview = hasDevFlag("preview", "order");
  const isAdmin = user?.role === "admin";

  const scope = useMemo(
    () => ({
      view,
      search: deferredSearch || undefined,
      productId: productId || undefined,
      startDate,
      endDate,
    }),
    [view, deferredSearch, productId, startDate, endDate]
  );
  const listInput = useMemo(() => ({ ...scope, page, pageSize }), [scope, page, pageSize]);

  const query = trpc.adminOrders.list.useQuery(listInput, {
    enabled: isAuthenticated && isAdmin && !isPreview,
    // Keeps payments, expiries and new orders current while the page stays open.
    refetchInterval: 60_000,
  });
  const exportQuery = trpc.adminOrders.exportRows.useQuery(scope, { enabled: false });
  const utils = trpc.useUtils();

  const afterChange = (order: AdminOrder, message: string) => {
    // Mutations return the bare row, so keep the photos the list already loaded for it.
    setSelected(previous => ({ ...order, pieceImages: order.pieceImages ?? (previous?.id === order.id ? previous.pieceImages : undefined) }));
    utils.adminOrders.list.invalidate();
    utils.adminOrders.exportRows?.invalidate();
    toast.success(message);
  };
  const update = trpc.adminOrders.updateStatus.useMutation({
    onSuccess: ({ shippingEmail, ...order }) => {
      afterChange(order as AdminOrder, shippingEmail === "sent" ? `Order updated. Resi emailed to ${order.email}.` : "Order updated.");
      reportShippingEmailProblem(shippingEmail);
    },
    onError: error => toast.error(error.message),
  });
  const resendShipping = trpc.adminOrders.resendShippingEmail.useMutation({
    onSuccess: ({ shippingEmail }) => {
      if (shippingEmail === "sent") toast.success("Shipping email sent to the customer again.");
      reportShippingEmailProblem(shippingEmail);
    },
    onError: error => toast.error(error.message),
  });
  const markPaid = trpc.adminOrders.markPaid.useMutation({
    onSuccess: order => afterChange(order as AdminOrder, "Marked as paid. The customer has been emailed."),
    onError: error => toast.error(error.message),
  });
  const cancel = trpc.adminOrders.cancel.useMutation({
    onSuccess: order => afterChange(order as AdminOrder, "Order cancelled."),
    onError: error => toast.error(error.message),
  });
  const isSaving = update.isPending || markPaid.isPending || cancel.isPending || resendShipping.isPending;

  const confirmMarkPaid = (order: AdminOrder) => {
    if (window.confirm(`Mark ${order.reference} (${formatPrice(order.subtotal)}) as paid? The customer gets a payment confirmation email.`)) {
      markPaid.mutate({ id: order.id });
    }
  };
  const confirmCancel = (order: AdminOrder) => {
    if (window.confirm(`Cancel ${order.reference}? A payment that arrives later will need a manual check.`)) {
      cancel.mutate({ id: order.id });
    }
  };

  const result = isPreview ? previewResult : query.data;
  const orders: AdminOrder[] = (result?.orders as AdminOrder[] | undefined) ?? [];

  // Select the order linked from an email as soon as it is in the list.
  useEffect(() => {
    if (!pendingRef.current) return;
    const match = orders.find(order => order.reference.toUpperCase() === pendingRef.current);
    if (match) {
      setSelected(match);
      pendingRef.current = "";
    }
  }, [orders]);

  /** Any change to the list scope returns to the first page and closes the detail panel. */
  const resetPageAndSelection = () => {
    setPage(1);
    setSelected(null);
  };
  const selectView = (next: OrderView) => {
    setView(next);
    resetPageAndSelection();
  };
  const changeSearch = (value: string) => {
    setSearch(value);
    resetPageAndSelection();
  };
  const changeProduct = (value: string) => {
    setProductId(value);
    resetPageAndSelection();
  };
  const changeDate = (type: "start" | "end", value: string) => {
    if (!value) return;
    const next = type === "start" ? { startDate: value, endDate } : { startDate, endDate: value };
    if (next.startDate > next.endDate) {
      if (type === "start") next.endDate = value;
      else next.startDate = value;
    }
    dateRange.setChoice({ preset: "custom", ...next });
    resetPageAndSelection();
  };
  const applyPreset = (preset: (typeof DATE_PRESETS)[number]["value"]) => {
    dateRange.setChoice({ preset });
    resetPageAndSelection();
  };
  const changePage = (nextPage: number) => {
    setPage(nextPage);
    setSelected(null);
  };
  const changePageSize = (size: PageSize) => {
    setPageSize(size);
    resetPageAndSelection();
  };
  const exportReport = async (format: "xlsx" | "csv") => {
    try {
      const exported = await exportQuery.refetch();
      if (!exported.data?.length) {
        toast.error("No matching orders to export.");
        return;
      }
      if (format === "xlsx") await downloadOrderReport(exported.data);
      else downloadOrderCsv(exported.data);
      toast.success(`${format.toUpperCase()} report downloaded.`);
    } catch {
      toast.error("The report could not be exported.");
    }
  };

  if (!isPreview) {
    if (loading) {
      return (
        <main className="admin-gate">
          <LoaderCircle className="button-spinner" />
          <p>Checking access…</p>
        </main>
      );
    }

    if (!isAuthenticated) {
      return (
        <main className="admin-gate">
          <ClipboardList size={32} strokeWidth={1.2} />
          <p className="eyebrow">CFJ administration</p>
          <h1>Sign in to manage orders.</h1>
          <p>This area is restricted to store administrators.</p>
          <Link href="/admin/login" className="primary-button">
            <LogIn size={16} /> Enter Staff Login
          </Link>
        </main>
      );
    }

    if (!isAdmin) {
      return (
        <main className="admin-gate">
          <PackageOpen size={32} strokeWidth={1.2} />
          <p className="eyebrow">Access restricted</p>
          <h1>Your account does not manage orders.</h1>
          <Link href="/" className="primary-button">
            Return to storefront
          </Link>
        </main>
      );
    }
  }

  const total = result?.total ?? 0;
  const summary = result?.summary ?? EMPTY_SUMMARY;
  const overdueCount = result?.overdueCount ?? 0;
  const firstShown = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const presetLabel =
    choice.preset === "custom" ? "Custom range" : DATE_PRESETS.find(preset => preset.value === choice.preset)?.label;

  const renderRowActions = (order: AdminOrder) => {
    const payment = paymentStatusOf(order);
    const whatsapp = whatsappLink(order);
    const isSelected = selected?.id === order.id;
    return (
      <div className="row-quick-actions">
        {(payment === "pending" || payment === "expired") && (
          <button
            disabled={isSaving || isPreview}
            onClick={() => confirmMarkPaid(order)}
            aria-label={`Mark ${order.reference} as paid`}
          >
            Mark paid
          </button>
        )}
        {whatsapp && (
          <a
            className="row-contact"
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`WhatsApp ${order.customerName}`}
            title="WhatsApp customer"
          >
            <MessageCircle size={14} />
          </a>
        )}
        <button className="row-view-button" onClick={() => setSelected(order)}>
          {isSelected ? "Viewing" : "View"}
        </button>
      </div>
    );
  };

  const renderOrders = () => {
    if (query.isLoading && !isPreview) {
      return (
        <div className="admin-loading">
          <LoaderCircle className="button-spinner" /> Loading orders…
        </div>
      );
    }

    if (query.isError && !isPreview) {
      return (
        <div className="admin-empty">
          <RefreshCw size={30} strokeWidth={1.2} />
          <h2>Orders could not be loaded.</h2>
          <p>Check your connection, then try loading this page again.</p>
          <button className="primary-button" onClick={() => query.refetch()}>
            Try again
          </button>
        </div>
      );
    }

    if (!orders.length) {
      return (
        <div className="admin-empty">
          <ClipboardList size={30} strokeWidth={1.2} />
          <h2>{view === "to_ship" ? "Nothing waiting to ship." : "No orders here."}</h2>
          <p>Try another tab, customer name, order number, product or date range.</p>
        </div>
      );
    }

    return (
      <>
        <div className="admin-grid">
          <section className="order-table with-payment" aria-label="Orders">
            <div className="order-table-head" aria-hidden="true">
              <span>Order</span>
              <span>Customer</span>
              <span>Payment</span>
              <span>Shipping</span>
              <span>Amount</span>
              <span>Date</span>
              <span className="order-table-actions">Actions</span>
            </div>
            {orders.map(order => {
              const payment = paymentStatusOf(order);
              const stage = resolveFulfillmentStage(order);
              const timeLeft = payment === "pending" ? timeLeftToPay(order) : null;
              return (
                <article className={`order-row ${selected?.id === order.id ? "selected" : ""}`} key={order.id}>
                  <button className="order-row-main" onClick={() => setSelected(order)} aria-label={`View ${order.reference}`}>
                    <span className="order-reference">
                      {order.reference}
                      <small>{paymentMethodLabel(order.reference)}</small>
                    </span>
                    <span className="order-customer">
                      <strong>{order.customerName}</strong>
                      <small>{order.email}</small>
                    </span>
                    <span className="order-payment">
                      <span className={`payment-badge ${payment}`}>{PAYMENT_STATUS_LABELS[payment]}</span>
                      {timeLeft && <small>{timeLeft}</small>}
                    </span>
                    <span className={`stage-label ${payment === "paid" ? stage : "inactive"}`}>
                      {payment === "paid" ? STAGE_SHORT_LABELS[stage] : "—"}
                    </span>
                    <strong className="order-amount">
                      {formatPrice(order.subtotal)}
                      {customerPaysLabel(order) && <small title="Customer transfers">{customerPaysLabel(order)}</small>}
                    </strong>
                    <time>
                      {formatOrderDate(order.createdAt)}
                      <small>{formatOrderTime(order.createdAt)}</small>
                    </time>
                  </button>
                  {renderRowActions(order)}
                </article>
              );
            })}
          </section>

          <OrderDetailPanel
            order={selected}
            isSaving={isSaving}
            readOnly={isPreview}
            onClose={() => setSelected(null)}
            onSave={shipping => update.mutate(shipping)}
            onResendShippingEmail={order => resendShipping.mutate({ id: order.id })}
            onMarkPaid={confirmMarkPaid}
            onCancel={confirmCancel}
          />
        </div>

        <nav className="pagination-section" aria-label="Order pages">
          <PaginationControl currentPage={page} totalPages={result?.totalPages ?? 1} onPageChange={changePage} />

          <div className="pagination-summary">
            <span>
              Showing {firstShown}–{Math.min(page * pageSize, total)} of {total} orders
            </span>
            <div className="page-size-selector">
              <span>Per page:</span>
              {PAGE_SIZES.map(size => (
                <button
                  key={size}
                  type="button"
                  className={pageSize === size ? "active" : ""}
                  onClick={() => changePageSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </nav>
      </>
    );
  };

  return (
    <main className="admin-page">
      <AdminHeader
        active="orders"
        eyebrow="CFJ / Administration"
        title="Orders"
        description="See which orders are paid, pack and ship them, and contact customers in one tap."
      />

      <div className="admin-querybar">
        <div className="date-range">
          <CalendarDays size={15} />
          <div className="date-presets" role="group" aria-label="Date range">
            {DATE_PRESETS.map(preset => (
              <button
                key={preset.value}
                type="button"
                className={choice.preset === preset.value ? "active" : ""}
                aria-pressed={choice.preset === preset.value}
                onClick={() => applyPreset(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <label>
            From
            <input
              aria-label="Start date"
              type="date"
              value={startDate}
              max={endDate}
              onChange={event => changeDate("start", event.target.value)}
            />
          </label>
          <label>
            To
            <input
              aria-label="End date"
              type="date"
              value={endDate}
              min={startDate}
              onChange={event => changeDate("end", event.target.value)}
            />
          </label>
        </div>
      </div>

      <section className="status-summary payment-summary" aria-label={`Order summary · ${presetLabel}`}>
        {SUMMARY_CARDS.map(card => (
          <button
            key={card.key}
            type="button"
            className={`${card.key} ${view === card.view ? "active" : ""}`}
            onClick={() => selectView(card.view)}
            aria-pressed={view === card.view}
          >
            <span>{card.label}</span>
            <strong>{summary[card.key].count}</strong>
            <small>
              {formatPrice(summary[card.key].amount)} {card.note}
            </small>
            <ChangeIndicator change={summary[card.key].change} label={summary.comparisonLabel} />
          </button>
        ))}
      </section>

      {overdueCount > 0 && (
        <button type="button" className="overdue-banner" onClick={() => selectView("to_ship")}>
          <AlertTriangle size={14} />
          {overdueCount} paid {overdueCount === 1 ? "order has" : "orders have"} waited more than 24 hours to ship.
        </button>
      )}

      {!isPreview && <WisePaymentsPanel />}

      <div className="admin-toolbar">
        <div className="status-filters">
          {orderViews.map(option => (
            <button key={option} onClick={() => selectView(option)} className={view === option ? "active" : ""}>
              {ORDER_VIEW_LABELS[option]}
            </button>
          ))}
        </div>
        <span>
          {total} {total === 1 ? "order" : "orders"} · {presetLabel}
        </span>
      </div>

      <div className="admin-querybar secondary">
        <label className="admin-search">
          <Search size={16} />
          <span className="sr-only">Search orders</span>
          <input
            value={search}
            onChange={event => changeSearch(event.target.value)}
            placeholder="Search name, email or order number"
          />
        </label>

        <label className="product-filter">
          <span>Product</span>
          <select aria-label="Product type" value={productId} onChange={event => changeProduct(event.target.value)}>
            <option value="">All pieces</option>
            {productCatalog.map(product => (
              <option value={product.id} key={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>

        <div className="export-actions">
          <button className="admin-export" onClick={() => exportReport("xlsx")} disabled={exportQuery.isFetching || !total}>
            <FileSpreadsheet size={15} />
            {exportQuery.isFetching ? "Preparing…" : "Export XLSX"}
          </button>
          <button
            className="admin-export secondary"
            onClick={() => exportReport("csv")}
            disabled={exportQuery.isFetching || !total}
          >
            <Download size={15} />
            Export CSV
          </button>
        </div>
      </div>

      {renderOrders()}

      <div className="admin-insight-grid">
        <TrendChart data={result?.trend ?? []} />
        <PopularityPanel products={result?.topProducts ?? []} />
      </div>

      <AddToBagTelemetryPanel />
    </main>
  );
}
