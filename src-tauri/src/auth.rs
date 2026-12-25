use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use keyring::Entry;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;

const KEYRING_SERVICE: &str = "com.aincrad.gcalwidget";
const KEYRING_CLIENT_ID_USER: &str = "google_client_id";
const KEYRING_CLIENT_SECRET_USER: &str = "google_client_secret";
const KEYRING_TOKENS_USER: &str = "google_oauth_tokens";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at_unix: u64,
    pub email: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub connected: bool,
    pub has_client_id: bool,
    pub has_client_secret: bool,
    pub client_id: String,
    pub email: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<u64>,
}

/// Gera par PKCE RFC 7636: (code_verifier, code_challenge S256).
pub fn generate_pkce_pair() -> Result<(String, String), String> {
    let mut random_bytes = [0u8; 48];
    getrandom::getrandom(&mut random_bytes).map_err(|e| format!("Falha RNG PKCE: {e}"))?;
    let verifier = URL_SAFE_NO_PAD.encode(random_bytes);

    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    let digest = hasher.finalize();
    let challenge = URL_SAFE_NO_PAD.encode(digest);
    Ok((verifier, challenge))
}

pub fn generate_state_token() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    getrandom::getrandom(&mut bytes).map_err(|e| format!("Falha RNG state: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// Monta URL oficial OAuth 2.0 do Google com PKCE (S256) e client_id dinamico.
pub fn build_google_auth_url(
    client_id: &str,
    redirect_uri: &str,
    code_challenge: &str,
    state: &str,
    write_access: bool,
) -> Result<String, String> {
    let trimmed = client_id.trim();
    if trimmed.is_empty() {
        return Err("Google Client ID nao configurado.".to_string());
    }
    let scope = if write_access {
        "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly"
    } else {
        "https://www.googleapis.com/auth/calendar.readonly"
    };

    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("client_id", trimmed)
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", scope)
        .append_pair("code_challenge", code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent");

    Ok(url.to_string())
}

/// Valida o parametro state (anti-CSRF) e extrai o codigo de autorizacao OAuth.
pub fn parse_oauth_callback_query(query: &str, expected_state: &str) -> Result<String, String> {
    let params: HashMap<String, String> = url::form_urlencoded::parse(query.as_bytes())
        .into_owned()
        .collect();

    if let Some(err) = params.get("error") {
        return Err(format!("Autorizacao negada pelo Google: {err}"));
    }

    let state = params
        .get("state")
        .ok_or_else(|| "Parametro state ausente no callback OAuth.".to_string())?;
    if state != expected_state {
        return Err("Falha de seguranca CSRF: state divergente.".to_string());
    }

    params
        .get("code")
        .cloned()
        .ok_or_else(|| "Codigo de autorizacao ausente no callback.".to_string())
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn save_client_id(client_id: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_CLIENT_ID_USER).map_err(|e| e.to_string())?;
    let trimmed = client_id.trim();
    if trimmed.is_empty() {
        let _ = entry.delete_credential();
        return Ok(());
    }
    entry.set_password(trimmed).map_err(|e| e.to_string())
}

pub fn load_client_id() -> String {
    Entry::new(KEYRING_SERVICE, KEYRING_CLIENT_ID_USER)
        .ok()
        .and_then(|e| e.get_password().ok())
        .unwrap_or_default()
}

pub fn save_client_secret(client_secret: &str) -> Result<(), String> {
    let entry =
        Entry::new(KEYRING_SERVICE, KEYRING_CLIENT_SECRET_USER).map_err(|e| e.to_string())?;
    let trimmed = client_secret.trim();
    if trimmed.is_empty() {
        let _ = entry.delete_credential();
        return Ok(());
    }
    entry.set_password(trimmed).map_err(|e| e.to_string())
}

pub fn load_client_secret() -> String {
    Entry::new(KEYRING_SERVICE, KEYRING_CLIENT_SECRET_USER)
        .ok()
        .and_then(|e| e.get_password().ok())
        .unwrap_or_default()
}

pub fn save_tokens(tokens: &StoredTokens) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_TOKENS_USER).map_err(|e| e.to_string())?;
    let json = serde_json::to_string(tokens).map_err(|e| e.to_string())?;
    entry.set_password(&json).map_err(|e| e.to_string())
}

pub fn load_tokens() -> Option<StoredTokens> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_TOKENS_USER).ok()?;
    let json = entry.get_password().ok()?;
    serde_json::from_str(&json).ok()
}

pub fn clear_tokens() -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_TOKENS_USER).map_err(|e| e.to_string())?;
    let _ = entry.delete_credential();
    Ok(())
}

