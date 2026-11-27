import type { ScheduleSlot } from "./readiness";

function escapeIcs(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function parseHHMM(timeStr: string): { hh: number; mm: number } {
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})/);
  if (!m) return { hh: 9, mm: 0 };
  return { hh: Math.min(23, Math.max(0, Number(m[1]))), mm: Math.min(59, Math.max(0, Number(m[2]))) };
}

function nextWeekdayDate(targetDay: number): Date {
  const d = new Date();
  const diff = (targetDay - d.getUTCDay() + 7) % 7;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

function fmtLocal(d: Date, hh: number, mm: number): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}T${String(hh).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
}

/**
 * Generates an RFC 5545 .ics calendar feed from the user's weekday and weekend schedule.
 * Importable into Google Calendar, Apple Calendar, and Outlook.
 */
export function buildScheduleIcs(weekday: ScheduleSlot[], weekend: ScheduleSlot[], tz = "Asia/Kolkata"): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Life OS//Schedule Sync//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Life OS Schedule",
    `X-WR-TIMEZONE:${escapeIcs(tz)}`,
  ];

  const addBlock = (slots: ScheduleSlot[], byDay: string, anchorDay: number, prefix: string) => {
    const base = nextWeekdayDate(anchorDay);
    slots.forEach((slot, idx) => {
      const { hh, mm } = parseHHMM(slot.time);
      const endMin = hh * 60 + mm + 45;
      const eh = Math.min(23, Math.floor(endMin / 60));
      const em = endMin % 60;
      lines.push(
        "BEGIN:VEVENT",
        `UID:lifeos-${prefix}-${idx}@lifeos.local`,
        `DTSTART;TZID=${escapeIcs(tz)}:${fmtLocal(base, hh, mm)}`,
        `DTEND;TZID=${escapeIcs(tz)}:${fmtLocal(base, eh, em)}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
        `SUMMARY:${escapeIcs(`[${slot.track}] ${slot.activity}`)}`,
        `DESCRIPTION:${escapeIcs("Synced from Life OS daily schedule.")}`,
        "BEGIN:VALARM",
        "TRIGGER:-PT10M",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcs(slot.activity)}`,
        "END:VALARM",
        "END:VEVENT",
      );
    });
  };

  addBlock(weekday, "MO,TU,WE,TH,FR", 1, "wd");
  addBlock(weekend, "SA,SU", 6, "we");
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
