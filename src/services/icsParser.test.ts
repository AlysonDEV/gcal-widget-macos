import { describe, expect, it, vi } from "vitest";
import { parseIcsEvents, validateIcsUrl } from "./icsParser";
import { fetchAndParseIcs } from "./icsService";

describe("FEAT-02 — Secret ICS/iCal Parser & Service", () => {
  it("TC-02.1: valida URL secreta .ics exigindo HTTPS válido", () => {
    expect(validateIcsUrl("https://calendar.google.com/calendar/ical/abc/basic.ics").valid).toBe(true);
    expect(validateIcsUrl("http://calendar.google.com/basic.ics").valid).toBe(false);
    expect(validateIcsUrl("").valid).toBe(false);
    expect(validateIcsUrl("nao-e-url").valid).toBe(false);
  });

  it("TC-02.2: interpreta VEVENTs com line unfolding, localização e link Google Meet", () => {
    const now = new Date(2026, 11, 25, 10, 0, 0); // 25/12/2026 10:00 local
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:evt-passado@google.com",
      "SUMMARY:Standup Passado",
      "DTSTART:20261225T080000",
      "DTEND:20261225T083000",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:evt-futuro@google.com",
      "SUMMARY:Daily Sync \\, Produto",
      "DTSTART:20261225T103000",
      "DTEND:20261225T110000",
      "DESCRIPTION:Link da reuniao: https://meet.google.com/abc-d",
      " efg-hij",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const events = parseIcsEvents(ics, now);
    expect(events).toHaveLength(2);
    expect(events[0].isPast).toBe(true);
    expect(events[1].title).toBe("Daily Sync , Produto");
    expect(events[1].meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
    expect(events[1].isFeatured).toBe(true);
    expect(events[1].countdownMinutes).toBe(30);
  });

  it("TC-02.3: interpreta eventos de dia inteiro (VALUE=DATE) e separa Hoje/Amanhã", () => {
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:allday-today",
      "SUMMARY:Feriado Natal",
      "DTSTART;VALUE=DATE:20261225",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:tomorrow-evt",
      "SUMMARY:Deep Work Amanha",
      "DTSTART:20261226T090000",
      "DTEND:20261226T100000",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\n");

    const events = parseIcsEvents(ics, now);
    expect(events).toHaveLength(2);
    expect(events[0].day).toBe("today");
    expect(events[0].startTime).toBe("Dia todo");
    expect(events[1].day).toBe("tomorrow");
    expect(events[1].category).toBe("focus");
  });

  it("TC-02.4: trata erro HTTP (ex: 404) ao buscar feed .ics sem quebrar", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }));

    await expect(
      fetchAndParseIcs("https://calendar.google.com/calendar/ical/invalido/basic.ics")
    ).rejects.toThrow("HTTP 404");

    fetchSpy.mockRestore();
  });
});
