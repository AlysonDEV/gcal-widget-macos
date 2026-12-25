import { CalendarCategory, WidgetStateMode } from "../types/calendar";

export type CalendarFilter = "all" | CalendarCategory;

interface AgendaHeaderProps {
  dateLabel: string;
  isToday: boolean;
  stateMode: WidgetStateMode;
  isSyncing: boolean;
  activeFilter: CalendarFilter;
  onFilterChange: (filter: CalendarFilter) => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onResetToday: () => void;
  onSync: () => void;
  onOpenSettings: () => void;
}

const FILTERS: { id: CalendarFilter; label: string; color?: string }[] = [
  { id: "all", label: "Todos" },
  { id: "work", label: "Trabalho", color: "#0A84FF" },
  { id: "personal", label: "Pessoal", color: "#30D158" },
  { id: "focus", label: "Foco", color: "#BF5AF2" },
];

export function AgendaHeader({
  dateLabel,
  isToday,
  stateMode,
  isSyncing,
  activeFilter,
  onFilterChange,
  onPrevDay,
  onNextDay,
  onResetToday,
  onSync,
  onOpenSettings,
}: AgendaHeaderProps) {
  const isOffline = stateMode === "offline";

  return (
    <header className="widget-header">
      <div className="header-top">
        <div className="header-date-group">
          <div className="header-date-nav">
            <button
              type="button"
              className="day-nav-btn"
              aria-label="Dia anterior"
              title="Dia anterior"
              onClick={onPrevDay}
            >
              ‹
            </button>
            <h1 className="header-date">{dateLabel}</h1>
            <button
              type="button"
              className="day-nav-btn"
              aria-label="Próximo dia"
              title="Próximo dia"
              onClick={onNextDay}
            >
              ›
            </button>
            {!isToday && (
              <button
                type="button"
                className="day-today-btn"
                onClick={onResetToday}
              >
                Hoje
              </button>
            )}
          </div>
          <div className="header-meta">
            <span
              className={`status-dot${isOffline ? " offline" : ""}`}
              aria-label={isOffline ? "Offline" : "Online"}
            />
            <span>
              {stateMode === "loading"
                ? "Carregando agenda..."
                : isOffline
                  ? "Offline • Cache SQLite"
                  : "Sincronizado • Agora mesmo"}
            </span>
          </div>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className={`icon-btn${isSyncing ? " syncing" : ""}`}
            aria-label="Sincronizar agenda"
            title="Sincronizar agora"
            onClick={onSync}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Configurações"
            title="Configurações"
            onClick={onOpenSettings}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
        </div>
      </div>

      <nav className="calendar-filters" aria-label="Filtros de calendário">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`filter-pill${activeFilter === f.id ? " active" : ""}`}
            aria-pressed={activeFilter === f.id}
            onClick={() => onFilterChange(f.id)}
          >
            {f.color && (
              <span className="cal-dot" style={{ background: f.color }} />
            )}
            <span>{f.label}</span>
          </button>
        ))}
      </nav>
    </header>
  );
}
