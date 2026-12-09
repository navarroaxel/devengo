import { formatInTimeZone } from "date-fns-tz";

export const BUSINESS_TZ = "America/Argentina/Buenos_Aires";

/** Today's calendar date (yyyy-MM-dd) in the business timezone. */
export function businessToday(now: Date = new Date()): string {
  return formatInTimeZone(now, BUSINESS_TZ, "yyyy-MM-dd");
}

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
