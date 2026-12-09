import { describe, expect, it } from "vitest";
import { buildIcs } from "./ics";

describe("buildIcs", () => {
  it("builds all-day events with escaping and CRLF", () => {
    const out = buildIcs(
      [{ uid: "a1", date: "2026-02-28", summary: "Luz, gas; agua" }],
      new Date("2026-01-01T00:00:00Z"),
    );
    expect(out).toContain("DTSTART;VALUE=DATE:20260228");
    expect(out).toContain("DTEND;VALUE=DATE:20260301");
    expect(out).toContain("SUMMARY:Luz\\, gas\; agua");
    expect(out.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(out.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
