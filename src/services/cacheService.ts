import { invoke } from "@tauri-apps/api/core";
import { CalendarEvent } from "../types/calendar";

interface NativeCachedSnapshot {
  payloadJson: string;
  updatedAtUnix: number;
}

export interface LoadedCacheResult {
  events: CalendarEvent[];
  updatedAtUnix: number;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function formatDateCacheKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatMinutesAgo(updatedAtUnix: number, nowUnix: number = Math.floor(Date.now() / 1000)): string {
  const diffSec = Math.max(0, nowUnix - updatedAtUnix);
  const mins = Math.floor(diffSec / 60);
  if (mins <= 1) return "há menos de 1 min";
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.floor(mins / 60);
  return `há ${hours}h`;
}

export async function saveEventsToCache(
  date: Date,
  events: CalendarEvent[]
): Promise<void> {
  const dateKey = formatDateCacheKey(date);
  const payloadJson = JSON.stringify(events);

  if (isTauriRuntime()) {
    await invoke("save_cached_events", { dateKey, payloadJson });
    return;
  }

  try {
    const snapshot: NativeCachedSnapshot = {
      payloadJson,
      updatedAtUnix: Math.floor(Date.now() / 1000),
    };
    localStorage.setItem(`gcal_cache_${dateKey}`, JSON.stringify(snapshot));
  } catch {
    // Ignora erro de quota
  }
}

export async function loadEventsFromCache(
  date: Date
): Promise<LoadedCacheResult | null> {
  const dateKey = formatDateCacheKey(date);

  if (isTauriRuntime()) {
    const res = await invoke<NativeCachedSnapshot | null>("load_cached_events", {
      dateKey,
    });
    if (!res) return null;
    try {
      return {
        events: JSON.parse(res.payloadJson) as CalendarEvent[],
        updatedAtUnix: res.updatedAtUnix,
      };
    } catch {
      return null;
    }
  }

  try {
    const raw = localStorage.getItem(`gcal_cache_${dateKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NativeCachedSnapshot;
    return {
      events: JSON.parse(parsed.payloadJson) as CalendarEvent[],
      updatedAtUnix: parsed.updatedAtUnix,
    };
  } catch {
    return null;
  }
}
