import { describe, expect, it } from "vitest";
import { CalendarEvent } from "../types/calendar";
import {
  addUnreadNotificationIds,
  findUpcomingEventsToNotify,
  markNotificationEventRead,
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

  it("mantém badge não lido até o usuário abrir o evento específico na tela", () => {
    const unread = new Set<string>();
    const due: CalendarEvent[] = [
      {
        id: "ev-1",
        title: "Reunião 1",
        startTime: "16:50",
        endTime: "17:20",
        day: "today",
        category: "work",
        categoryLabel: "Trabalho",
      },
      {
        id: "ev-2",
        title: "Reunião 2",
        startTime: "16:55",
        endTime: "17:30",
        day: "today",
        category: "personal",
        categoryLabel: "Pessoal",
      },
    ];

    expect(addUnreadNotificationIds(unread, due)).toBe(2);
    expect(markNotificationEventRead(unread, "ev-other")).toEqual({
      changed: false,
      remaining: 2,
    });
    expect(markNotificationEventRead(unread, "ev-1")).toEqual({
      changed: true,
      remaining: 1,
    });
    expect(markNotificationEventRead(unread, "ev-2")).toEqual({
      changed: true,
      remaining: 0,
    });
  });
});