pub fn get_auth_status_sync() -> AuthStatus {
    let client_id = load_client_id();
    let client_secret = load_client_secret();
    let tokens = load_tokens();
    AuthStatus {
        connected: tokens.is_some(),
        has_client_id: !client_id.trim().is_empty(),
        has_client_secret: !client_secret.trim().is_empty(),
        client_id,
        email: tokens.and_then(|t| t.email),
    }
}

pub fn open_in_system_browser(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("URL externa invalida: apenas http/https permitido.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|e| format!("Falha ao abrir navegador: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Abertura de navegador suportada apenas no Windows.".to_string())
    }
}

pub fn build_token_exchange_params(
    client_id: &str,
    client_secret: &str,
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Vec<(String, String)> {
    let mut form = vec![
        ("client_id".to_string(), client_id.trim().to_string()),
        ("code".to_string(), code.to_string()),
        ("code_verifier".to_string(), verifier.to_string()),
        ("grant_type".to_string(), "authorization_code".to_string()),
        ("redirect_uri".to_string(), redirect_uri.to_string()),
    ];
    if !client_secret.trim().is_empty() {
        form.push(("client_secret".to_string(), client_secret.trim().to_string()));
    }
    form
}

pub async fn run_google_oauth_pkce(
    client_id: &str,
    client_secret: &str,
    write_access: bool,
) -> Result<AuthStatus, String> {
    let trimmed_id = client_id.trim();
    if trimmed_id.is_empty() {
        return Err("Informe e salve o Google Client ID nas Configuracoes antes de conectar.".to_string());
    }
    save_client_id(trimmed_id)?;
    let effective_secret = if client_secret.trim().is_empty() {
        load_client_secret()
    } else {
        save_client_secret(client_secret)?;
        client_secret.trim().to_string()
    };

    let (verifier, challenge) = generate_pkce_pair()?;
    let state = generate_state_token()?;

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Erro ao abrir loopback 127.0.0.1: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");

    let auth_url = build_google_auth_url(trimmed_id, &redirect_uri, &challenge, &state, write_access)?;
    open_in_system_browser(&auth_url)?;

    let accept_res = tokio::time::timeout(Duration::from_secs(120), listener.accept())
        .await
        .map_err(|_| "Tempo limite (120s) aguardando login no navegador.".to_string())?
        .map_err(|e| format!("Erro no callback loopback: {e}"))?;

    let (mut socket, _) = accept_res;
    let mut buf = [0u8; 4096];
    let n = socket.read(&mut buf).await.map_err(|e| e.to_string())?;
    let req_str = String::from_utf8_lossy(&buf[..n]);

    let first_line = req_str.lines().next().unwrap_or("");
    let path = first_line.split_whitespace().nth(1).unwrap_or("");
    let query = path.split_once('?').map(|(_, q)| q).unwrap_or("");

    let code_res = parse_oauth_callback_query(query, &state);
    let html_body = if code_res.is_ok() {
        "<html><body style='font-family:Segoe UI,sans-serif;text-align:center;padding:48px'><h2>Login concluido!</h2><p>Voce ja pode fechar esta aba e voltar para o GCal Widget.</p></body></html>"
    } else {
        "<html><body style='font-family:Segoe UI,sans-serif;text-align:center;padding:48px'><h2>Falha na autorizacao</h2><p>Verifique o widget para detalhes.</p></body></html>"
    };
    let http_resp = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        html_body.len(),
        html_body
    );
    let _ = socket.write_all(http_resp.as_bytes()).await;
    drop(socket);
    drop(listener);

    let code = code_res?;

    let client = reqwest::Client::new();
    let form_params = build_token_exchange_params(
        trimmed_id,
        &effective_secret,
        &code,
        &verifier,
        &redirect_uri,
    );
    let token_resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form_params)
        .send()
        .await
        .map_err(|e| format!("Erro ao trocar token no Google: {e}"))?;

    if !token_resp.status().is_success() {
        let status = token_resp.status();
        let body = token_resp.text().await.unwrap_or_default();
        return Err(format!("Erro OAuth ({status}): {body}"));
    }

    let parsed: GoogleTokenResponse = token_resp
        .json()
        .await
        .map_err(|e| format!("Resposta de token invalida: {e}"))?;

    let expires_at = now_unix() + parsed.expires_in.unwrap_or(3600);
    let stored = StoredTokens {
        access_token: parsed.access_token,
        refresh_token: parsed.refresh_token,
        expires_at_unix: expires_at,
        email: Some("Conta Google conectada".to_string()),
    };
    save_tokens(&stored)?;

    Ok(get_auth_status_sync())
}

