/** A minimal iCalendar (RFC 5545) file holding one event. */
export type CalendarEvent = {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  location: string;
  description: string;
};

const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

const escape = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/[;,]/g, "\\$&")
    .replace(/\r\n|\r|\n/g, "\\n");

/** Lines longer than 75 bytes continue on the next line after a space. */
function fold(line: string) {
  const parts = [""];
  let size = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    // Continuation lines start with a space, which counts towards the limit.
    const limit = parts.length === 1 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push("");
      size = 0;
    }
    parts[parts.length - 1] += character;
    size += bytes;
  }
  return parts.join("\r\n ");
}

export function buildCalendarFile(event: CalendarEvent, now = new Date()) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Keyline//Visits//EN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(event.start)}`,
    `DTEND:${stamp(event.end)}`,
    `SUMMARY:${escape(event.summary)}`,
    `LOCATION:${escape(event.location)}`,
    `DESCRIPTION:${escape(event.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map(fold)
    .join("\r\n")
    .concat("\r\n");
}
