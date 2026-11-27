import { useShopRate } from "@/lib/currency";
import { useT } from "@/i18n";
import { FadeIn, PageEntrance, StaggerContainer, StaggerItem } from "@/components/MotionReveal";
import { PaginationControl } from "@/components/PaginationControl";
import { ProductCard } from "@/components/ProductCard";
import { dbProductToStoreProduct, productCatalog, withShopPrices } from "@/data/catalog";
import { trpc } from "@/lib/trpc";
import {
  applyCatalogPreferences,
  CATEGORY_OPTIONS,
  CatalogPreferences,
  defaultCatalogPreferences,
  PRICE_OPTIONS,
  readCatalogPreferences,
  SORT_OPTIONS,
  writeCatalogPreferences,
} from "@/lib/catalogFilters";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

function getCurrentPreferences() {
  return readCatalogPreferences(window.location.search);
}

export default function Shop() {
  const t = useT();
  const [preferences, setPreferences] = useState<CatalogPreferences>(getCurrentPreferences);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const catalogQuery = trpc.adminProducts.list.useQuery({ pageSize: 2500 });

  useEffect(() => {
    const onPopState = () => setPreferences(getCurrentPreferences());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const updatePreferences = (patch: Partial<CatalogPreferences>) => {
    setPreferences(current => {
      const next = { ...current, ...patch };
      window.history.replaceState(null, "", `${window.location.pathname}${writeCatalogPreferences(next)}`);
      return next;
    });
    setPage(1);
  };

  const shopRate = useShopRate();
  const allProducts = useMemo(() => {
    const list = catalogQuery.data?.products?.length ? catalogQuery.data.products.map(dbProductToStoreProduct) : productCatalog;
    return withShopPrices(list, shopRate);
  }, [catalogQuery.data?.products, shopRate]);

  const products = useMemo(() => applyCatalogPreferences(allProducts, preferences), [allProducts, preferences]);
  const totalPages = Math.max(1, Math.ceil(products.length / pageSize));

  const paginatedProducts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return products.slice(start, start + pageSize);
  }, [products, page, pageSize]);

  const filtersActive =
    preferences.query.trim() !== "" ||
    preferences.category !== "all" ||
    preferences.price !== "all" ||
    preferences.sort !== "featured";

  const resetFilters = () => {
    window.history.replaceState(null, "", window.location.pathname);
    setPreferences(defaultCatalogPreferences);
    setPage(1);
  };

  return (
    <PageEntrance>
      <main className="shop-page">
        <FadeIn delay={0.05} y={15}>
          <section className="shop-heading">
            <div className="shop-heading-main">
              <p className="eyebrow">{t("CFJ Archive / 1,760+ Matchday Classics")}</p>
              <h1>
                {t("Classic Football")}
                <br />
                {t("Kit Collection.")}
              </h1>
            </div>
            <div className="shop-heading-desc">
              <p>{t("Iconic Calcio, Premier League, La Liga, and World Cup shirts. Add custom nameset printing and official sleeve badges directly to your bag.")}</p>
            </div>
          </section>
        </FadeIn>

        <FadeIn delay={0.3} y={20}>
          <section className="catalog-filter-panel" aria-label={t("Catalog filters")}>
            <div className="filter-panel-head">
              <div>
                <p className="eyebrow">
                  <SlidersHorizontal size={13} /> {t("Refine the collection")}
                </p>
                <p className="filter-summary" aria-live="polite">
                  {t(products.length === 1 ? "{count} piece in view" : "{count} pieces in view", { count: products.length })}
                </p>
              </div>
              {filtersActive && (
                <button className="reset-filters" onClick={resetFilters}>
                  <RotateCcw size={13} /> {t("Reset")}
                </button>
              )}
            </div>

            <div className="catalog-search">
              <Search size={17} aria-hidden="true" />
              <label className="sr-only" htmlFor="catalog-search">
                {t("Search the collection")}
              </label>
              <input
                id="catalog-search"
                value={preferences.query}
                onChange={event => updatePreferences({ query: event.target.value })}
                placeholder={t("Search club, player, league, era (e.g. Juventus, Zidane, Milan, Arsenal, 1999)…")}
                autoComplete="off"
              />
            </div>

            <div className="catalog-controls">
              <div className="filter-list" aria-label={t("Filter by category")}>
                {CATEGORY_OPTIONS.map(category => (
                  <button
                    key={category.value}
                    className={preferences.category === category.value ? "active" : ""}
                    onClick={() => updatePreferences({ category: category.value })}
                  >
                    {t(category.label)}
                  </button>
                ))}
              </div>

              <div className="catalog-selects">
                <label className="sort-select">
                  {t("Price")}{" "}
                  <select
                    value={preferences.price}
                    onChange={event =>
                      updatePreferences({ price: event.target.value as CatalogPreferences["price"] })
                    }
                  >
                    {PRICE_OPTIONS.map(option => (
                      <option value={option.value} key={option.value}>
                        {t(option.label)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sort-select">
                  {t("Sort")}{" "}
                  <select
                    value={preferences.sort}
                    onChange={event =>
                      updatePreferences({ sort: event.target.value as CatalogPreferences["sort"] })
                    }
                  >
                    {SORT_OPTIONS.map(option => (
                      <option value={option.value} key={option.value}>
                        {t(option.label)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </section>
        </FadeIn>

        {paginatedProducts.length ? (
          <>
            <div className="catalog-grid">
              {paginatedProducts.map((product, index) => (
                <ProductCard key={`${product.id}-${page}-${index}`} product={product} priority={index < 4} />
              ))}
            </div>

            <div className="pagination-section">
              <PaginationControl
                currentPage={page}
                totalPages={totalPages}
                onPageChange={(newPage) => {
                  setPage(newPage);
                  window.scrollTo({ top: 400, behavior: "smooth" });
                }}
              />

              <div className="pagination-summary">
                <span>
                  {t("Showing {from}–{to} of {total} pieces", {
                    from: (page - 1) * pageSize + 1,
                    to: Math.min(page * pageSize, products.length),
                    total: products.length,
                  })}
                </span>
                <div className="page-size-selector">
                  <span>{t("Per page:")}</span>
                  {[6, 12, 18].map(size => (
                    <button
                      key={size}
                      className={pageSize === size ? "active" : ""}
                      onClick={() => {
                        setPageSize(size);
                        setPage(1);
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <FadeIn>
            <div className="catalog-empty">
              <p className="eyebrow">{t("No pieces in this view")}</p>
              <h2>{t("Try a different study.")}</h2>
              <p>{t("Adjust the search, category, or price range to return to the collection.")}</p>
              <button className="primary-button" onClick={resetFilters}>
                {t("Reset filters")}
              </button>
            </div>
          </FadeIn>
        )}
      </main>
    </PageEntrance>
  );
}
