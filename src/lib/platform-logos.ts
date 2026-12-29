export interface PlatformLogoSrc {
  src: string;
  /** Exchanges ship round marks; brokers and banks are rounded squares. */
  shape: "round" | "square";
}

// Marks for the platforms we hold money on, keyed by the account's name with
// case, spacing and accents ignored. Anything not listed falls back to a
// generic icon. To add one, drop the image in public/ and add a line here.
// A Map, so names like "constructor" or "__proto__" never hit Object.prototype.
const LOGOS = new Map<string, PlatformLogoSrc>(
  Object.entries({
    coindepo: { src: "/crypto/coindepo.png", shape: "round" },
    nexo: { src: "/crypto/nexo.png", shape: "round" },
    belo: { src: "/exchanges/belo.png", shape: "round" },
    fiwind: { src: "/exchanges/fiwind.png", shape: "round" },
    satoshitango: { src: "/exchanges/satoshitango.png", shape: "round" },
    bullmarket: { src: "/exchanges/bullmarket.png", shape: "square" },
    "banco galicia": { src: "/exchanges/galicia.png", shape: "square" },
    cocos: { src: "/exchanges/cocos.png", shape: "square" },
    uala: { src: "/exchanges/uala.png", shape: "square" },
    wise: { src: "/exchanges/wise.png", shape: "square" },
    xtb: { src: "/exchanges/xtb.png", shape: "square" },
    bybit: { src: "/exchanges/bybit.png", shape: "square" },
  } satisfies Record<string, PlatformLogoSrc>),
);

const key = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();

export function platformLogo(accountName: string): PlatformLogoSrc | null {
  return LOGOS.get(key(accountName)) ?? null;
}
