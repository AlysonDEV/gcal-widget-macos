import { CalendarCategory, CalendarEvent } from "../types/calendar";

const MEETING_URL_REGEX =
  /https:\/\/(?:meet\.google\.com\/[a-z-]+|(?:[a-z0-9-]+\.)?zoom\.us\/j\/\d+(?:\?[^\s"<>]*)?|teams\.microsoft\.com\/l\/meetup-join\/[^\s"<>]+)/i;

export function validateIcsUrl(rawUrl: string): {
  valid: boolean;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: "Informe uma URL .ics válida." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return {
        valid: false,
        error: "Por segurança, a URL secreta .ics deve usar HTTPS.",
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: "Formato de URL inválido." };
  }
}

export function extractMeetingUrl(...fields: (string | undefined)[]): string | undefined {
  for (const field of fields) {
    if (!field) continue;
    const match = field.match(MEETING_URL_REGEX);
    if (match) return match[0];
  }
  return undefined;
}

/** Desdobra linhas RFC 5545 (CRLF + espaço/tab) e decodifica escapes básicos */
function unfoldIcsLines(icsContent: string): string[] {
  const normalized = icsContent.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const unfolded = normalized.replace(/\n[ \t]/g, "");
  return unfolded.split("\n");
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

interface ParsedIcsDate {
  date: Date;
  isAllDay: boolean;
}

function parseIcsDate(rawValue: string): ParsedIcsDate | null {
  const val = rawValue.trim();

  // Dia inteiro: YYYYMMDD
  const dateOnlyMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(val);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return {
      date: new Date(Number(y), Number(m) - 1, Number(d), 0, 0, 0, 0),
      isAllDay: true,
    };
  }

  // Data e hora: YYYYMMDDTHHmmss(Z)?
  const dateTimeMatch =
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(val);
  if (!dateTimeMatch) return null;

  const [, y, m, d, hh, mm, ss, isUtc] = dateTimeMatch;
  if (isUtc) {
    return {
      date: new Date(
        Date.UTC(
          Number(y),
          Number(m) - 1,
          Number(d),
          Number(hh),
          Number(mm),
          Number(ss)
        )
      ),
      isAllDay: false,
    };
  }

  return {
    date: new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss)
    ),
    isAllDay: false,
  };
}

function formatHHmm(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function inferCategory(title: string, location?: string): {
  category: CalendarCategory;
  categoryLabel: string;
} {
  const text = `${title} ${location ?? ""}`.toLowerCase();
  if (/\b(foco|deep work|estudo|leitura)\b/.test(text)) {
    return { category: "focus", categoryLabel: "Foco" };
  }
  if (/\b(academia|médico|medico|família|familia|pessoal|almoço|almoco)\b/.test(text)) {
    return { category: "personal", categoryLabel: "Pessoal" };
  }
  return { category: "work", categoryLabel: "Trabalho" };
}

export function parseIcsEvents(
  icsContent: string,
  now: Date = new Date()
): CalendarEvent[] {
  const lines = unfoldIcsLines(icsContent);
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );

  interface RawEvent {
    uid?: string;
    summary?: string;
    dtstart?: string;
    dtend?: string;
    location?: string;
    description?: string;
    url?: string;
  }

  const rawEvents: RawEvent[] = [];
  let current: RawEvent | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) rawEvents.push(current);
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const keyPart = line.slice(0, colonIdx).toUpperCase();
    const key = keyPart.split(";")[0];
    const value = line.slice(colonIdx + 1);

    if (key === "UID") current.uid = value.trim();
    else if (key === "SUMMARY") current.summary = unescapeIcsText(value);
    else if (key === "DTSTART") current.dtstart = value;
    else if (key === "DTEND") current.dtend = value;
    else if (key === "LOCATION") current.location = unescapeIcsText(value);
    else if (key === "DESCRIPTION") current.description = unescapeIcsText(value);
    else if (key === "URL") current.url = value.trim();
  }

  const parsedEvents: { event: CalendarEvent; startMs: number }[] = [];

  for (let i = 0; i < rawEvents.length; i++) {
    const raw = rawEvents[i];
    if (!raw.dtstart) continue;

    const startParsed = parseIcsDate(raw.dtstart);
    if (!startParsed) continue;

    let day: "today" | "tomorrow" | null = null;
    if (isSameLocalDay(startParsed.date, now)) day = "today";
    else if (isSameLocalDay(startParsed.date, tomorrow)) day = "tomorrow";

    if (!day) continue;

    const endParsed = raw.dtend ? parseIcsDate(raw.dtend) : null;
    const endDate =
      endParsed?.date ??
      new Date(startParsed.date.getTime() + 30 * 60 * 1000);

    const title = raw.summary || "Evento sem título";
    const meetingUrl = extractMeetingUrl(
      raw.url,
      raw.location,
      raw.description
    );
    const { category, categoryLabel } = inferCategory(title, raw.location);

    const isPast =
      day === "today" &&
      !startParsed.isAllDay &&
      endDate.getTime() <= now.getTime();

    parsedEvents.push({
      startMs: startParsed.date.getTime(),
      event: {
        id: raw.uid || `ics-evt-${i}`,
        title,
        startTime: startParsed.isAllDay ? "Dia todo" : formatHHmm(startParsed.date),
        endTime: startParsed.isAllDay ? "" : formatHHmm(endDate),
        day,
        category,
        categoryLabel,
        location: raw.location || (meetingUrl ? "Reunião online" : undefined),
        description: raw.description || undefined,
        dateLabel: startParsed.date.toLocaleDateString("pt-BR"),
        meetingUrl,
        isPast,
      },
    });
  }

  parsedEvents.sort((a, b) => a.startMs - b.startMs);

  // Marca o próximo evento futuro de hoje como Próxima Reunião (isFeatured)
  const nextToday = parsedEvents.find(
    (item) => item.event.day === "today" && !item.event.isPast
  );
  if (nextToday) {
    const diffMin = Math.max(
      1,
      Math.round((nextToday.startMs - now.getTime()) / 60000)
    );
    nextToday.event.isFeatured = true;
    nextToday.event.countdownMinutes = diffMin;
  }

  return parsedEvents.map((p) => p.event);
}
