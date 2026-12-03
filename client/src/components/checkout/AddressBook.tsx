import { useT } from "@/i18n";
import { trpc } from "@/lib/trpc";
import {
  ADDRESS_MAX_LENGTH,
  addressMapLink,
  addressProblems,
  emptyAddress,
  formatAddressLines,
  INDONESIAN_PROVINCES,
  normalizeAddress,
  type AddressField,
  type SavedAddress,
  type ShippingAddress,
} from "@shared/addresses";
import { Check, LoaderCircle, LocateFixed, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { CountrySelect, useCountryNames } from "../CountrySelect";
import "./address-book.css";

type Profile = { name?: string | null; phone?: string | null; country?: string | null };

/** Recipient, phone and the address lines of one address. */
export function AddressSummary({ address }: { address: ShippingAddress }) {
  const t = useT();
  const countryNames = useCountryNames();
  const map = addressMapLink(address);
  return (
    <div className="address-summary">
      <strong>
        {address.recipientName}
        {address.label && <span className="address-label-tag">{address.label}</span>}
      </strong>
      <span>{address.phone}</span>
      {formatAddressLines(address, countryNames(address.country).name).map(line => (
        <span key={line}>{line}</span>
      ))}
      {map && (
        <a href={map} target="_blank" rel="noopener noreferrer" className="address-map-link">
          <MapPin size={12} /> {t("Pinned location")}
        </a>
      )}
    </div>
  );
}

function Field({
  label,
  error,
  optional,
  children,
}: {
  label: string;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  return (
    <label className={error ? "has-error" : undefined}>
      {label}
      {optional && <span>{t("optional")}</span>}
      {children}
      {error && <small className="address-field-error">{t(error)}</small>}
    </label>
  );
}

/**
 * The delivery address form. Indonesian addresses ask for every field a courier needs
 * (province, city, kecamatan, kelurahan, postal code); the device location can be pinned too.
 */
export function AddressForm({
  initial,
  profile,
  isFirst,
  onSaved,
  onCancel,
}: {
  initial?: SavedAddress | null;
  profile?: Profile | null;
  isFirst: boolean;
  onSaved: (address: SavedAddress) => void;
  onCancel?: () => void;
}) {
  const t = useT();
  const utils = trpc.useUtils();
  const [address, setAddress] = useState<ShippingAddress>(() =>
    initial
      ? emptyAddress(initial)
      : emptyAddress({
          recipientName: profile?.name ?? "",
          phone: profile?.phone ?? "",
          country: profile?.country && profile.country !== "ZZ" ? profile.country : "",
        })
  );
  const [makeDefault, setMakeDefault] = useState(isFirst || Boolean(initial?.isDefault));
  const [errors, setErrors] = useState<Partial<Record<AddressField, string>>>({});
  const [isLocating, setIsLocating] = useState(false);

  const save = trpc.addresses.save.useMutation({
    onSuccess: async saved => {
      await utils.addresses.list.invalidate();
      toast.success(t("Address saved."));
      onSaved(saved);
    },
    onError: error => toast.error(t("Your address could not be saved. Check the fields and try again.") + ` (${error.message})`),
  });

  const isIndonesia = address.country === "ID";
  const set = (field: AddressField) => (value: string) => {
    setAddress(current => ({ ...current, [field]: value }));
    if (errors[field]) setErrors(current => ({ ...current, [field]: undefined }));
  };
  const input = (field: Exclude<AddressField, "latitude" | "longitude" | "country">) => ({
    value: address[field],
    maxLength: ADDRESS_MAX_LENGTH[field],
    onChange: (event: { target: { value: string } }) => set(field)(event.target.value),
  });

  const pinLocation = () => {
    if (!("geolocation" in navigator)) {
      toast.error(t("This device cannot share its location."));
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        setIsLocating(false);
        const round = (value: number) => Math.round(value * 1e6) / 1e6;
        setAddress(current => ({
          ...current,
          latitude: round(position.coords.latitude),
          longitude: round(position.coords.longitude),
        }));
        toast.success(t("Location pinned. Make sure it is where the parcel should go."));
      },
      () => {
        setIsLocating(false);
        toast.error(t("Your location could not be read. Allow location access, or type the address only."));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = normalizeAddress(address);
    const problems = addressProblems(clean);
    setErrors(problems);
    if (Object.keys(problems).length > 0) {
      toast.error(t("Please complete the highlighted fields."));
      return;
    }
    save.mutate({ id: initial?.id, makeDefault, address: clean });
  };

  const map = addressMapLink(address);

  return (
    <form className="address-form" onSubmit={submit} noValidate>
      <Field label={t("Recipient name *")} error={errors.recipientName}>
        <input autoComplete="name" placeholder={t("e.g. Dimas Wardhana")} required {...input("recipientName")} />
      </Field>
      <Field label={t("Recipient WhatsApp / phone *")} error={errors.phone}>
        <input type="tel" autoComplete="tel" placeholder="081234567890" required {...input("phone")} />
      </Field>

      <div className={errors.country ? "has-error" : undefined}>
        <CountrySelect value={address.country} onChange={set("country")} />
        {errors.country && <small className="address-field-error">{t(errors.country)}</small>}
      </div>

      {isIndonesia ? (
        <Field label={t("Province *")} error={errors.province}>
          <select value={address.province} onChange={event => set("province")(event.target.value)} required>
            <option value="">{t("Choose province")}</option>
            {INDONESIAN_PROVINCES.map(province => (
              <option key={province} value={province}>
                {province}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <Field label={t("State / province / region")} error={errors.province} optional>
          <input autoComplete="address-level1" {...input("province")} />
        </Field>
      )}

      <Field label={t(isIndonesia ? "City / regency *" : "City *")} error={errors.city}>
        <input
          autoComplete="address-level2"
          placeholder={isIndonesia ? t("e.g. Kota Bandung / Kab. Sleman") : ""}
          required
          {...input("city")}
        />
      </Field>

      {isIndonesia && (
        <div className="address-form-row">
          <Field label={t("District (kecamatan) *")} error={errors.district}>
            <input autoComplete="address-level3" placeholder={t("e.g. Coblong")} required {...input("district")} />
          </Field>
          <Field label={t("Village (kelurahan / desa) *")} error={errors.subdistrict}>
            <input autoComplete="address-level4" placeholder={t("e.g. Dago")} required {...input("subdistrict")} />
          </Field>
        </div>
      )}

      <Field label={t("Postal code *")} error={errors.postalCode}>
        <input
          autoComplete="postal-code"
          inputMode={isIndonesia ? "numeric" : "text"}
          placeholder={isIndonesia ? "40135" : ""}
          required
          {...input("postalCode")}
        />
      </Field>

      <Field label={t("Full street address *")} error={errors.street}>
        <textarea
          rows={3}
          autoComplete="street-address"
          placeholder={t("Street name, house / building number, RT/RW, block, floor or unit")}
          required
          {...input("street")}
        />
      </Field>

      <Field label={t("Landmark / note for the courier")} error={errors.landmark} optional>
        <input placeholder={t("e.g. Green gate, next to the mosque")} {...input("landmark")} />
      </Field>

      <div className="address-pin">
        <button type="button" className="secondary-button" onClick={pinLocation} disabled={isLocating}>
          {isLocating ? <LoaderCircle size={14} className="button-spinner" /> : <LocateFixed size={14} />}
          {t(map ? "Update pinned location" : "Pin my current location")}
        </button>
        {map ? (
          <p className="wise-hint">
            <a href={map} target="_blank" rel="noopener noreferrer">
              {t("Check the pin on Google Maps")}
            </a>
            {" · "}
            <button
              type="button"
              className="text-button"
              onClick={() => setAddress(current => ({ ...current, latitude: null, longitude: null }))}
            >
              {t("Remove pin")}
            </button>
          </p>
        ) : (
          <p className="wise-hint">{t("Optional: helps the courier find you. Only use it when you are at the delivery address.")}</p>
        )}
      </div>

      <Field label={t("Address label")} error={errors.label} optional>
        <input placeholder={t("e.g. Home, Office")} {...input("label")} />
      </Field>

      {!isFirst && (
        <label className="address-default-toggle">
          <input type="checkbox" checked={makeDefault} onChange={event => setMakeDefault(event.target.checked)} />
          {t("Use as my default address")}
        </label>
      )}

      <button className={`primary-button checkout-button ${save.isPending ? "is-loading" : ""}`} type="submit" disabled={save.isPending}>
        {save.isPending ? <LoaderCircle size={16} className="button-spinner" /> : <Check size={16} />}
        {t("Save address & ship here")}
      </button>
      {onCancel && (
        <button type="button" className="text-button" onClick={onCancel}>
          {t("Cancel")}
        </button>
      )}
    </form>
  );
}

/**
 * The account's saved addresses: pick where this order goes, or add / edit / remove one.
 * Opens straight on the form when the account has no address yet.
 */
export function AddressBook({
  selectedId,
  profile,
  onSelect,
}: {
  selectedId: number | null;
  profile?: Profile | null;
  onSelect: (address: SavedAddress) => void;
}) {
  const t = useT();
  const utils = trpc.useUtils();
  const addresses = trpc.addresses.list.useQuery();
  const list = addresses.data ?? [];
  const [editing, setEditing] = useState<SavedAddress | "new" | null>(null);

  const remove = trpc.addresses.remove.useMutation({
    onSuccess: () => utils.addresses.list.invalidate(),
    onError: error => toast.error(error.message),
  });

  if (addresses.isLoading) {
    return (
      <p className="wise-hint">
        <LoaderCircle size={14} className="button-spinner" /> {t("Loading your addresses...")}
      </p>
    );
  }
  if (addresses.isError) {
    return (
      <p className="checkout-blocker" role="alert">
        {t("Your addresses could not be loaded. Please try again.")}
      </p>
    );
  }

  if (editing || list.length === 0) {
    return (
      <AddressForm
        key={editing && editing !== "new" ? editing.id : "new"}
        initial={editing && editing !== "new" ? editing : null}
        profile={profile}
        isFirst={list.length === 0}
        onSaved={saved => {
          setEditing(null);
          onSelect(saved);
        }}
        onCancel={list.length > 0 ? () => setEditing(null) : undefined}
      />
    );
  }

  return (
    <div className="address-book">
      <p className="request-intro">{t("Choose where this order should be delivered.")}</p>
      <ul className="address-list">
        {list.map(address => (
          <li key={address.id} className={address.id === selectedId ? "is-selected" : undefined}>
            <button type="button" className="address-choice" onClick={() => onSelect(address)}>
              <span className="address-radio" aria-hidden="true">
                {address.id === selectedId && <Check size={12} />}
              </span>
              <AddressSummary address={address} />
            </button>
            <div className="address-actions">
              {address.isDefault && <span className="address-default-tag">{t("Default")}</span>}
              <button type="button" className="text-button" onClick={() => setEditing(address)}>
                <Pencil size={12} /> {t("Edit")}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(t("Remove this address?"))) remove.mutate({ id: address.id });
                }}
              >
                <Trash2 size={12} /> {t("Remove")}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="secondary-button" onClick={() => setEditing("new")}>
        <Plus size={14} /> {t("Add a new address")}
      </button>
    </div>
  );
}