async fn get_valid_access_token() -> Result<String, String> {
    let mut tokens = load_tokens().ok_or_else(|| "Conta Google nao conectada.".to_string())?;
    if now_unix() + 60 < tokens.expires_at_unix {
        return Ok(tokens.access_token);
    }

    let refresh = tokens
        .refresh_token
        .clone()
        .ok_or_else(|| "Sessao expirada sem refresh_token. Reconecte sua conta.".to_string())?;
    let client_id = load_client_id();
    let client_secret = load_client_secret();
    if client_id.trim().is_empty() {
        return Err("Google Client ID ausente.".to_string());
    }

    let mut form = vec![
        ("client_id".to_string(), client_id.trim().to_string()),
        ("refresh_token".to_string(), refresh),
        ("grant_type".to_string(), "refresh_token".to_string()),
    ];
    if !client_secret.trim().is_empty() {
        form.push(("client_secret".to_string(), client_secret.trim().to_string()));
    }

    let client = reqwest::Client::new();
    let resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Erro ao renovar sessao Google: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Falha ao renovar sessao Google: HTTP {}", resp.status()));
    }

    let parsed: GoogleTokenResponse = resp.json().await.map_err(|e| e.to_string())?;
    tokens.access_token = parsed.access_token.clone();
    tokens.expires_at_unix = now_unix() + parsed.expires_in.unwrap_or(3600);
    save_tokens(&tokens)?;
    Ok(tokens.access_token)
}

#[derive(Debug, Deserialize)]
struct GoogleCalendarListResp {
    items: Option<Vec<GoogleCalendarEntry>>,
}

#[derive(Debug, Deserialize)]
struct GoogleCalendarEntry {
    id: String,
    summary: Option<String>,
    selected: Option<bool>,
    primary: Option<bool>,
    #[serde(rename = "backgroundColor")]
    background_color: Option<String>,
}

pub async fn fetch_primary_calendar_json(time_min: &str, time_max: &str) -> Result<serde_json::Value, String> {
    let access_token = get_valid_access_token().await?;
    let client = reqwest::Client::new();

    // 1. Lista todos os calendarios da conta (inclui Principal, Feriados, Aniversarios, etc.)
    let list_resp = client
        .get("https://www.googleapis.com/calendar/v3/users/me/calendarList")
        .bearer_auth(&access_token)
        .send()
        .await
        .map_err(|e| format!("Erro ao listar calendarios Google: {e}"))?;

    let calendars: Vec<GoogleCalendarEntry> = if list_resp.status().is_success() {
        let parsed: GoogleCalendarListResp = list_resp
            .json()
            .await
            .map_err(|e| format!("JSON invalido em calendarList: {e}"))?;
        parsed
            .items
            .unwrap_or_default()
            .into_iter()
            .filter(|c| c.primary.unwrap_or(false) || c.selected.unwrap_or(true))
            .collect()
    } else {
        vec![GoogleCalendarEntry {
            id: "primary".to_string(),
            summary: Some("Principal".to_string()),
            selected: Some(true),
            primary: Some(true),
            background_color: None,
        }]
    };

    let mut all_items: Vec<serde_json::Value> = Vec::new();

    for cal in calendars {
        let encoded_id: String = url::form_urlencoded::byte_serialize(cal.id.as_bytes()).collect();
        let endpoint = format!(
            "https://www.googleapis.com/calendar/v3/calendars/{encoded_id}/events"
        );
        let mut url = Url::parse(&endpoint).map_err(|e| e.to_string())?;
        url.query_pairs_mut()
            .append_pair("singleEvents", "true")
            .append_pair("orderBy", "startTime")
            .append_pair("timeMin", time_min)
            .append_pair("timeMax", time_max);

        let resp = match client.get(url).bearer_auth(&access_token).send().await {
            Ok(r) if r.status().is_success() => r,
            _ => continue,
        };

        if let Ok(mut json) = resp.json::<serde_json::Value>().await {
            if let Some(items) = json.get_mut("items").and_then(|v| v.as_array_mut()) {
                for item in items.iter_mut() {
                    if let Some(obj) = item.as_object_mut() {
                        obj.insert(
                            "calendarId".to_string(),
                            serde_json::Value::String(cal.id.clone()),
                        );
                        obj.insert(
                            "calendarSummary".to_string(),
                            serde_json::Value::String(
                                cal.summary.clone().unwrap_or_else(|| "Agenda".to_string()),
                            ),
                        );
                        obj.insert(
                            "isPrimaryCalendar".to_string(),
                            serde_json::Value::Bool(cal.primary.unwrap_or(false)),
                        );
                        if let Some(bg) = &cal.background_color {
                            obj.insert(
                                "calendarColor".to_string(),
                                serde_json::Value::String(bg.clone()),
                            );
                        }
                    }
                }
                all_items.extend(items.drain(..));
            }
        }
    }

    Ok(serde_json::json!({ "items": all_items }))
}

