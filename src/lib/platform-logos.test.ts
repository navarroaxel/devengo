import { describe, expect, it } from "vitest";
import { platformLogo } from "./platform-logos";

describe("platformLogo", () => {
  it("matches a known platform ignoring case and padding", () => {
    expect(platformLogo(" Coindepo ")).toBe("/crypto/coindepo.png");
    expect(platformLogo("NEXO")).toBe("/crypto/nexo.png");
  });

  it("has no logo for other accounts", () => {
    expect(platformLogo("Banco Galicia")).toBeNull();
  });
});
