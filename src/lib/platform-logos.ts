// Marks for the platforms we hold money on, keyed by the account's name
// (case and spacing ignored). Anything not listed falls back to a generic icon.
const LOGOS: Record<string, string> = {
  coindepo: "/crypto/coindepo.png",
  nexo: "/crypto/nexo.png",
};

export function platformLogo(accountName: string): string | null {
  return LOGOS[accountName.trim().toLowerCase()] ?? null;
}
