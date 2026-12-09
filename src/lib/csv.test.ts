import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes, escapes and neutralizes formulas but keeps negative numbers", () => {
    const out = toCsv([
      { a: 'x,"y"', b: "=SUM(A1)", c: "-1500.5", d: null, e: { k: 1 } },
    ]);
    expect(out).toBe(
      'a,b,c,d,e\r\n"x,""y""",\'=SUM(A1),-1500.5,,"{""k"":1}"\r\n',
    );
  });
  it("is empty for no rows", () => expect(toCsv([])).toBe(""));
});
