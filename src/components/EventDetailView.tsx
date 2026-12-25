import { useEffect, useRef, useState } from "react";
import { CATEGORY_COLORS } from "../data/mockEvents";
import { CalendarEvent } from "../types/calendar";

interface EventDetailViewProps {
  event: CalendarEvent;
  onBack: () => void;
  onSaveEvent: (updated: CalendarEvent) => Promise<void>;
  onJoinMeeting: (url: string) => void;
  onCopyLink: (url: string) => void;
}

export function EventDetailView({
  event,
  onBack,
  onSaveEvent,
  onJoinMeeting,
  onCopyLink,
}: EventDetailViewProps) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [titleDraft, setTitleDraft] = useState(event.title);
  const [startDateDraft, setStartDateDraft] = useState(
    event.startDateIso || event.rawDateIso || ""
  );
  const [endDateDraft, setEndDateDraft] = useState(
    event.endDateIso || event.startDateIso || event.rawDateIso || ""
  );
  const [startDraft, setStartDraft] = useState(event.startTime);
  const [endDraft, setEndDraft] = useState(event.endTime);
  const [locationDraft, setLocationDraft] = useState(event.location || "");
  const [descDraft, setDescDraft] = useState(event.description || "");

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = () => {
    if (!event.meetingUrl) return;
    onCopyLink(event.meetingUrl);
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setCopied(false);
    }, 1800);
  };

  const handleSave = async () => {
    if (!titleDraft.trim()) {
      setSaveError("O título não pode ficar vazio.");
      return;
    }
    setSaveError("");
    setIsSaving(true);
    try {
      await onSaveEvent({
        ...event,
        title: titleDraft.trim(),
        startDateIso: startDateDraft || event.startDateIso,
        endDateIso: endDateDraft || event.endDateIso,
        startTime: event.isAllDay ? event.startTime : startDraft.trim() || event.startTime,
        endTime: event.isAllDay ? event.endTime : endDraft.trim() || event.endTime,
        location: locationDraft.trim() || undefined,
        description: descDraft.trim() || undefined,
      });
      setIsEditing(false);
    } catch (err) {
      const msg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Erro ao salvar alterações.";
      setSaveError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="settings-view visible" data-testid="event-detail-view">
      <div className="settings-header">
        <button type="button" className="back-btn" onClick={onBack}>
          ‹ Voltar
        </button>
        <span
          className="cal-badge"
          style={{
            color: CATEGORY_COLORS[event.category],
            background: `${CATEGORY_COLORS[event.category]}22`,
          }}
        >
          {event.categoryLabel}
        </span>
        <button
          type="button"
          className="back-btn"
          onClick={() => {
            setSaveError("");
            setIsEditing((prev) => !prev);
          }}
        >
          {isEditing ? "Cancelar" : "Editar"}
        </button>
      </div>

      <div className="settings-body">
        {isEditing ? (
          <div className="settings-group">
            <div className="settings-group-title">Editar Atividade</div>
            <div className="settings-card">
              <label htmlFor="edit-title" style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Título
              </label>
              <input
                id="edit-title"
                type="text"
                className="settings-input"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
              />

              {!event.isAllDay && (
                <>
                  <div className="settings-input-row">
                    <div style={{ flex: 1 }}>
                      <label htmlFor="edit-start-date" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                        Data Início
                      </label>
                      <input
                        id="edit-start-date"
                        type="date"
                        className="settings-input"
                        style={{ width: "100%" }}
                        value={startDateDraft}
                        onChange={(e) => setStartDateDraft(e.target.value)}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label htmlFor="edit-start" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                        Hora Início
                      </label>
                      <input
                        id="edit-start"
                        type="time"
                        className="settings-input"
                        style={{ width: "100%" }}
                        value={startDraft}
                        onChange={(e) => setStartDraft(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="settings-input-row">
                    <div style={{ flex: 1 }}>
                      <label htmlFor="edit-end-date" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                        Data Fim
                      </label>
                      <input
                        id="edit-end-date"
                        type="date"
                        className="settings-input"
                        style={{ width: "100%" }}
                        value={endDateDraft}
                        onChange={(e) => setEndDateDraft(e.target.value)}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label htmlFor="edit-end" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                        Hora Fim
                      </label>
                      <input
                        id="edit-end"
                        type="time"
                        className="settings-input"
                        style={{ width: "100%" }}
                        value={endDraft}
                        onChange={(e) => setEndDraft(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              <label htmlFor="edit-location" style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Local
              </label>
              <input
                id="edit-location"
                type="text"
                className="settings-input"
                value={locationDraft}
                onChange={(e) => setLocationDraft(e.target.value)}
              />

              <label htmlFor="edit-desc" style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Descrição / Anotações
              </label>
              <textarea
                id="edit-desc"
                className="detail-textarea"
                rows={4}
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
              />

              {saveError && (
                <span className="settings-feedback" style={{ color: "var(--cal-urgent)" }} role="alert">
                  {saveError}
                </span>
              )}

              <button
                type="button"
                className="settings-connect-btn"
                disabled={isSaving}
                onClick={() => void handleSave()}
              >
                {isSaving ? "Salvando..." : "Salvar alterações"}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="detail-hero">
              <h2 className="detail-title">{event.title}</h2>
              <div className="detail-datetime tabular-nums">
                <span>
                  {event.dateLabel || (event.day === "today" ? "Hoje" : "Amanhã")}
                </span>
                <span>
                  {event.endTime
                    ? `${event.startTime} – ${event.endTime}`
                    : event.startTime}
                </span>
              </div>
            </div>

            {event.location && (
              <div className="settings-group">
                <div className="settings-group-title">Local</div>
                <div className="settings-card">
                  <div className="detail-text">{event.location}</div>
                </div>
              </div>
            )}

            <div className="settings-group">
              <div className="settings-group-title">Descrição / Anotações</div>
              <div className="settings-card">
                <div className="detail-description">
                  {event.description || "Nenhuma descrição ou anotação registrada neste evento."}
                </div>
              </div>
            </div>

            {(event.meetingUrl || event.htmlLink) && (
              <div className="detail-actions">
                {event.meetingUrl && (
                  <div className="featured-actions">
                    <button
                      type="button"
                      className="btn-meet"
                      onClick={() => onJoinMeeting(event.meetingUrl!)}
                    >
                      Entrar na Reunião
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
                {event.htmlLink && (
                  <button
                    type="button"
                    className="btn-copy"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => onJoinMeeting(event.htmlLink!)}
                  >
                    Abrir no Google Calendar
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
