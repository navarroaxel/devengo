import { Landmark } from "lucide-react";
import Image from "next/image";
import { platformLogo } from "@/lib/platform-logos";

/** The platform's round mark, or a neutral bank icon when we have none. */
export function PlatformLogo({
  accountName,
  size = 36,
  generic = true,
}: {
  accountName: string;
  size?: number;
  /** Draw the neutral icon when the platform has no mark; false renders nothing. */
  generic?: boolean;
}) {
  const src = platformLogo(accountName);
  if (!src && !generic) return null;
  return src ? (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Landmark className="size-1/2" />
    </span>
  );
}
