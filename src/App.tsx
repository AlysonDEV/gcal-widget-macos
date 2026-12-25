import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgendaHeader, CalendarFilter } from "./components/AgendaHeader";
import { EventDetailView } from "./components/EventDetailView";
import { FeaturedMeetingCard } from "./components/FeaturedMeetingCard";
import { SettingsView } from "./components/SettingsView";
import { TimelineSection } from "./components/TimelineSection";
import { INITIAL_EVENTS } from "./data/mockEvents";
import {
  fetchGoogleCalendarEventsNative,
  getGoogleAuthStatus,
  updateGoogleCalendarEventNative,
} from "./services/authService";
import {
  formatMinutesAgo,
  loadEventsFromCache,
  saveEventsToCache,
} from "./services/cacheService";
import { fetchAndParseIcs } from "./services/icsService";
import {
  addUnreadNotificationIds,
  findUpcomingEventsToNotify,
  markNotificationEventRead,
  sendWindowsNotification,
  syncUnreadTodayEvents,
} from "./services/notificationService";
import {
  getNativeWindowOuterPosition,
  moveNativeWindowTo,
  openExternalUrl,
  setNativePositionLocked,
  setNativeWidgetMode,
  setNativeWindowDragging,
  setNativeWindowPosition,
  setNativeWindowTheme,
  setTrayUpdateIndicator,
  setUnreadTrayBadge,
} from "./services/trayService";
import {
  checkForUpdates,
  getAppVersion,
  UpdateCheckResult,
} from "./services/updaterService";
import {
  CalendarEvent,
  WidgetSettings,
  WidgetStateMode,
  WidgetView,
} from "./types/calendar";

const SETTINGS_STORAGE_KEY = "gcal_widget_settings_v1";

const DEFAULT_SETTINGS: WidgetSettings = {
  googleClientId: "",
  secretIcsUrl: "",
  isConnected: false,
  startWithWindows: true,
  syncIntervalMinutes: 10,
  mode: "popover",
  windowPosition: "bottom-right",
  positionLocked: false,
  theme: "dark",
  blurOpacity: 76,
  blurRadius: 28,
};

function loadInitialSettings(): WidgetSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface AppProps {
  initialStateMode?: WidgetStateMode;
}

