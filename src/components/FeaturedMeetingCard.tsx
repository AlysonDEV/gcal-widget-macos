import { useEffect, useRef, useState } from "react";
import { CalendarEvent } from "../types/calendar";

interface FeaturedMeetingCardProps {
  event: CalendarEvent;
  onJoinMeeting: (url: string) => void;
  onCopyLink: (url: string) => void;
}

export function FeaturedMeetingCard({
  event,
  onJoinMeeting,
  onCopyLink,
}: FeaturedMeetingCardProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = () => {
    if (!event.meetingUrl) return;
    onCopyLink(event.meetingUrl);
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1800);
  };

  return (
    <section className="featured-card" aria-label="Próxima Reunião">
      <div className="featured-top">
        <span className="countdown-pill tabular-nums">
          Em {event.countdownMinutes ?? 12} min — Próxima Reunião
        </span>
        <span className="cal-badge">{event.categoryLabel}</span>
      </div>

      <div>
        <h2 className="featured-title">{event.title}</h2>
        <p className="featured-sub tabular-nums">
          {event.startTime} – {event.endTime}
          {event.location ? ` • ${event.location}` : ""}
        </p>
      </div>

      {event.meetingUrl && (
        <div className="featured-actions">
          <button
            type="button"
            className="btn-meet"
            onClick={() => onJoinMeeting(event.meetingUrl!)}
          >
            Entrar no Meet
          </button>
          <button
            type="button"
            className={`btn-copy${copied ? " copied" : ""}`}
            onClick={handleCopy}
          >
            {copied ? "Copiado!" : "Copiar"}
          </button>
        </div>
      )}
    </section>
  );
}
