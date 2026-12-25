import { CalendarEvent } from "../types/calendar";
import { parseIcsEvents, validateIcsUrl } from "./icsParser";

export interface IcsSyncResult {
  events: CalendarEvent[];
  syncedAt: string;
}

export async function fetchAndParseIcs(
  url: string,
  now: Date = new Date()
): Promise<IcsSyncResult> {
  const validation = validateIcsUrl(url);
  if (!validation.valid) {
    throw new Error(validation.error || "URL .ics inválida.");
  }

  const response = await fetch(url.trim(), {
    method: "GET",
    headers: { Accept: "text/calendar, text/plain" },
  });

  if (!response.ok) {
    throw new Error(`Falha ao buscar agenda (.ics): HTTP ${response.status}`);
  }

  const icsText = await response.text();
  const events = parseIcsEvents(icsText, now);

  return {
    events,
    syncedAt: now.toISOString(),
  };
}