export default function App({ initialStateMode }: AppProps) {
  const isTauri =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

  const [view, setView] = useState<WidgetView>("agenda");
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [appVersion, setAppVersion] = useState("0.1.3");
  const [initialUpdateInfo, setInitialUpdateInfo] =
    useState<UpdateCheckResult | null>(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [stateMode, setStateMode] = useState<WidgetStateMode>(
    initialStateMode ?? (isTauri ? "loading" : "online")
  );
  const [events, setEvents] = useState<CalendarEvent[]>(
    initialStateMode || !isTauri ? INITIAL_EVENTS : []
  );
  const [authChecked, setAuthChecked] = useState(!isTauri);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<CalendarFilter>("all");
  const [isSyncing, setIsSyncing] = useState(false);
  const [settings, setSettings] = useState<WidgetSettings>(loadInitialSettings);
  const syncTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const unreadEventIdsRef = useRef<Set<string>>(new Set());
  const openedEventIdsRef = useRef<Set<string>>(new Set());
  const dragOriginRef = useRef<{
    mouseX: number;
    mouseY: number;
    winX: number;
    winY: number;
    dpr: number;
  } | null>(null);

  const selectedDate = useMemo(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + dayOffset);
    return d;
  }, [dayOffset]);

  const dateLabel = useMemo(() => {
    const formatted = new Intl.DateTimeFormat("pt-BR", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(selectedDate);
    return formatted.replace(/\.$/, "");
  }, [selectedDate]);

  useEffect(() => {
    mountedRef.current = true;
    if (isTauri) {
      void (async () => {
        try {
          const ver = await getAppVersion();
          if (mountedRef.current && ver) setAppVersion(ver);
        } catch {
          // Ignora erro ao obter versao
        }
        try {
          const upd = await checkForUpdates();
          if (!mountedRef.current) return;
          setInitialUpdateInfo(upd);
          if (upd.updateAvailable) {
            void setTrayUpdateIndicator(true);
            void sendWindowsNotification(
              `Atualização disponível (v${upd.latestVersion})`,
              "Abra Configurações para baixar e instalar."
            );
          }
        } catch {
          // Ignora erro silencioso de rede na checagem inicial
        }
      })();
      void (async () => {
        try {
          const status = await getGoogleAuthStatus();
          if (!mountedRef.current || !status) return;
          setSettings((prev) => ({
            ...prev,
            googleClientId: status.clientId || prev.googleClientId,
            isConnected: status.connected,
            connectedEmail: status.email,
          }));
        } catch {
          // Ignora erro ao checar status
        } finally {
          if (mountedRef.current) {
            setAuthChecked(true);
          }
        }
      })();
    }
    return () => {
      mountedRef.current = false;
    };
  }, [isTauri]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme);
    const effectiveAlpha = isDraggingWindow
      ? 1
      : Math.min(0.95, Math.max(0, settings.blurOpacity / 100));
    document.documentElement.style.setProperty(
      "--widget-alpha",
      String(effectiveAlpha)
    );
    document.documentElement.style.setProperty(
      "--widget-blur",
      isDraggingWindow
        ? "0px"
        : `${Math.min(32, Math.max(0, settings.blurRadius))}px`
    );
    if (!isDraggingWindow) {
      void setNativeWindowTheme(
        settings.theme,
        settings.blurOpacity,
        settings.blurRadius
      );
    }
  }, [settings.theme, settings.blurOpacity, settings.blurRadius, isDraggingWindow]);

  useEffect(() => {
    void setNativeWindowPosition(settings.windowPosition);
  }, [settings.windowPosition]);

  useEffect(() => {
    void setNativeWidgetMode(settings.mode);
  }, [settings.mode]);

  useEffect(() => {
    void setNativePositionLocked(settings.positionLocked);
  }, [settings.positionLocked]);

  // Performance-watchdog: pausa animacao de sync quando oculto, mas mantem badge ate abrir o item
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        setIsSyncing(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const updateSettings = (patch: Partial<WidgetSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignora erro de quota
      }
      return next;
    });
  };

  const syncFromIcs = useCallback(async (icsUrl: string, targetDate: Date) => {
    if (!icsUrl.trim()) {
      setEvents(INITIAL_EVENTS);
      setSyncError(null);
      setStateMode("online");
      return;
    }
    setIsSyncing(true);
    setStateMode("loading");
    setSyncError(null);
    try {
      const result = await fetchAndParseIcs(icsUrl, targetDate);
      if (!mountedRef.current) return;
      setEvents(result.events);
      void saveEventsToCache(targetDate, result.events);
      const hasToday = result.events.some((e) => e.day === "today");
      setStateMode(hasToday ? "online" : "empty");
    } catch (err) {
      if (!mountedRef.current) return;
      const cached = await loadEventsFromCache(targetDate);
      if (!mountedRef.current) return;
      if (cached && cached.events.length > 0) {
        setEvents(cached.events);
        setSyncError(
          `Exibindo cache SQLite local (atualizado ${formatMinutesAgo(cached.updatedAtUnix)})`
        );
      } else {
        setSyncError(
          err instanceof Error ? err.message : "Erro ao sincronizar .ics"
        );
      }
      setStateMode("offline");
    } finally {
      if (mountedRef.current) {
        setIsSyncing(false);
      }
    }
  }, []);

  const syncFromGoogle = useCallback(async (targetDate: Date) => {
    setIsSyncing(true);
    setStateMode("loading");
    setSyncError(null);
    try {
      const apiEvents = await fetchGoogleCalendarEventsNative(targetDate);
      if (!mountedRef.current) return;
      setEvents(apiEvents);
      void saveEventsToCache(targetDate, apiEvents);
      const hasToday = apiEvents.some((e) => e.day === "today");
      setStateMode(hasToday ? "online" : "empty");
    } catch (err) {
      if (!mountedRef.current) return;
      const cached = await loadEventsFromCache(targetDate);
      if (!mountedRef.current) return;
      if (cached && cached.events.length > 0) {
        setEvents(cached.events);
        setSyncError(
          `Exibindo cache SQLite local (atualizado ${formatMinutesAgo(cached.updatedAtUnix)})`
        );
      } else {
        setSyncError(
          err instanceof Error ? err.message : "Erro ao buscar Google Calendar"
        );
      }
      setStateMode("offline");
    } finally {
      if (mountedRef.current) {
        setIsSyncing(false);
      }
    }
  }, []);

  // Sync automatico no intervalo configurado (continua ativo para notificar novos eventos mesmo oculto)
  useEffect(() => {
    if (initialStateMode && initialStateMode !== "online") return;
    const hasRemoteSource =
      (settings.isConnected && isTauri) || Boolean(settings.secretIcsUrl.trim());
    if (!hasRemoteSource) return;

    const intervalMs = settings.syncIntervalMinutes * 60_000;
    const timer = window.setInterval(() => {
      if (settings.isConnected && isTauri) {
        void syncFromGoogle(selectedDate);
      } else if (settings.secretIcsUrl.trim()) {
        void syncFromIcs(settings.secretIcsUrl, selectedDate);
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [
    initialStateMode,
    isTauri,
    settings.isConnected,
    settings.secretIcsUrl,
    settings.syncIntervalMinutes,
    selectedDate,
    syncFromGoogle,
    syncFromIcs,
  ]);

  useEffect(() => {
    if (initialStateMode && initialStateMode !== "online") return;
    if (!authChecked) return;

    if (settings.isConnected && isTauri) {
      void syncFromGoogle(selectedDate);
    } else if (settings.secretIcsUrl.trim()) {
      void syncFromIcs(settings.secretIcsUrl, selectedDate);
    } else if (isTauri) {
      setEvents(INITIAL_EVENTS);
      setStateMode("online");
    }
  }, [
    authChecked,
    isTauri,
    settings.isConnected,
    settings.secretIcsUrl,
    selectedDate,
    initialStateMode,
    syncFromGoogle,
    syncFromIcs,
  ]);

  const filteredEvents = useMemo(() => {
    if (activeFilter === "all") return events;
    return events.filter((e) => e.category === activeFilter);
  }, [activeFilter, events]);

  const todayEvents = useMemo(
    () =>
      stateMode === "empty"
        ? []
        : filteredEvents.filter((e) => e.day === "today"),
    [filteredEvents, stateMode]
  );

  const tomorrowEvents = useMemo(
    () => filteredEvents.filter((e) => e.day === "tomorrow"),
    [filteredEvents]
  );

  const featuredEvent = useMemo(
    () => todayEvents.find((e) => e.isFeatured),
    [todayEvents]
  );

  const handleSync = () => {
    if (isSyncing) return;
    if (settings.isConnected && "__TAURI_INTERNALS__" in window) {
      void syncFromGoogle(selectedDate);
      return;
    }
    if (settings.secretIcsUrl.trim()) {
      void syncFromIcs(settings.secretIcsUrl, selectedDate);
      return;
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    setIsSyncing(true);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      setIsSyncing(false);
    }, 600);
  };

  // Sincroniza contagem de eventos pendentes de hoje na bandeja e dispara lembretes (10 min antes)
  useEffect(() => {
    if (stateMode !== "online") return;

    const initialCount = syncUnreadTodayEvents(
      unreadEventIdsRef.current,
      openedEventIdsRef.current,
      events
    );
    void setUnreadTrayBadge(initialCount);

    if (events.length === 0) return;

    const checkUpcoming = () => {
      const due = findUpcomingEventsToNotify(
        events,
        notifiedIdsRef.current,
        new Date(),
        10
      );
      if (due.length === 0) return;

      for (const ev of due) {
        notifiedIdsRef.current.add(ev.id);
        openedEventIdsRef.current.delete(ev.id);
        void sendWindowsNotification(
          `Em breve (${ev.startTime}) — ${ev.title}`,
          ev.location || ev.categoryLabel
        );
      }
      const unreadCount = addUnreadNotificationIds(unreadEventIdsRef.current, due);
      void setUnreadTrayBadge(unreadCount);
    };

    checkUpcoming();
    const timer = window.setInterval(checkUpcoming, 60_000);
    return () => window.clearInterval(timer);
  }, [events, stateMode]);

  const handleSelectEvent = (ev: CalendarEvent) => {
    const { changed, remaining } = markNotificationEventRead(
      unreadEventIdsRef.current,
      ev.id,
      openedEventIdsRef.current
    );
    if (changed) {
      void setUnreadTrayBadge(remaining);
    } else if (unreadEventIdsRef.current.delete("__test_notification__")) {
      void setUnreadTrayBadge(unreadEventIdsRef.current.size);
    }
    setSelectedEvent(ev);
  };

  const handleTestNotification = async (): Promise<string> => {
    const targetEvent = todayEvents[0] ?? events[0];
    const targetId = targetEvent ? targetEvent.id : "__test_notification__";
    const title = targetEvent
      ? `Teste (${targetEvent.startTime}) — ${targetEvent.title}`
      : "GCal Widget — Teste de Lembrete";
    const body = targetEvent
      ? "Notificação de teste com aviso sonoro. Abra este item na agenda para limpar o badge."
      : "Notificação de teste com aviso sonoro e badge na bandeja.";

    await sendWindowsNotification(title, body);
    unreadEventIdsRef.current.add(targetId);
    await setUnreadTrayBadge(unreadEventIdsRef.current.size);

    return targetEvent
      ? `Notificação sonora enviada! Abra "${targetEvent.title}" na agenda para limpar o badge.`
      : "Notificação sonora enviada e badge 1 exibido na bandeja!";
  };

  const handleJoinMeeting = (url: string) => {
    void openExternalUrl(url);
  };

  const handleSaveEvent = async (updated: CalendarEvent) => {
    if (
      settings.isConnected &&
      isTauri &&
      updated.googleEventId &&
      updated.calendarId
    ) {
      let startIso: string | undefined;
      let endIso: string | undefined;
      const sDate = updated.startDateIso || updated.rawDateIso;
      const eDate = updated.endDateIso || sDate;
      if (!updated.isAllDay && sDate && eDate) {
        startIso = new Date(`${sDate}T${updated.startTime}:00`).toISOString();
        endIso = new Date(`${eDate}T${updated.endTime}:00`).toISOString();
      }
      await updateGoogleCalendarEventNative({
        calendarId: updated.calendarId,
        eventId: updated.googleEventId,
        summary: updated.title,
        description: updated.description || "",
        location: updated.location || "",
        startIso,
        endIso,
      });
    }

    setEvents((prev) => {
      const next = prev.map((e) => (e.id === updated.id ? updated : e));
      void saveEventsToCache(selectedDate, next);
      return next;
    });
    setSelectedEvent(updated);
  };

  const handleCopyLink = (url: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
  };

  const shellClasses = [
    "widget-shell",
    `mode-${settings.mode}`,
    settings.blurRadius === 0 || isTauri ? "is-no-blur" : "",
    settings.blurOpacity <= 25 ? "is-ultra-transparent" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className="app-canvas"
      onClick={() => {
        if (contextMenuPos) setContextMenuPos(null);
      }}
    >
      <main
        className={shellClasses}
        style={{ width: 384 }}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenuPos({
            x: Math.min(e.clientX, 180),
            y: Math.min(e.clientY, 500),
          });
        }}
      >
        {settings.mode === "desktop" && !settings.positionLocked && (
          <div
            className="desktop-drag-bar"
            onPointerDown={async (e) => {
              if (e.button !== 0 || !isTauri) return;
              const target = e.currentTarget;
              target.setPointerCapture(e.pointerId);
              setIsDraggingWindow(true);
              await setNativeWindowDragging(
                true,
                settings.theme,
                settings.blurOpacity,
                settings.blurRadius
              );
              const pos = await getNativeWindowOuterPosition();
              if (!pos) return;
              dragOriginRef.current = {
                mouseX: e.screenX,
                mouseY: e.screenY,
                winX: pos[0],
                winY: pos[1],
                dpr: window.devicePixelRatio || 1,
              };
            }}
            onPointerMove={(e) => {
              const origin = dragOriginRef.current;
              if (!origin) return;
              const dx = (e.screenX - origin.mouseX) * origin.dpr;
              const dy = (e.screenY - origin.mouseY) * origin.dpr;
              void moveNativeWindowTo(origin.winX + dx, origin.winY + dy);
            }}
            onPointerUp={(e) => {
              if (!dragOriginRef.current) return;
              dragOriginRef.current = null;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // Ignora se ja liberado
              }
              setIsDraggingWindow(false);
              void setNativeWindowDragging(
                false,
                settings.theme,
                settings.blurOpacity,
                settings.blurRadius
              );
            }}
          >
            ⠿ Modo Widget Fixo • Arraste para posicionar
          </div>
        )}
        {contextMenuPos && (
          <div
            className="widget-context-menu"
            style={{ top: contextMenuPos.y, left: contextMenuPos.x }}
            role="menu"
          >
            {settings.mode === "desktop" && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  updateSettings({ positionLocked: !settings.positionLocked });
                  setContextMenuPos(null);
                }}
              >
                {settings.positionLocked
                  ? "Desbloquear movimentação"
                  : "Bloquear movimentação"}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                updateSettings({
                  mode: settings.mode === "desktop" ? "popover" : "desktop",
                });
                setContextMenuPos(null);
              }}
            >
              {settings.mode === "desktop"
                ? "Mudar para Popover na Bandeja"
                : "Mudar para Widget Fixo"}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setView("settings");
                setContextMenuPos(null);
              }}
            >
              Configurações
            </button>
          </div>
        )}
        {view === "settings" ? (
          <SettingsView
            settings={settings}
            appVersion={appVersion}
            initialUpdateInfo={initialUpdateInfo}
            onUpdateSettings={updateSettings}
            onTestNotification={handleTestNotification}
            onBack={() => setView("agenda")}
          />
        ) : selectedEvent ? (
          <EventDetailView
            event={selectedEvent}
            onBack={() => setSelectedEvent(null)}
            onSaveEvent={handleSaveEvent}
            onJoinMeeting={handleJoinMeeting}
            onCopyLink={handleCopyLink}
          />
        ) : (
          <>
            <AgendaHeader
              dateLabel={dateLabel}
              isToday={dayOffset === 0}
              stateMode={stateMode}
              isSyncing={isSyncing}
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              onPrevDay={() => setDayOffset((d) => d - 1)}
              onNextDay={() => setDayOffset((d) => d + 1)}
              onResetToday={() => setDayOffset(0)}
              onSync={handleSync}
              onOpenSettings={() => setView("settings")}
            />

            <div className="widget-body">
              {stateMode === "offline" && (
                <div className="offline-banner" role="status">
                  {syncError
                    ? `Modo offline • ${syncError}`
                    : "Modo offline • Exibindo cache SQLite local (última sync há 14 min)."}
                </div>
              )}

              {stateMode === "loading" ? (
                <div className="loading-state" aria-label="Carregando agenda">
                  <div className="skeleton-box" style={{ height: 112 }} />
                  <div className="skeleton-box" style={{ height: 52 }} />
                  <div className="skeleton-box" style={{ height: 52 }} />
                </div>
              ) : (
                <>
                  {stateMode === "empty" ? (
                    <div className="empty-state">
                      <div className="empty-title">Sem reuniões hoje</div>
                      <div className="empty-desc">
                        Sua agenda de hoje está livre. Aproveite o tempo de foco!
                      </div>
                      <button
                        type="button"
                        className="btn-copy"
                        onClick={() => setStateMode("online")}
                      >
                        Restaurar eventos
                      </button>
                    </div>
                  ) : (
                    <>
                      {featuredEvent && (
                        <FeaturedMeetingCard
                          event={featuredEvent}
                          onJoinMeeting={handleJoinMeeting}
                          onCopyLink={handleCopyLink}
                        />
                      )}
                      <TimelineSection
                        title={dayOffset === 0 ? "Hoje" : dateLabel}
                        events={todayEvents}
                        showNowIndicator={dayOffset === 0}
                        onSelectEvent={handleSelectEvent}
                        onJoinMeeting={handleJoinMeeting}
                        onCopyLink={handleCopyLink}
                      />
                    </>
                  )}

                  <TimelineSection
                    title={dayOffset === 0 ? "Amanhã" : "Dia seguinte"}
                    events={tomorrowEvents}
                    onSelectEvent={handleSelectEvent}
                    onJoinMeeting={handleJoinMeeting}
                    onCopyLink={handleCopyLink}
                  />
                </>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
