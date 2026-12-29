import { describe, expect, it } from "vitest";
import { platformLogo } from "./platform-logos";

describe("platformLogo", () => {
  it("matches a known platform ignoring case and padding", () => {
    expect(platformLogo(" Coindepo ")?.src).toBe("/crypto/coindepo.png");
    expect(platformLogo("NEXO")?.src).toBe("/crypto/nexo.png");
  });

  it("ignores accents", () => {
    expect(platformLogo("Ualá")?.src).toBe("/exchanges/uala.png");
  });

  it("knows the brokers and banks", () => {
    expect(platformLogo("BullMarket")?.shape).toBe("square");
    expect(platformLogo("Banco Galicia")?.src).toBe("/exchanges/galicia.png");
    expect(platformLogo("XTB")?.src).toBe("/exchanges/xtb.png");
  });

  it("shows Bybit's wordmark as a rounded square, not cropped into a circle", () => {
    expect(platformLogo("Bybit")).toEqual({
      src: "/exchanges/bybit.png",
      shape: "square",
    });
  });

  it("has no logo for other accounts", () => {
    expect(platformLogo("Sueldo")).toBeNull();
  });

  it("never resolves inherited object properties", () => {
    expect(platformLogo("constructor")).toBeNull();
    expect(platformLogo("__proto__")).toBeNull();
    expect(platformLogo("toString")).toBeNull();
  });
});