pub async fn patch_google_calendar_event(
    calendar_id: &str,
    event_id: &str,
    summary: &str,
    description: &str,
    location: &str,
    start_iso: Option<&str>,
    end_iso: Option<&str>,
) -> Result<(), String> {
    let access_token = get_valid_access_token().await?;
    let cal_enc: String = url::form_urlencoded::byte_serialize(calendar_id.as_bytes()).collect();
    let evt_enc: String = url::form_urlencoded::byte_serialize(event_id.as_bytes()).collect();
    let endpoint = format!(
        "https://www.googleapis.com/calendar/v3/calendars/{cal_enc}/events/{evt_enc}"
    );

    let mut body = serde_json::json!({
        "summary": summary,
        "description": description,
        "location": location
    });
    if let (Some(s), Some(e)) = (start_iso, end_iso) {
        if let Some(obj) = body.as_object_mut() {
            obj.insert("start".to_string(), serde_json::json!({ "dateTime": s }));
            obj.insert("end".to_string(), serde_json::json!({ "dateTime": e }));
        }
    }

    let client = reqwest::Client::new();
    let resp = client
        .patch(&endpoint)
        .bearer_auth(access_token)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Erro ao atualizar evento no Google: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        if status.as_u16() == 403 {
            return Err("Sem permissao de escrita. Desconecte e conecte novamente nas Configuracoes para liberar edicao.".to_string());
        }
        return Err(format!("Erro ao salvar no Google ({status}): {err_text}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tc_01_pkce_pair_is_valid_sha256_base64url() {
        let (verifier, challenge) = generate_pkce_pair().expect("PKCE deve gerar");
        assert!(verifier.len() >= 43);
        assert!(!challenge.contains('='));
        assert!(!challenge.contains('+'));
        assert!(!challenge.contains('/'));
        assert_ne!(verifier, challenge);
    }

    #[test]
    fn tc_01_build_auth_url_requires_client_id_and_uses_pkce() {
        assert!(build_google_auth_url("", "http://127.0.0.1:8080/callback", "ch", "st", false).is_err());

        let url = build_google_auth_url(
            "123-abc.apps.googleusercontent.com",
            "http://127.0.0.1:54321/callback",
            "chal_xyz",
            "state_123",
            false,
        )
        .expect("URL valida");

        assert!(url.contains("client_id=123-abc.apps.googleusercontent.com"));
        assert!(url.contains("code_challenge=chal_xyz"));
        assert!(url.contains("code_challenge_method=S256"));
        assert!(url.contains("state=state_123"));
        assert!(url.contains("calendar.readonly"));

        let rw_url = build_google_auth_url(
            "123-abc.apps.googleusercontent.com",
            "http://127.0.0.1:54321/callback",
            "chal_xyz",
            "state_123",
            true,
        )
        .expect("URL rw valida");
        assert!(rw_url.contains("calendar.events"));
        assert!(rw_url.contains("calendar.readonly"));
    }

    #[test]
    fn tc_01_callback_validates_state_anti_csrf() {
        let ok = parse_oauth_callback_query("code=4%2Fabc&state=my_state", "my_state");
        assert_eq!(ok.unwrap(), "4/abc");

        let csrf = parse_oauth_callback_query("code=4%2Fabc&state=wrong_state", "my_state");
        assert!(csrf.is_err());

        let denied = parse_oauth_callback_query("error=access_denied&state=my_state", "my_state");
        assert!(denied.is_err());
    }

    #[test]
    fn tc_01_token_exchange_includes_client_secret_when_provided() {
        let with_secret = build_token_exchange_params(
            "id123",
            "sec456",
            "code789",
            "ver",
            "http://127.0.0.1:8080/callback",
        );
        assert!(with_secret.contains(&("client_secret".to_string(), "sec456".to_string())));

        let without_secret = build_token_exchange_params(
            "id123",
            "",
            "code789",
            "ver",
            "http://127.0.0.1:8080/callback",
        );
        assert!(!without_secret.iter().any(|(k, _)| k == "client_secret"));
    }

    #[test]
    fn tc_open_external_url_rejects_non_http_schemes() {
        assert!(open_in_system_browser("javascript:alert(1)").is_err());
        assert!(open_in_system_browser("file:///C:/Windows/win.ini").is_err());
    }
}
