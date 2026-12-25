import { formatInTimeZone } from "date-fns-tz";

export const BUSINESS_TZ = "America/Argentina/Buenos_Aires";

/** Today's calendar date (yyyy-MM-dd) in the business timezone. */
export function businessToday(now: Date = new Date()): string {
  return formatInTimeZone(now, BUSINESS_TZ, "yyyy-MM-dd");
}

/**
 * Epoch ms of now, for a server component to stamp when it rendered. Call it
 * after the request's data has been read, like `businessToday`.
 */
export const requestTime = (): number => Date.now();

/** First and last day (yyyy-MM-dd) of a "yyyy-MM" month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, "0")}`,
  };
}

export const isMonth = (v: string | undefined): v is string =>
  !!v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** "10 dic" / "Dec 10"; the year only shows when it isn't the one of `today`. */
export function shortDate(date: string, today: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "2-digit",
    timeZone: "UTC",
  })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(".", "");
}

/** `months` after (or before, if negative) a YYYY-MM month. */
export function addMonths(month: string, months: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}
