export type CalendarCategory = "work" | "personal" | "focus";

export type WidgetTheme = "dark" | "light";

export type WidgetMode = "popover" | "desktop";

export type WindowPosition =
  | "bottom-right"
  | "top-right"
  | "bottom-left"
  | "top-left";

export type WidgetStateMode = "online" | "offline" | "empty" | "loading";

export type WidgetView = "agenda" | "settings";

export interface CalendarEvent {
  id: string;
  googleEventId?: string;
  calendarId?: string;
  title: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  day: "today" | "tomorrow";
  rawDateIso?: string; // YYYY-MM-DD para edicao de horario
  startDateIso?: string; // YYYY-MM-DD real de inicio
  endDateIso?: string; // YYYY-MM-DD real de fim
  isAllDay?: boolean;
  category: CalendarCategory;
  categoryLabel: string;
  location?: string;
  description?: string;
  dateLabel?: string;
  meetingUrl?: string;
  htmlLink?: string;
  isPast?: boolean;
  isFeatured?: boolean;
  countdownMinutes?: number;
}

export interface WidgetSettings {
  googleClientId: string;
  secretIcsUrl: string;
  isConnected: boolean;
  connectedEmail?: string;
  startWithWindows: boolean;
  syncIntervalMinutes: 5 | 10 | 15;
  mode: WidgetMode;
  windowPosition: WindowPosition;
  positionLocked: boolean;
  theme: WidgetTheme;
  blurOpacity: number; // 0..95 (%)
  blurRadius: number; // 0..32 (px)
}
