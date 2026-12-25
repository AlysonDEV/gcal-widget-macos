import { describe, expect, it } from "vitest";
import { CalendarEvent } from "../types/calendar";
import {
  addUnreadNotificationIds,
  findUpcomingEventsToNotify,
  markNotificationEventRead,
  syncUnreadTodayEvents,
} from "./notificationService";

describe("FEAT-08 — Notification Service & Tray Reminders", () => {
  it("detecta eventos futuros em até 10 minutos sem duplicar notificações", () => {
    const now = new Date(2026, 11, 25, 10, 20, 0);
    const notified = new Set<string>(["e-already"]);

    const events: CalendarEvent[] = [
      {
        id: "e-past",
        title: "Passado",
        startTime: "09:00",
        endTime: "09:30",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
        isPast: true,
      },
      {
        id: "e-already",
        title: "Já Notificado",
        startTime: "10:25",
        endTime: "10:55",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
      },
      {
        id: "e-due",
        title: "Daily Sync",
        startTime: "10:28",
        endTime: "11:00",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
      },
      {
        id: "e-later",
        title: "Mais Tarde",
        startTime: "14:00",
        endTime: "15:00",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
      },
    ];

    const due = findUpcomingEventsToNotify(events, notified, now, 10);
    expect(due).toHaveLength(1);
    expect(due[0].id).toBe("e-due");
  });

  it("conta eventos pendentes de hoje ao abrir (incluindo dia todo) e só limpa ao abrir cada item", () => {
    const unread = new Set<string>();
    const opened = new Set<string>();
    const events: CalendarEvent[] = [
      {
        id: "ev-natal",
        title: "Natal",
        startTime: "00:00",
        endTime: "23:59",
        day: "today",
        isAllDay: true,
        category: "personal",
        categoryLabel: "Feriados no Brasil",
      },
      {
        id: "ev-projeto",
        title: "Criar uma aplicação",
        startTime: "17:50",
        endTime: "18:15",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
      },
      {
        id: "ev-amanha",
        title: "Amanhã",
        startTime: "09:00",
        endTime: "10:00",
        day: "tomorrow",
        category: "work",
        categoryLabel: "Trabalho",
      },
    ];

    expect(syncUnreadTodayEvents(unread, opened, events)).toBe(2);
    expect(markNotificationEventRead(unread, "ev-natal", opened)).toEqual({
      changed: true,
      remaining: 1,
    });
    // Novo sync não re-adiciona o evento já aberto
    expect(syncUnreadTodayEvents(unread, opened, events)).toBe(1);
    expect(addUnreadNotificationIds(unread, [events[1]])).toBe(1);
    expect(markNotificationEventRead(unread, "ev-projeto", opened)).toEqual({
      changed: true,
      remaining: 0,
    });
  });
});
