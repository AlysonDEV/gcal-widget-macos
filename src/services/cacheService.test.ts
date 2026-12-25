import { beforeEach, describe, expect, it } from "vitest";
import { CalendarEvent } from "../types/calendar";
import {
  formatDateCacheKey,
  formatMinutesAgo,
  loadEventsFromCache,
  saveEventsToCache,
} from "./cacheService";

describe("FEAT-03 — Cache Offline SQLite / Fallback", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("gera chave YYYY-MM-DD e formata tempo decorrido corretamente", () => {
    expect(formatDateCacheKey(new Date(2026, 11, 25, 14, 0, 0))).toBe("2026-12-25");
    expect(formatMinutesAgo(1000, 1030)).toBe("há menos de 1 min");
    expect(formatMinutesAgo(1000, 1600)).toBe("há 10 min");
    expect(formatMinutesAgo(1000, 8200)).toBe("há 2h");
  });

  it("salva e recupera snapshot de eventos offline por data", async () => {
    const date = new Date(2026, 11, 25, 14, 0, 0);
    const sample: CalendarEvent[] = [
      {
        id: "c1",
        title: "Reuniao Offline",
        startTime: "15:00",
        endTime: "16:00",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
      },
    ];

    await saveEventsToCache(date, sample);
    const loaded = await loadEventsFromCache(date);

    expect(loaded).not.toBeNull();
    expect(loaded!.events).toHaveLength(1);
    expect(loaded!.events[0].title).toBe("Reuniao Offline");
  });
});
