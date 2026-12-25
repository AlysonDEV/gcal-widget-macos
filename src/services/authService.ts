import { invoke } from "@tauri-apps/api/core";
import { CalendarEvent } from "../types/calendar";
import { extractMeetingUrl } from "./icsParser";

export interface AuthStatus {
  connected: boolean;
  hasClientId: boolean;
  hasClientSecret?: boolean;
  clientId: string;
  email?: string;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function saveGoogleClientIdNative(
  clientId: string,
  clientSecret?: string
): Promise<AuthStatus | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AuthStatus>("save_google_client_id", {
    clientId,
    clientSecret,
  });
}

export async function getGoogleAuthStatus(): Promise<AuthStatus | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AuthStatus>("get_auth_status");
}

export async function startGoogleOAuthFlow(
  clientId: string,
  writeAccess: boolean = false,
  clientSecret?: string
): Promise<AuthStatus> {
  if (!isTauriRuntime()) {
    return {
      connected: true,
      hasClientId: Boolean(clientId.trim()),
      hasClientSecret: Boolean(clientSecret?.trim()),
      clientId: clientId.trim(),
      email: "usuario@gmail.com",
    };
  }
  return invoke<AuthStatus>("start_google_oauth", {
    clientId,
    clientSecret,
    writeAccess,
  });
}

export async function disconnectGoogleAccount(): Promise<AuthStatus | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AuthStatus>("disconnect_google");
}

interface GoogleApiEventItem {
  id?: string;
  summary?: string;
  location?: string;
  description?: string;
  hangoutLink?: string;
  htmlLink?: string;
  calendarId?: string;
  calendarSummary?: string;
  isPrimaryCalendar?: boolean;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

function stripHtmlDescription(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
  return cleaned || undefined;
}

function formatDatePtBr(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(d);
}

function formatHHmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

export function mapGoogleApiEvents(
  payload: { items?: GoogleApiEventItem[] },
  selectedDate: Date = new Date(),
  realNow: Date = new Date()
): CalendarEvent[] {
  const items = payload?.items ?? [];
  const targetDay = startOfLocalDay(selectedDate);
  const nextDay = new Date(
    targetDay.getFullYear(),
    targetDay.getMonth(),
    targetDay.getDate() + 1
  );
  const isViewingRealToday = isSameLocalDay(targetDay, realNow);

  const mapped: { event: CalendarEvent; startMs: number; isAllDay: boolean }[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const startRaw = item.start?.dateTime || item.start?.date;
    if (!startRaw) continue;

    const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
    const startDate = isAllDay
      ? new Date(`${item.start!.date}T00:00:00`)
      : new Date(startRaw);
    const endRaw = item.end?.dateTime || item.end?.date;
    const endDate = endRaw
      ? isAllDay
        ? new Date(`${item.end!.date}T00:00:00`)
        : new Date(endRaw)
      : new Date(startDate.getTime() + (isAllDay ? 86400000 : 30 * 60000));

    let day: "today" | "tomorrow" | null = null;
    if (isAllDay) {
      // Eventos de dia inteiro tem end.date exclusivo no Google Calendar
      if (startDate <= targetDay && targetDay < endDate) day = "today";
      else if (startDate <= nextDay && nextDay < endDate) day = "tomorrow";
    } else {
      if (isSameLocalDay(startDate, targetDay)) day = "today";
      else if (isSameLocalDay(startDate, nextDay)) day = "tomorrow";
    }
    if (!day) continue;

    const meetingUrl =
      item.hangoutLink ||
      extractMeetingUrl(item.location, item.description);

    const calName = (item.calendarSummary || "").toLowerCase();
    const isHolidayOrSecondary =
      item.isPrimaryCalendar === false ||
      /feriado|holiday|anivers|birthday/.test(calName);

    const category = isHolidayOrSecondary ? "personal" : "work";
    const categoryLabel = isHolidayOrSecondary
      ? item.calendarSummary || "Feriados / Pessoal"
      : "Trabalho";

    const isPast =
      isViewingRealToday &&
      day === "today" &&
      !isAllDay &&
      endDate.getTime() <= realNow.getTime();

    const dateForIso = day === "today" ? targetDay : nextDay;
    const toYmd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
    const rawDateIso = toYmd(dateForIso);
    const startDateIso = toYmd(startDate);
    const endDateIso = toYmd(endDate);

    mapped.push({
      startMs: startDate.getTime(),
      isAllDay,
      event: {
        id: `${item.id || "gcal"}-${day}-${i}`,
        googleEventId: item.id,
        calendarId: item.calendarId || "primary",
        title: item.summary || "Evento sem título",
        startTime: isAllDay ? "Dia todo" : formatHHmm(startDate),
        endTime: isAllDay ? "" : formatHHmm(endDate),
        day,
        rawDateIso,
        startDateIso,
        endDateIso,
        isAllDay,
        category,
        categoryLabel,
        location: item.location || (meetingUrl ? "Google Meet" : item.calendarSummary),
        description: stripHtmlDescription(item.description),
        dateLabel: formatDatePtBr(dateForIso),
        meetingUrl,
        htmlLink: item.htmlLink,
        isPast,
      },
    });
  }

  mapped.sort((a, b) => {
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
    return a.startMs - b.startMs;
  });

  if (isViewingRealToday) {
    const nextToday = mapped.find(
      (m) => m.event.day === "today" && !m.event.isPast && !m.isAllDay
    );
    if (nextToday) {
      nextToday.event.isFeatured = true;
      nextToday.event.countdownMinutes = Math.max(
        1,
        Math.round((nextToday.startMs - realNow.getTime()) / 60000)
      );
    }
  }

  return mapped.map((m) => m.event);
}

export async function fetchGoogleCalendarEventsNative(
  selectedDate: Date = new Date()
): Promise<CalendarEvent[]> {
  if (!isTauriRuntime()) return [];
  const startOfDay = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate(),
    0,
    0,
    0
  );
  const endOfNextDay = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate() + 2,
    0,
    0,
    0
  );

  const payload = await invoke<{ items?: GoogleApiEventItem[] }>(
    "fetch_google_calendar_events",
    {
      timeMin: startOfDay.toISOString(),
      timeMax: endOfNextDay.toISOString(),
    }
  );
  return mapGoogleApiEvents(payload, selectedDate, new Date());
}

export async function updateGoogleCalendarEventNative(params: {
  calendarId: string;
  eventId: string;
  summary: string;
  description: string;
  location: string;
  startIso?: string;
  endIso?: string;
}): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("update_google_calendar_event", {
    calendarId: params.calendarId,
    eventId: params.eventId,
    summary: params.summary,
    description: params.description,
    location: params.location,
    startIso: params.startIso ?? null,
    endIso: params.endIso ?? null,
  });
}
