import { useLanguage, useT } from "@/i18n";
import { detectBrowserCountry, useRegion } from "@/lib/currency";
import { COUNTRY_CODES, isCountryCode } from "@shared/countries";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import {
  KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import "./country-picker.css";

const DISPLAY_LOCALES = { en: "en", id: "id", zh: "zh-CN" } as const;

/** Country names in the visitor's language, falling back to English and then the code. */
export function useCountryNames() {
  const { language } = useLanguage();
  return useMemo(() => {
    const make = (locale: string) => {
      try {
        return new Intl.DisplayNames([locale], { type: "region" });
      } catch {
        return null;
      }
    };
    const local = make(DISPLAY_LOCALES[language]);
    const english = make("en");
    return (code: string) => ({
      name: local?.of(code) ?? english?.of(code) ?? code,
      englishName: english?.of(code) ?? code,
    });
  }, [language]);
}

/**
 * The country to preselect: the visitor's device location (time zone, then language),
 * else the storefront region they picked. Null when nothing points to a country.
 */
export function useDetectedCountry(): string | null {
  const { region } = useRegion();
  return useMemo(() => {
    const fromDevice = detectBrowserCountry();
    if (isCountryCode(fromDevice)) return fromDevice;
    return isCountryCode(region.code) ? region.code : null;
  }, [region.code]);
}

/**
 * Country picker for sign-up and checkout: preselects the detected country, and the customer can
 * open the list and type to search when it is wrong.
 */
export function CountrySelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (country: string) => void;
}) {
  const t = useT();
  const names = useCountryNames();
  const detected = useDetectedCountry();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  // Location first: fill in the detected country once, without overriding a choice.
  useEffect(() => {
    if (!value && detected) onChange(detected);
  }, [value, detected, onChange]);

  const options = useMemo(() => {
    const all = COUNTRY_CODES.map(code => ({ code, ...names(code) })).sort(
      (a, b) => a.name.localeCompare(b.name)
    );
    // The detected country leads the list so it is one click away.
    const ordered = detected
      ? [
          ...all.filter(item => item.code === detected),
          ...all.filter(item => item.code !== detected),
        ]
      : all;
    const needle = query.trim().toLowerCase();
    if (!needle) return ordered;
    return ordered.filter(
      item =>
        item.name.toLowerCase().includes(needle) ||
        item.englishName.toLowerCase().includes(needle) ||
        item.code.toLowerCase() === needle
    );
  }, [names, detected, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setHighlight(0);
    requestAnimationFrame(() => searchRef.current?.focus());
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => setHighlight(0), [query]);
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${highlight}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight(index => Math.min(index + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight(index => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (options[highlight]) choose(options[highlight].code);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  };

  const selected =
    value && isCountryCode(value) ? { code: value, ...names(value) } : null;
  const isDetectedChoice = Boolean(selected && selected.code === detected);

  return (
    <div className="country-picker" ref={rootRef}>
      <span className="country-picker-label" id={`${id}-label`}>
        {t("Country *")}
      </span>
      <div className="country-picker-field">
        <button
          type="button"
          className={`country-picker-trigger ${open ? "is-open" : ""}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={`${id}-label ${id}-value`}
          onClick={() => setOpen(current => !current)}
        >
          <span className="country-picker-value" id={`${id}-value`}>
            {selected ? (
              <>
                <span className="country-picker-code" aria-hidden="true">{selected.code}</span>
                {selected.name}
              </>
            ) : (
              <span className="country-picker-placeholder">
                {t("Choose your country")}
              </span>
            )}
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>

        {open && (
          <div className="country-picker-panel">
            <div className="country-picker-search">
              <Search size={15} aria-hidden="true" />
              <input
                ref={searchRef}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={`${id}-list`}
                aria-activedescendant={
                  options[highlight]
                    ? `${id}-${options[highlight].code}`
                    : undefined
                }
                aria-label={t("Search country")}
                placeholder={t("Search country")}
                value={query}
                onChange={event => setQuery(event.target.value)}
                onKeyDown={onSearchKeyDown}
                autoComplete="off"
              />
            </div>
            <ul
              className="country-picker-list"
              role="listbox"
              id={`${id}-list`}
              ref={listRef}
              aria-label={t("Countries")}
            >
              {options.length === 0 && (
                <li className="country-picker-empty">
                  {t("No country found")}
                </li>
              )}
              {options.map((option, index) => (
                <li
                  key={option.code}
                  id={`${id}-${option.code}`}
                  role="option"
                  data-index={index}
                  aria-selected={option.code === value}
                  className={`country-picker-option ${index === highlight ? "is-active" : ""}`}
                  onMouseEnter={() => setHighlight(index)}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => choose(option.code)}
                >
                  <span className="country-picker-code" aria-hidden="true">{option.code}</span>
                  <span className="country-picker-name">{option.name}</span>
                  {option.code === detected && (
                    <span className="country-picker-badge">
                      {t("Your location")}
                    </span>
                  )}
                  {option.code === value && (
                    <Check size={14} aria-hidden="true" />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <p className="country-picker-hint">
        {isDetectedChoice ? (
          <>
            <MapPin size={12} aria-hidden="true" />{" "}
            {t("Detected from your location. Not right? Tap to change it.")}
          </>
        ) : (
          t("Your country decides which payment methods you can use.")
        )}
      </p>
    </div>
  );
}
