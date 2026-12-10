import { Landmark } from "lucide-react";
import Image from "next/image";
import { assetLogo } from "@/lib/asset-logos";

/** The instrument's mark, or a neutral icon when there is none (bonds, obscure tickers). */
export function AssetLogo({
  symbol,
  size = 28,
}: {
  symbol: string;
  size?: number;
}) {
  const logo = assetLogo(symbol);
  const box = { width: size, height: size };
  if (!logo)
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        style={box}
        aria-hidden
      >
        <Landmark className="size-1/2" />
      </span>
    );
  return (
    <Image
      src={logo.src}
      alt=""
      width={size}
      height={size}
      style={box}
      className={
        logo.shape === "round"
          ? "shrink-0 rounded-full"
          : "shrink-0 rounded-lg ring-1 ring-border"
      }
    />
  );
}
