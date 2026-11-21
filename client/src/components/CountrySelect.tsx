import { useT } from "@/i18n";
import { useRegion } from "@/lib/currency";
import { OTHER_COUNTRY, SIGNUP_COUNTRIES, isSignupCountry } from "@shared/payments";
import { useEffect } from "react";

/** The country to preselect: the region the storefront detected (or the visitor picked), else "Other". */
export function useDetectedSignupCountry(): string {
  const { region } = useRegion();
  return isSignupCountry(region.code) ? region.code : OTHER_COUNTRY;
}

/** Country picker for sign-up and checkout. Starts on the detected country; the customer can change it. */
export function CountrySelect({ value, onChange }: { value: string; onChange: (country: string) => void }) {
  const t = useT();
  const detected = useDetectedSignupCountry();

  useEffect(() => {
    if (!value) onChange(detected);
  }, [value, detected, onChange]);

  return (
    <label>
      {t("Country *")}
      <select required value={value || detected} onChange={event => onChange(event.target.value)}>
        {SIGNUP_COUNTRIES.map(country => (
          <option key={country.code} value={country.code}>
            {country.flag} {t(country.name)}
          </option>
        ))}
      </select>
    </label>
  );
}
