export interface IcsEvent {
  uid: string;
  date: string; // yyyy-MM-dd (all-day)
  summary: string;
  description?: string;
}

const esc = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

const compact = (d: string) => d.replace(/-/g, "");

// RFC 5545 lines must be folded at 75 octets; we fold by characters, which is
// conservative enough for the short ASCII-heavy lines used here.
function fold(line: string): string {
  const parts: string[] = [];
  for (let i = 0; i < line.length; i += 74) parts.push(line.slice(i, i + 74));
  return parts.join("\r\n ");
}

export function buildIcs(events: IcsEvent[], now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Devengo//Bills//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Devengo",
  ];
  for (const e of events) {
    const [y, m, d] = e.date.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@devengo`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(next)}`,
      `SUMMARY:${esc(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
