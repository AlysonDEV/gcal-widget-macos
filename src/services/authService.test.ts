import { describe, expect, it } from "vitest";
import { mapGoogleApiEvents, startGoogleOAuthFlow } from "./authService";

describe("FEAT-01 — Auth Service & Google Calendar Mapper", () => {
  it("mapeia resposta da API do Google Calendar para Hoje/Amanhã com Meet e Próxima Reunião", () => {
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const events = mapGoogleApiEvents(
      {
        items: [
          {
            id: "g1",
            summary: "Daily Sync Google",
            start: { dateTime: new Date(2026, 11, 25, 10, 20, 0).toISOString() },
            end: { dateTime: new Date(2026, 11, 25, 10, 50, 0).toISOString() },
            hangoutLink: "https://meet.google.com/abc-defg-hij",
          },
          {
            id: "g2",
            summary: "Planejamento Amanhã",
            start: { dateTime: new Date(2026, 11, 26, 9, 0, 0).toISOString() },
            end: { dateTime: new Date(2026, 11, 26, 10, 0, 0).toISOString() },
          },
        ],
      },
      now,
      now
    );

    expect(events).toHaveLength(2);
    expect(events[0].day).toBe("today");
    expect(events[0].isFeatured).toBe(true);
    expect(events[0].countdownMinutes).toBe(20);
    expect(events[0].meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
    expect(events[1].day).toBe("tomorrow");
  });

  it("mapeia feriados de calendários secundários e eventos multi-dia ao navegar para outra data", () => {
    const selected24 = new Date(2026, 11, 24, 12, 0, 0);
    const realNow = new Date(2026, 11, 25, 14, 0, 0);
    const events = mapGoogleApiEvents(
      {
        items: [
          {
            id: "hol-natal",
            summary: "Natal",
            calendarSummary: "Feriados no Brasil",
            isPrimaryCalendar: false,
            start: { date: "2026-12-25" },
            end: { date: "2026-12-26" },
          },
          {
            id: "multi-dom",
            summary: "Comprar domínio",
            isPrimaryCalendar: true,
            start: { date: "2026-12-11" },
            end: { date: "2026-12-17" },
          },
        ],
      },
      selected24,
      realNow
    );

    // No dia 24, o Natal (25) aparece na seção do dia seguinte (tomorrow)
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe("Natal");
    expect(events[0].day).toBe("tomorrow");
    expect(events[0].category).toBe("personal");
  });

  it("executa startGoogleOAuthFlow com fallback seguro fora do runtime Tauri", async () => {
    const status = await startGoogleOAuthFlow("123-test.apps.googleusercontent.com");
    expect(status.connected).toBe(true);
    expect(status.hasClientId).toBe(true);
  });
});
