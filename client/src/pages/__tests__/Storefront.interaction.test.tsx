/** @vitest-environment happy-dom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { productCatalog } from "@/data/catalog";

const cartItem = { key: "junction-ls-Ink-M", product: productCatalog[0], color: "Ink", size: "M", quantity: 1 };
const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  useMutation: vi.fn(),
  user: { name: "Nadia", email: "nadia@example.com", country: "US" } as { name: string; email: string; country: string | null } | null,
  setCountry: vi.fn(),
  cartErrors: [] as Array<{ error: string | null }>,
  midtransEnabled: false,
  addresses: [] as Array<Record<string, unknown>>,
}));
const savedAddress = {
  id: 5,
  isDefault: true,
  label: "Home",
  recipientName: "Nadia Pratama",
  phone: "081234567890",
  country: "ID",
  province: "Jawa Barat",
  city: "Kota Bandung",
  district: "Coblong",
  subdistrict: "Dago",
  postalCode: "40135",
  street: "Jl. Ir. H. Juanda No. 10, RT 02/RW 05",
  landmark: "Green gate",
  latitude: null,
  longitude: null,
};
vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({
    items: [cartItem],
    itemCount: 1,
    subtotal: 1888000,
    totals: { itemsTotal: 1888000, pieces: 1, discountPercent: 0, discount: 0, total: 1888000 },
    updateQuantity: vi.fn(),
    removeItem: vi.fn(),
    clearCart: vi.fn(),
    resetBag: vi.fn(),
  }),
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    orderRequests: { create: { useMutation: mocks.useMutation } },
    adminProducts: { list: { useQuery: () => ({ data: { products: [] } }) } },
    stripe: {
      createCheckoutSession: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      getSessionStatus: { useQuery: () => ({ data: null, isLoading: false }) },
    },
    wise: {
      config: { useQuery: () => ({ data: { enabled: true, currencies: ["USD", "EUR"] } }) },
      createTransfer: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
    midtrans: {
      config: { useQuery: () => ({ data: { enabled: mocks.midtransEnabled } }) },
      createTransaction: { useMutation: () => ({ mutate: mocks.mutate, isPending: false }) },
    },
    crypto: {
      createInvoice: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
    addresses: {
      list: { useQuery: () => ({ data: mocks.addresses, isLoading: false, isError: false }) },
      save: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      remove: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
    catalog: { validateCart: { useQuery: () => ({ data: mocks.cartErrors, isFetching: false }) } },
    region: { current: { useQuery: () => ({ data: undefined, isFetched: false }) } },
    auth: {
      me: { useQuery: () => ({ data: mocks.user }) },
      loginCustomer: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      setCountry: { useMutation: () => ({ mutate: mocks.setCountry, isPending: false }) },
      logout: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
    useUtils: () => ({ invalidate: vi.fn(), auth: { me: { invalidate: vi.fn() } }, orderRequests: { myOrders: { invalidate: vi.fn() } }, addresses: { list: { invalidate: vi.fn(), fetch: vi.fn(async () => mocks.addresses) } } }),
  },
}));
vi.mock("wouter", () => ({
  Link: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
  useLocation: () => ["/shop", vi.fn()],
  useRoute: () => [false, {}],
}));
import { StoreShell } from "@/components/StoreShell";
import Shop from "../Shop";

function openRequestForm() {
  fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
  fireEvent.click(screen.getByRole("button", { name: /request these pieces/i }));
}

describe("storefront interactions", () => {
  beforeEach(() => {
    mocks.mutate.mockReset();
    mocks.user = { name: "Nadia", email: "nadia@example.com", country: "US" };
    mocks.setCountry.mockReset();
    mocks.cartErrors = [{ error: null }];
    mocks.midtransEnabled = false;
    mocks.addresses = [savedAddress];
    mocks.useMutation.mockImplementation(
      (handlers: { onSuccess: (data: { reference: string; subtotal: number }) => void }) => ({
        mutate: (input: unknown) => {
          mocks.mutate(input);
          handlers.onSuccess({ reference: "TR-READY123", subtotal: 1888000 });
        },
        isPending: false,
      })
    );
    window.history.replaceState(null, "", "/shop");
  });
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/shop");
  });
  it("validates contact fields and lets customers return to their bag", () => {
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    openRequestForm();
    const form = screen.getByRole("button", { name: /send order request/i }).closest("form") as HTMLFormElement;
    // The phone comes from the delivery address; clearing it makes the form invalid.
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("081234567890");
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "" } });
    expect(form.checkValidity()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /back to bag/i }));
    expect(screen.getByRole("button", { name: /request these pieces/i })).toBeTruthy();
  });
  it("collects contact details and confirms a successful temporary order request", () => {
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    openRequestForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Nadia Pratama" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "nadia@example.com" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "+628123456789" } });
    fireEvent.change(screen.getByLabelText(/Notes/i), { target: { value: "Please contact after 5pm." } });
    fireEvent.click(screen.getByRole("button", { name: /send order request/i }));
    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        customerName: "Nadia Pratama",
        email: "nadia@example.com",
        phone: "+628123456789",
        notes: "Please contact after 5pm.",
        items: [expect.objectContaining({ productId: "junction-ls", quantity: 1 })],
        shippingAddressId: 5,
      })
    );
    expect(screen.getByText("Thanks for your request.")).toBeTruthy();
    expect(screen.getByText(/reference tr-ready123/i)).toBeTruthy();
  });
  it("shows where the order ships and blocks payment until a delivery address is added", () => {
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.getByText("Jl. Ir. H. Juanda No. 10, RT 02/RW 05")).toBeTruthy();
    expect((screen.getByRole("button", { name: /request these pieces/i }) as HTMLButtonElement).disabled).toBe(false);
    cleanup();

    mocks.addresses = [];
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.getByText("Delivery address required")).toBeTruthy();
    expect((screen.getByRole("button", { name: /request these pieces/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /pay with wise/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /add delivery address/i }));
    expect(screen.getByText("Where should we send it?")).toBeTruthy();
    expect(screen.getByLabelText(/Full street address/i)).toBeTruthy();
  });
  it("updates catalog results across category, price, combined, and empty filters", () => {
    render(<Shop />);
    expect(screen.getByText("4 pieces in view")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "The 90s Study" }));
    expect(screen.getByText("2 pieces in view")).toBeTruthy();
    // Every shirt is $50 (Rp800.000), so the 90s pieces are all under Rp1m and none above Rp2.5m.
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "under-1m" } });
    expect(screen.getByText("2 pieces in view")).toBeTruthy();
    expect(screen.getByText("Interval Track Jacket")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "2.5m-plus" } });
    expect(screen.getByText("0 pieces in view")).toBeTruthy();
    expect(screen.getByText("Try a different study.")).toBeTruthy();
  });
  it("searches, sorts, and serializes the active discovery state into the URL", () => {
    render(<Shop />);
    fireEvent.change(screen.getByLabelText("Search the collection"), { target: { value: "jacket" } });
    expect(screen.getByText("1 piece in view")).toBeTruthy();
    expect(window.location.search).toBe("?q=jacket");
    fireEvent.click(screen.getByRole("button", { name: "The 90s Study" }));
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "under-1m" } });
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "newest" } });
    expect(window.location.search).toBe("?q=jacket&category=90s&price=under-1m&sort=newest");
    expect(screen.getByText("Interval Track Jacket")).toBeTruthy();
  });
  it("switches the whole storefront between English, Indonesian, and Chinese", () => {
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toContain("Shop");

    fireEvent.click(screen.getByRole("button", { name: "中文" }));
    expect(nav.textContent).toContain("商店");
    expect(document.documentElement.lang).toBe("zh-Hans");

    fireEvent.click(screen.getByRole("button", { name: "ID" }));
    expect(nav.textContent).toContain("Toko");

    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(nav.textContent).toContain("Shop");
  });
  it("asks signed-out visitors to sign in before any payment", () => {
    mocks.user = null;
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.queryByRole("button", { name: /pay with wise/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /pay with crypto/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /sign in to checkout/i }));
    expect(screen.getByText(/do you have an account/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /continue as guest/i })).toBeNull();
  });
  it("blocks payment while a bag item is incomplete", () => {
    mocks.cartErrors = [{ error: "Please upload a font style reference for your custom nameset." }];
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.getByText(/please upload a font style reference/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /pay with wise/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /pay with crypto/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /request these pieces/i }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("offers Indonesian customers Midtrans only", () => {
    mocks.midtransEnabled = true;
    mocks.user = { name: "Nadia", email: "nadia@example.com", country: "ID" };
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.queryByRole("button", { name: /pay with wise/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /pay now/i }));
    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ customerEmail: "nadia@example.com" }));
    expect(screen.queryByRole("button", { name: /pay with crypto/i })).toBeNull();
  });
  it("offers customers abroad Wise and crypto, not Midtrans", () => {
    mocks.midtransEnabled = true;
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.getByRole("button", { name: /pay with wise/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /pay with crypto/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /pay now/i })).toBeNull();
  });
  it("lets a customer change their country from the bag", () => {
    mocks.user = { name: "Nadia", email: "nadia@example.com", country: "ID" };
    mocks.midtransEnabled = true;
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.getByText(/paying from indonesia/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /change country/i }));
    expect(screen.queryByRole("button", { name: /pay now/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /country/i, expanded: false }));
    fireEvent.change(screen.getByRole("combobox", { name: /search country/i }), { target: { value: "singa" } });
    fireEvent.click(screen.getByRole("option", { name: /singapore/i }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    expect(mocks.setCountry).toHaveBeenCalledWith({ country: "SG" });
  });
  it("asks an account without a country to choose one before showing payments", () => {
    mocks.user = { name: "Nadia", email: "nadia@example.com", country: null };
    render(
      <StoreShell>
        <div>Content</div>
      </StoreShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /shopping bag with 1 items/i }));
    expect(screen.queryByRole("button", { name: /pay with wise/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /country/i }));
    fireEvent.change(screen.getByRole("combobox", { name: /search country/i }), { target: { value: "united king" } });
    fireEvent.click(screen.getByRole("option", { name: /united kingdom/i }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    expect(mocks.setCountry).toHaveBeenCalledWith({ country: "GB" });
  });
});
