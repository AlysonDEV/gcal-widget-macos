import { invoke } from "@tauri-apps/api/core";
import { CalendarEvent } from "../types/calendar";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function findUpcomingEventsToNotify(
  events: CalendarEvent[],
  alreadyNotifiedIds: Set<string>,
  now: Date = new Date(),
  leadMinutes: number = 10
): CalendarEvent[] {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  return events.filter((ev) => {
    if (ev.day !== "today" || ev.isPast || ev.isAllDay) return false;
    if (alreadyNotifiedIds.has(ev.id)) return false;

    const match = /^(\d{2}):(\d{2})$/.exec(ev.startTime);
    if (!match) return false;

    const evMinutes = Number(match[1]) * 60 + Number(match[2]);
    const diff = evMinutes - nowMinutes;
    return diff >= 0 && diff <= leadMinutes;
  });
}

export function addUnreadNotificationIds(
  unreadIds: Set<string>,
  events: CalendarEvent[]
): number {
  for (const ev of events) {
    unreadIds.add(ev.id);
  }
  return unreadIds.size;
}

export function syncUnreadTodayEvents(
  unreadIds: Set<string>,
  openedIds: Set<string>,
  events: CalendarEvent[]
): number {
  const validTodayIds = new Set<string>();
  for (const ev of events) {
    if (ev.day === "today" && !ev.isPast) {
      validTodayIds.add(ev.id);
      if (!openedIds.has(ev.id)) {
        unreadIds.add(ev.id);
      }
    }
  }
  for (const id of Array.from(unreadIds)) {
    if (id !== "__test_notification__" && !validTodayIds.has(id)) {
      unreadIds.delete(id);
    }
  }
  return unreadIds.size;
}

export function markNotificationEventRead(
  unreadIds: Set<string>,
  eventId: string,
  openedIds?: Set<string>
): { changed: boolean; remaining: number } {
  if (openedIds) {
    openedIds.add(eventId);
  }
  const changed = unreadIds.delete(eventId);
  return { changed, remaining: unreadIds.size };
}

export async function sendWindowsNotification(
  title: string,
  body: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("send_windows_notification", { title, body });
}
