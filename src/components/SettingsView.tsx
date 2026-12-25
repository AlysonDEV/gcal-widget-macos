import { useEffect, useRef, useState } from "react";
import {
  disconnectGoogleAccount,
  saveGoogleClientIdNative,
  startGoogleOAuthFlow,
} from "../services/authService";
import { validateIcsUrl } from "../services/icsParser";
import {
  checkForUpdates,
  downloadUpdateToDownloads,
  installDownloadedUpdate,
  UpdateCheckResult,
} from "../services/updaterService";
import { WidgetSettings, WindowPosition } from "../types/calendar";

interface SettingsViewProps {
  settings: WidgetSettings;
  appVersion: string;
  initialUpdateInfo: UpdateCheckResult | null;
  onUpdateSettings: (patch: Partial<WidgetSettings>) => void;
  onTestNotification?: () => Promise<string>;
  onBack: () => void;
}

export function SettingsView({
  settings,
  appVersion,
  initialUpdateInfo,
  onUpdateSettings,
  onTestNotification,
  onBack,
}: SettingsViewProps) {
  const [clientIdDraft, setClientIdDraft] = useState(settings.googleClientId);
  const [clientSecretDraft, setClientSecretDraft] = useState("");
  const [icsDraft, setIcsDraft] = useState(settings.secretIcsUrl);
  const [idSavedMsg, setIdSavedMsg] = useState("");
  const [authErrorMsg, setAuthErrorMsg] = useState("");
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [icsSavedMsg, setIcsSavedMsg] = useState("");
  const [icsErrorMsg, setIcsErrorMsg] = useState("");
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(
    initialUpdateInfo
  );
  const [updateStatusMsg, setUpdateStatusMsg] = useState("");
  const [updateErrorMsg, setUpdateErrorMsg] = useState("");
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [isDownloadingUpdate, setIsDownloadingUpdate] = useState(false);
  const [testNotifMsg, setTestNotifMsg] = useState("");
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null);
  const idTimerRef = useRef<number | null>(null);
  const icsTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (idTimerRef.current !== null) window.clearTimeout(idTimerRef.current);
      if (icsTimerRef.current !== null) window.clearTimeout(icsTimerRef.current);
    };
  }, []);

  const handleSaveClientId = async () => {
    const trimmed = clientIdDraft.trim();
    const trimmedSecret = clientSecretDraft.trim();
    setAuthErrorMsg("");
    onUpdateSettings({ googleClientId: trimmed });
    try {
      await saveGoogleClientIdNative(trimmed, trimmedSecret || undefined);
      setIdSavedMsg(trimmed ? "Salvo com segurança" : "Client ID removido");
    } catch (err) {
      const msg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Erro ao salvar ID.";
      setAuthErrorMsg(msg);
      return;
    }
    if (idTimerRef.current !== null) window.clearTimeout(idTimerRef.current);
    idTimerRef.current = window.setTimeout(() => {
      idTimerRef.current = null;
      setIdSavedMsg("");
    }, 2000);
  };

  const handleSaveIcs = () => {
    const trimmed = icsDraft.trim();
    if (trimmed) {
      const check = validateIcsUrl(trimmed);
      if (!check.valid) {
        setIcsSavedMsg("");
        setIcsErrorMsg(check.error || "URL .ics inválida.");
        return;
      }
    }
    setIcsErrorMsg("");
    onUpdateSettings({ secretIcsUrl: trimmed });
    setIcsSavedMsg(trimmed ? "Link .ics salvo" : "Link .ics removido");
    if (icsTimerRef.current !== null) window.clearTimeout(icsTimerRef.current);
    icsTimerRef.current = window.setTimeout(() => {
      icsTimerRef.current = null;
      setIcsSavedMsg("");
    }, 2000);
  };

  const handleToggleConnect = async () => {
    setAuthErrorMsg("");
    if (settings.isConnected) {
      try {
        await disconnectGoogleAccount();
      } catch {
        // Ignora erro ao limpar
      }
      onUpdateSettings({ isConnected: false, connectedEmail: undefined });
      return;
    }

    const activeId = (clientIdDraft || settings.googleClientId).trim();
    if (!activeId) return;

    setIsAuthorizing(true);
    try {
      const status = await startGoogleOAuthFlow(
        activeId,
        true,
        clientSecretDraft.trim() || undefined
      );
      onUpdateSettings({
        googleClientId: status.clientId || activeId,
        isConnected: status.connected,
        connectedEmail: status.email || "Conta Google conectada",
      });
    } catch (err) {
      const msg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Falha na autenticação Google.";
      setAuthErrorMsg(msg);
    } finally {
      setIsAuthorizing(false);
    }
  };

  const handleCheckUpdate = async () => {
    setUpdateErrorMsg("");
    setUpdateStatusMsg("");
    setIsCheckingUpdate(true);
    try {
      const res = await checkForUpdates();
      setUpdateInfo(res);
      if (!res.updateAvailable) {
        setUpdateStatusMsg(`Você já está na versão mais recente (v${res.currentVersion}).`);
      }
    } catch (err) {
      setUpdateErrorMsg(
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Erro ao verificar atualizações."
      );
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!updateInfo?.downloadUrl || !updateInfo?.fileName) return;
    setUpdateErrorMsg("");
    setIsDownloadingUpdate(true);
    try {
      const path = await downloadUpdateToDownloads(
        updateInfo.downloadUrl,
        updateInfo.fileName
      );
      setDownloadedPath(path);
      setUpdateStatusMsg(`Download concluído em Downloads! Pronto para instalar v${updateInfo.latestVersion}.`);
    } catch (err) {
      setUpdateErrorMsg(
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Erro ao baixar atualização."
      );
    } finally {
      setIsDownloadingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!downloadedPath) return;
    try {
      await installDownloadedUpdate(downloadedPath);
    } catch (err) {
      setUpdateErrorMsg(
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Erro ao iniciar instalador."
      );
    }
  };

  return (
    <div className="settings-view visible" data-testid="settings-view">
      <div className="settings-header">
        <button type="button" className="back-btn" onClick={onBack}>
          ‹ Voltar
        </button>
        <h2 className="settings-title">Configurações</h2>
        <span style={{ width: 56 }} />
      </div>

      <div className="settings-body">
        {/* Conta Google (OAuth 2.0 BYO Client ID) */}
        <div className="settings-group">
          <div className="settings-group-title">Conta Google (OAuth 2.0)</div>
          <div className="settings-card">
            <div className="header-meta">
              <span
                className={`status-dot${settings.isConnected ? "" : " offline"}`}
              />
              <span>
                {settings.isConnected
                  ? `Conectada • ${settings.connectedEmail}`
                  : "Desconectada"}
              </span>
            </div>

            <label
              htmlFor="google-client-id-input"
              style={{ fontSize: 11.5, color: "var(--text-secondary)" }}
            >
              Google Client ID (Desktop App)
            </label>
            <div className="settings-input-row">
              <input
                id="google-client-id-input"
                type="text"
                className="settings-input"
                placeholder="xxxx.apps.googleusercontent.com"
                value={clientIdDraft}
                onChange={(e) => setClientIdDraft(e.target.value)}
              />
              <button
                type="button"
                className="settings-save-btn"
                onClick={() => void handleSaveClientId()}
              >
                Salvar ID
              </button>
            </div>
            <label
              htmlFor="google-client-secret-input"
              style={{ fontSize: 11.5, color: "var(--text-secondary)" }}
            >
              Google Client Secret (Desktop App)
            </label>
            <input
              id="google-client-secret-input"
              type="password"
              className="settings-input"
              placeholder="GOCSPX-..."
              value={clientSecretDraft}
              onChange={(e) => setClientSecretDraft(e.target.value)}
            />
            {idSavedMsg && (
              <span className="settings-feedback">{idSavedMsg}</span>
            )}

            <button
              type="button"
              className="settings-connect-btn"
              disabled={
                isAuthorizing ||
                (!settings.googleClientId.trim() && !settings.isConnected)
              }
              onClick={() => void handleToggleConnect()}
            >
              {isAuthorizing
                ? "Aguardando navegador..."
                : settings.isConnected
                  ? "Desconectar"
                  : "Conectar com Google"}
            </button>
            {authErrorMsg && (
              <span
                className="settings-feedback"
                style={{ color: "var(--cal-urgent)" }}
                role="alert"
              >
                {authErrorMsg}
              </span>
            )}
          </div>
        </div>

        {/* Alternativa Rápida Secret ICS */}
        <div className="settings-group">
          <div className="settings-group-title">Alternativa Rápida (Secret ICS)</div>
          <div className="settings-card">
            <label
              htmlFor="secret-ics-input"
              style={{ fontSize: 11.5, color: "var(--text-secondary)" }}
            >
              URL secreta iCal (.ics) opcional
            </label>
            <div className="settings-input-row">
              <input
                id="secret-ics-input"
                type="url"
                className="settings-input"
                placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                value={icsDraft}
                onChange={(e) => setIcsDraft(e.target.value)}
              />
              <button
                type="button"
                className="settings-save-btn"
                onClick={handleSaveIcs}
              >
                Salvar
              </button>
            </div>
            {icsSavedMsg && (
              <span className="settings-feedback">{icsSavedMsg}</span>
            )}
            {icsErrorMsg && (
              <span
                className="settings-feedback"
                style={{ color: "var(--cal-urgent)" }}
                role="alert"
              >
                {icsErrorMsg}
              </span>
            )}
          </div>
        </div>

        {/* Preferências do Widget */}
        <div className="settings-group">
          <div className="settings-group-title">Preferências do Widget</div>
          <div className="settings-card">
            <div className="settings-row">
              <span>Iniciar com o Windows</span>
              <label className="mac-switch">
                <input
                  type="checkbox"
                  aria-label="Iniciar com o Windows"
                  checked={settings.startWithWindows}
                  onChange={(e) =>
                    onUpdateSettings({ startWithWindows: e.target.checked })
                  }
                />
                <span className="mac-switch-track" />
              </label>
            </div>

            <div className="settings-row">
              <span>Intervalo de sync</span>
              <div className="segmented-mini">
                {([5, 10, 15] as const).map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className={
                      settings.syncIntervalMinutes === mins ? "active" : ""
                    }
                    onClick={() =>
                      onUpdateSettings({ syncIntervalMinutes: mins })
                    }
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <span>Modo</span>
              <div className="segmented-mini">
                <button
                  type="button"
                  className={settings.mode === "popover" ? "active" : ""}
                  onClick={() => onUpdateSettings({ mode: "popover" })}
                >
                  Popover
                </button>
                <button
                  type="button"
                  className={settings.mode === "desktop" ? "active" : ""}
                  onClick={() => onUpdateSettings({ mode: "desktop" })}
                >
                  Fixo
                </button>
              </div>
            </div>

            {settings.mode === "desktop" && (
              <div className="settings-row">
                <span>Bloquear posição</span>
                <label className="mac-switch">
                  <input
                    type="checkbox"
                    aria-label="Bloquear posição do widget"
                    checked={settings.positionLocked}
                    onChange={(e) =>
                      onUpdateSettings({ positionLocked: e.target.checked })
                    }
                  />
                  <span className="mac-switch-track" />
                </label>
              </div>
            )}

            <div className="settings-row">
              <span>Posição</span>
              <div className="segmented-mini" aria-label="Posição na tela">
                {(
                  [
                    { id: "bottom-right", label: "Inf. Dir" },
                    { id: "top-right", label: "Sup. Dir" },
                    { id: "bottom-left", label: "Inf. Esq" },
                    { id: "top-left", label: "Sup. Esq" },
                  ] as { id: WindowPosition; label: string }[]
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    className={
                      settings.windowPosition === pos.id ? "active" : ""
                    }
                    onClick={() => onUpdateSettings({ windowPosition: pos.id })}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <span>Tema</span>
              <div className="segmented-mini">
                <button
                  type="button"
                  className={settings.theme === "dark" ? "active" : ""}
                  onClick={() => onUpdateSettings({ theme: "dark" })}
                >
                  Escuro
                </button>
                <button
                  type="button"
                  className={settings.theme === "light" ? "active" : ""}
                  onClick={() => onUpdateSettings({ theme: "light" })}
                >
                  Claro
                </button>
              </div>
            </div>

            <div className="settings-row">
              <span>Opacidade do Fundo</span>
              <div className="settings-slider-wrap">
                <input
                  type="range"
                  aria-label="Opacidade do Fundo"
                  className="settings-slider"
                  min={0}
                  max={95}
                  step={5}
                  value={settings.blurOpacity}
                  onChange={(e) =>
                    onUpdateSettings({ blurOpacity: Number(e.target.value) })
                  }
                />
                <span className="settings-slider-val tabular-nums">
                  {settings.blurOpacity}%
                </span>
              </div>
            </div>

            <div className="settings-row">
              <span>Desfoque / Blur</span>
              <div className="settings-slider-wrap">
                <input
                  type="range"
                  aria-label="Desfoque / Blur"
                  className="settings-slider"
                  min={0}
                  max={32}
                  step={2}
                  value={settings.blurRadius}
                  onChange={(e) =>
                    onUpdateSettings({ blurRadius: Number(e.target.value) })
                  }
                />
                <span className="settings-slider-val tabular-nums">
                  {settings.blurRadius}px
                </span>
              </div>
            </div>

            <div className="settings-row">
              <span>Presets rápidos</span>
              <div className="segmented-mini">
                <button
                  type="button"
                  className={
                    settings.blurOpacity === 0 && settings.blurRadius === 0
                      ? "active"
                      : ""
                  }
                  onClick={() =>
                    onUpdateSettings({ blurOpacity: 0, blurRadius: 0 })
                  }
                >
                  100% Transparente
                </button>
                <button
                  type="button"
                  className={
                    settings.blurOpacity === 76 && settings.blurRadius === 28
                      ? "active"
                      : ""
                  }
                  onClick={() =>
                    onUpdateSettings({ blurOpacity: 76, blurRadius: 28 })
                  }
                >
                  Vidro Padrão
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Atualizações via GitHub Releases */}
        <div className="settings-group">
          <div className="settings-group-title">Notificações</div>
          <div className="settings-card">
            <button
              type="button"
              className="settings-save-btn"
              style={{ width: "100%" }}
              onClick={async () => {
                if (!onTestNotification) return;
                try {
                  const msg = await onTestNotification();
                  setTestNotifMsg(msg);
                } catch (err) {
                  setTestNotifMsg(
                    err instanceof Error ? err.message : String(err)
                  );
                }
              }}
            >
              Testar notificação sonora e bandeja
            </button>
            {testNotifMsg && (
              <span className="settings-feedback" role="status">
                {testNotifMsg}
              </span>
            )}
          </div>
        </div>

        {/* Atualizações via GitHub Releases */}
        <div className="settings-group">
          <div className="settings-group-title">Atualizações (GitHub)</div>
          <div className="settings-card">
            <div className="settings-row" style={{ borderBottom: "none", padding: 0 }}>
              <span>Versão atual</span>
              <span className="tabular-nums" style={{ color: "var(--text-secondary)", fontWeight: 600 }}>
                v{updateInfo?.currentVersion || appVersion}
              </span>
            </div>

            {!downloadedPath ? (
              updateInfo?.updateAvailable && updateInfo.downloadUrl ? (
                <button
                  type="button"
                  className="settings-connect-btn"
                  disabled={isDownloadingUpdate}
                  onClick={() => void handleDownloadUpdate()}
                >
                  {isDownloadingUpdate
                    ? "Baixando para Downloads..."
                    : `Baixar atualização (v${updateInfo.latestVersion})`}
                </button>
              ) : (
                <button
                  type="button"
                  className="settings-save-btn"
                  style={{ width: "100%" }}
                  disabled={isCheckingUpdate}
                  onClick={() => void handleCheckUpdate()}
                >
                  {isCheckingUpdate
                    ? "Verificando no GitHub..."
                    : "Verificar atualizações"}
                </button>
              )
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span className="settings-feedback" role="status">
                  {updateStatusMsg}
                </span>
                <button
                  type="button"
                  className="settings-connect-btn"
                  onClick={() => void handleInstallUpdate()}
                >
                  Instalar agora (fechar app e atualizar)
                </button>
              </div>
            )}

            {!downloadedPath && updateStatusMsg && (
              <span className="settings-feedback" role="status">
                {updateStatusMsg}
              </span>
            )}
            {updateErrorMsg && (
              <span
                className="settings-feedback"
                style={{ color: "var(--cal-urgent)" }}
                role="alert"
              >
                {updateErrorMsg}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
