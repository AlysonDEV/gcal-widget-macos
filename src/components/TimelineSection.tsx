import { CATEGORY_COLORS } from "../data/mockEvents";
import { CalendarEvent } from "../types/calendar";

interface TimelineSectionProps {
  title: string;
  events: CalendarEvent[];
  showNowIndicator?: boolean;
  onSelectEvent?: (event: CalendarEvent) => void;
  onJoinMeeting: (url: string) => void;
  onCopyLink: (url: string) => void;
}

export function TimelineSection({
  title,
  events,
  showNowIndicator = false,
  onSelectEvent,
  onJoinMeeting,
  onCopyLink,
}: TimelineSectionProps) {
  if (events.length === 0) return null;

  const pastEvents = events.filter((e) => e.isPast);
  const upcomingEvents = events.filter((e) => !e.isPast);

  const renderRow = (ev: CalendarEvent) => (
    <div
      key={ev.id}
      className={`event-row is-clickable${ev.isPast ? " is-past" : ""}`}
      data-testid={`event-row-${ev.id}`}
      role="button"
      tabIndex={0}
      onClick={() => onSelectEvent?.(ev)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectEvent?.(ev);
        }
      }}
    >
      <div className="event-time-col tabular-nums">
        <span className="event-start">{ev.startTime}</span>
        <span className="event-end">{ev.endTime}</span>
      </div>
      <div
        className="event-bar"
        style={{ background: CATEGORY_COLORS[ev.category] }}
      />
      <div className="event-info">
        <div className="event-title">{ev.title}</div>
        {ev.location && <div className="event-meta">{ev.location}</div>}
      </div>
      {ev.meetingUrl && (
        <div className="event-hover-actions">
          <button
            type="button"
            className="mini-action-btn primary"
            onClick={(e) => {
              e.stopPropagation();
              onJoinMeeting(ev.meetingUrl!);
            }}
          >
            Entrar
          </button>
          <button
            type="button"
            className="mini-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              onCopyLink(ev.meetingUrl!);
            }}
          >
            Copiar
          </button>
        </div>
      )}
    </div>
  );

  return (
    <section className="timeline-section" aria-label={title}>
      <div className="section-header">
        <h3 className="section-title">{title}</h3>
        <span className="section-count tabular-nums">{events.length}</span>
      </div>
      <div className="event-list">
        {pastEvents.map(renderRow)}
        {showNowIndicator && (
          <div className="now-indicator" aria-label="Agora">
            <span className="now-dot" />
            <span className="now-label">Agora</span>
            <span className="now-line" />
          </div>
        )}
        {upcomingEvents.map(renderRow)}
      </div>
    </section>
  );
}
