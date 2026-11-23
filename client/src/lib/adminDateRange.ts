import { useEffect, useMemo, useState } from "react";

/**
 * Date filters for the admin. Presets are relative ("today", "this week"), so the range moves on
 * by itself when the day changes, even with the page left open. Custom ranges stay fixed.
 */
export const DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "last30", label: "Last 30 days" },
  { value: "all", label: "All time" },
] as const;
export type DatePresetValue = (typeof DATE_PRESETS)[number]["value"];
export type DateRangeChoice = { preset: DatePresetValue } | { preset: "custom"; startDate: string; endDate: string };

const STORAGE_KEY = "cfj-admin-orders-range";
const ALL_TIME_START = "2024-01-01";

export function toInputDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const shift = (date: Date, days: number) => {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
};

/** The concrete start and end dates (inclusive, local time) of a choice on a given day. */
export function resolveDateRange(choice: DateRangeChoice, now = new Date()): { startDate: string; endDate: string } {
  const today = toInputDate(now);
  switch (choice.preset) {
    case "custom":
      return { startDate: choice.startDate, endDate: choice.endDate };
    case "today":
      return { startDate: today, endDate: today };
    case "yesterday": {
      const day = toInputDate(shift(now, -1));
      return { startDate: day, endDate: day };
    }
    case "week": {
      // Weeks start on Monday.
      const sinceMonday = (now.getDay() + 6) % 7;
      return { startDate: toInputDate(shift(now, -sinceMonday)), endDate: today };
    }
    case "month":
      return { startDate: toInputDate(new Date(now.getFullYear(), now.getMonth(), 1)), endDate: today };
    case "all":
      return { startDate: ALL_TIME_START, endDate: today };
    case "last30":
    default:
      return { startDate: toInputDate(shift(now, -29)), endDate: today };
  }
}

function readSaved(fallback: DateRangeChoice): DateRangeChoice {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved?.preset === "custom" && typeof saved.startDate === "string" && typeof saved.endDate === "string") return saved;
    if (DATE_PRESETS.some(preset => preset.value === saved?.preset)) return { preset: saved.preset };
  } catch {
    // Ignore unreadable storage.
  }
  return fallback;
}

/** Today's date, refreshed every minute and whenever the tab becomes visible again. */
function useToday(): string {
  const [today, setToday] = useState(() => toInputDate(new Date()));
  useEffect(() => {
    const refresh = () => setToday(toInputDate(new Date()));
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}

/** `override` (e.g. "all" when an order is opened from an email) wins over the remembered choice without replacing it. */
export function useAdminDateRange(initial: DateRangeChoice = { preset: "last30" }, override?: DateRangeChoice) {
  const [choice, setChoiceState] = useState<DateRangeChoice>(() => override ?? readSaved(initial));
  const today = useToday();
  const range = useMemo(() => resolveDateRange(choice, new Date(`${today}T12:00:00`)), [choice, today]);

  const setChoice = (next: DateRangeChoice, remember = true) => {
    setChoiceState(next);
    if (remember) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Private mode: the choice just isn't remembered.
      }
    }
  };

  return { choice, setChoice, ...range };
}
