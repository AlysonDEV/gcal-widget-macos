mod auth;
mod cache;
mod tray;
mod updater;

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewWindow, WindowEvent,
};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SavedDesktopPosition {
    pub x: i32,
    pub y: i32,
}

fn desktop_pos_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_local_data_dir()
        .ok()
        .map(|d| d.join("desktop_position.json"))
}

fn save_desktop_position(app: &AppHandle, pos: SavedDesktopPosition) {
    if let Some(path) = desktop_pos_file(app) {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string(&pos) {
            let _ = std::fs::write(path, json);
        }
    }
}

fn load_desktop_position(app: &AppHandle) -> Option<SavedDesktopPosition> {
    let path = desktop_pos_file(app)?;
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub struct TrayState {
    pub unread_count: Mutex<u32>,
    pub update_available: Mutex<bool>,
    pub position: Mutex<String>,
    pub mode: Mutex<String>,
    pub position_locked: Mutex<bool>,
}

const TRAY_ID: &str = "gcal-main-tray";

pub fn is_desktop_pin_mode(mode: &str) -> bool {
    mode == "desktop"
}

#[derive(Debug, PartialEq, Eq)]
pub enum BlurEffectKind {
    None,
    SoftBlur,
    Acrylic,
}

/// Mapeia 0..=95% e blur_px (0..=32) para o tipo de efeito nativo do Windows e alpha (0..=242).
/// - blur_px == 0 ou opacity_pct == 0 -> None (100% nítido/transparente)
/// - blur_px 1..=14 -> SoftBlur (DWM Blur mais leve, alpha escalado por pixel)
/// - blur_px 15..=32 -> Acrylic (Acrylic completo do Windows 11, alpha escalado por pixel)
pub fn compute_effective_blur_params(opacity_pct: u8, blur_px: u8) -> (BlurEffectKind, u8) {
    if opacity_pct == 0 || blur_px == 0 {
        return (BlurEffectKind::None, 0);
    }
    let op_factor = (opacity_pct.clamp(1, 95) as f64) / 95.0;
    let blur_factor = (blur_px.clamp(1, 32) as f64) / 32.0;
    let alpha = (14.0 + op_factor * (0.35 + 0.65 * blur_factor) * 228.0)
        .round()
        .clamp(12.0, 242.0) as u8;

    let kind = if blur_px <= 14 {
        BlurEffectKind::SoftBlur
    } else {
        BlurEffectKind::Acrylic
    };
    (kind, alpha)
}

/// Mantida para compatibilidade de testes de faixa de opacidade
pub fn compute_acrylic_alpha(opacity_pct: u8) -> u8 {
    compute_effective_blur_params(opacity_pct, 32).1
}

/// Calcula as coordenadas fisicas (x, y) da janela para cada canto da tela.
pub fn compute_window_coords(
    mon_x: i32,
    mon_y: i32,
    mon_w: i32,
    mon_h: i32,
    win_w: i32,
    win_h: i32,
    scale: f64,
    position: &str,
) -> (i32, i32) {
    let pad = (14.0 * scale).round() as i32;
    let taskbar_pad = (60.0 * scale).round() as i32;

    match position {
        "top-right" => (mon_x + mon_w - win_w - pad, mon_y + pad),
        "bottom-left" => (mon_x + pad, mon_y + mon_h - win_h - taskbar_pad),
        "top-left" => (mon_x + pad, mon_y + pad),
        _ => (
            mon_x + mon_w - win_w - pad,
            mon_y + mon_h - win_h - taskbar_pad,
        ),
    }
}

fn position_window(win: &WebviewWindow, position: &str) {
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten());

    if let Some(mon) = monitor {
        let mon_pos = mon.position();
        let mon_size = mon.size();
        let scale = mon.scale_factor();
        let win_size = win
            .outer_size()
            .unwrap_or(tauri::PhysicalSize::new(384, 620));

        let (x, y) = compute_window_coords(
            mon_pos.x,
            mon_pos.y,
            mon_size.width as i32,
            mon_size.height as i32,
            win_size.width as i32,
            win_size.height as i32,
            scale,
            position,
        );
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

fn apply_native_rounded_corners(win: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        unsafe {
            use windows_sys::Win32::Graphics::Dwm::{
                DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
            };
            let preference = DWMWCP_ROUND as u32;
            let _ = DwmSetWindowAttribute(
                hwnd.0 as _,
                DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                &preference as *const u32 as *const _,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = win;
}

fn apply_native_blur(win: &WebviewWindow, theme: &str, opacity_pct: u8, blur_px: u8) {
    #[cfg(target_os = "windows")]
    {
        let (kind, alpha) = compute_effective_blur_params(opacity_pct, blur_px);
        let tint = if theme == "light" {
            Some((248, 250, 253, alpha))
        } else {
            Some((20, 22, 28, alpha))
        };

        match kind {
            BlurEffectKind::None => {
                let _ = window_vibrancy::clear_acrylic(win);
                let _ = window_vibrancy::clear_blur(win);
            }
            BlurEffectKind::SoftBlur => {
                let _ = window_vibrancy::clear_acrylic(win);
                if window_vibrancy::apply_blur(win, tint).is_err() {
                    let _ = window_vibrancy::apply_acrylic(win, tint);
                }
            }
            BlurEffectKind::Acrylic => {
                let _ = window_vibrancy::clear_blur(win);
                if window_vibrancy::apply_acrylic(win, tint).is_err() {
                    let _ = window_vibrancy::apply_blur(win, tint);
                }
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (win, theme, opacity_pct, blur_px);
}

fn apply_window_mode(win: &WebviewWindow, mode: &str) {
    let desktop = is_desktop_pin_mode(mode);
    if desktop {
        let _ = win.set_always_on_top(false);
        let _ = win.set_always_on_bottom(true);
        let _ = win.show();
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            unsafe {
                use windows_sys::Win32::UI::WindowsAndMessaging::{
                    GetWindowLongW, SetWindowLongW, SetWindowPos, GWL_EXSTYLE, HWND_BOTTOM,
                    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WS_EX_TOOLWINDOW,
                };
                let hwnd_ptr = hwnd.0 as _;
                let ex_style = GetWindowLongW(hwnd_ptr, GWL_EXSTYLE);
                SetWindowLongW(hwnd_ptr, GWL_EXSTYLE, ex_style | WS_EX_TOOLWINDOW as i32);
                SetWindowPos(
                    hwnd_ptr,
                    HWND_BOTTOM,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                );
            }
        }
    } else {
        let _ = win.set_always_on_bottom(false);
        let _ = win.set_always_on_top(true);
    }
}

fn refresh_tray_icon_from_state(app: &AppHandle) -> Result<(), String> {
    let (count, has_update) = app
        .try_state::<TrayState>()
        .map(|s| {
            let c = s.unread_count.lock().ok().map(|g| *g).unwrap_or(0);
            let u = s.update_available.lock().ok().map(|g| *g).unwrap_or(false);
            (c, u)
        })
        .unwrap_or((0, false));

    if let Some(tray_icon) = app.tray_by_id(TRAY_ID) {
        tray_icon
            .set_icon(Some(tray::build_tray_image(count, has_update)))
            .map_err(|e| e.to_string())?;
        let tip = if has_update {
            "GCal Widget • Atualização disponível!"
        } else {
            "GCal Widget"
        };
        let _ = tray_icon.set_tooltip(Some(tip));
    }
    Ok(())
}

#[tauri::command]
fn set_unread_badge(
    app: AppHandle,
    state: State<'_, TrayState>,
    count: u32,
) -> Result<(), String> {
    if let Ok(mut guard) = state.unread_count.lock() {
        *guard = count;
    }
    refresh_tray_icon_from_state(&app)
}

#[tauri::command]
fn set_tray_update_indicator(
    app: AppHandle,
    state: State<'_, TrayState>,
    has_update: bool,
) -> Result<(), String> {
    if let Ok(mut guard) = state.update_available.lock() {
        *guard = has_update;
    }
    refresh_tray_icon_from_state(&app)
}

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
fn set_window_position(
    app: AppHandle,
    state: State<'_, TrayState>,
    position: String,
) -> Result<(), String> {
    if let Ok(mut guard) = state.position.lock() {
        *guard = position.clone();
    }
    if let Some(win) = app.get_webview_window("main") {
        position_window(&win, &position);
    }
    Ok(())
}

#[tauri::command]
fn set_window_theme(
    app: AppHandle,
    theme: String,
    opacity: Option<u8>,
    blur: Option<u8>,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        apply_native_blur(&win, &theme, opacity.unwrap_or(76), blur.unwrap_or(28));
    }
    Ok(())
}

#[tauri::command]
fn set_window_dragging(
    app: AppHandle,
    dragging: bool,
    theme: String,
    opacity: u8,
    blur: u8,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        if dragging {
            apply_native_blur(&win, &theme, 0, 0);
        } else {
            apply_native_blur(&win, &theme, opacity, blur);
            if let Ok(pos) = win.outer_position() {
                save_desktop_position(&app, SavedDesktopPosition { x: pos.x, y: pos.y });
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn get_window_outer_position(app: AppHandle) -> Result<(i32, i32), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Janela principal nao encontrada".to_string())?;
    let pos = win.outer_position().map_err(|e| e.to_string())?;
    Ok((pos.x, pos.y))
}

#[tauri::command]
fn move_window_to(app: AppHandle, x: i32, y: i32) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
    Ok(())
}

#[tauri::command]
fn set_widget_mode(
    app: AppHandle,
    state: State<'_, TrayState>,
    mode: String,
) -> Result<(), String> {
    if let Ok(mut guard) = state.mode.lock() {
        *guard = mode.clone();
    }
    if let Some(win) = app.get_webview_window("main") {
        if is_desktop_pin_mode(&mode) {
            if let Some(saved) = load_desktop_position(&app) {
                let _ = win.set_position(PhysicalPosition::new(saved.x, saved.y));
            }
        }
        apply_window_mode(&win, &mode);
    }
    Ok(())
}

#[tauri::command]
fn save_google_client_id(
    client_id: String,
    client_secret: Option<String>,
) -> Result<auth::AuthStatus, String> {
    auth::save_client_id(&client_id)?;
    if let Some(sec) = client_secret {
        auth::save_client_secret(&sec)?;
    }
    Ok(auth::get_auth_status_sync())
}

#[tauri::command]
fn get_auth_status() -> auth::AuthStatus {
    auth::get_auth_status_sync()
}

#[tauri::command]
async fn start_google_oauth(
    client_id: String,
    client_secret: Option<String>,
    write_access: bool,
) -> Result<auth::AuthStatus, String> {
    auth::run_google_oauth_pkce(&client_id, &client_secret.unwrap_or_default(), write_access).await
}

#[tauri::command]
fn disconnect_google() -> Result<auth::AuthStatus, String> {
    auth::clear_tokens()?;
    Ok(auth::get_auth_status_sync())
}

#[tauri::command]
async fn fetch_google_calendar_events(
    time_min: String,
    time_max: String,
) -> Result<serde_json::Value, String> {
    auth::fetch_primary_calendar_json(&time_min, &time_max).await
}

#[tauri::command]
fn save_cached_events(
    app: AppHandle,
    date_key: String,
    payload_json: String,
) -> Result<(), String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?;
    let conn = cache::init_cache_db(&dir.join("calendar_cache.db"))?;
    cache::save_snapshot(&conn, &date_key, &payload_json)
}

#[tauri::command]
fn load_cached_events(
    app: AppHandle,
    date_key: String,
) -> Result<Option<cache::CachedSnapshot>, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?;
    let conn = cache::init_cache_db(&dir.join("calendar_cache.db"))?;
    cache::load_snapshot(&conn, &date_key)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    auth::open_in_system_browser(&url)
}

#[tauri::command]
async fn update_google_calendar_event(
    calendar_id: String,
    event_id: String,
    summary: String,
    description: String,
    location: String,
    start_iso: Option<String>,
    end_iso: Option<String>,
) -> Result<(), String> {
    auth::patch_google_calendar_event(
        &calendar_id,
        &event_id,
        &summary,
        &description,
        &location,
        start_iso.as_deref(),
        end_iso.as_deref(),
    )
    .await
}

#[tauri::command]
fn send_windows_notification(title: String, body: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let safe_title = title.replace('\'', "''").replace('<', "").replace('>', "");
        let safe_body = body.replace('\'', "''").replace('<', "").replace('>', "");
        let ps_script = format!(
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; \
             $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); \
             $nodes = $xml.GetElementsByTagName('text'); \
             $nodes.Item(0).AppendChild($xml.CreateTextNode('{safe_title}')) | Out-Null; \
             $nodes.Item(1).AppendChild($xml.CreateTextNode('{safe_body}')) | Out-Null; \
             $audio = $xml.CreateElement('audio'); \
             $audio.SetAttribute('src', 'ms-winsoundevent:Notification.Reminder'); \
             $xml.DocumentElement.AppendChild($audio) | Out-Null; \
             $toast = [Windows.UI.Notifications.ToastNotification]::new($xml); \
             [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('com.aincrad.gcalwidget').Show($toast)"
        );
        let _ = std::process::Command::new("powershell")
            .creation_flags(CREATE_NO_WINDOW)
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_script])
            .spawn();
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (title, body);
    Ok(())
}

#[tauri::command]
async fn check_github_update() -> Result<updater::UpdateCheckResult, String> {
    updater::check_latest_github_release(env!("CARGO_PKG_VERSION")).await
}

#[tauri::command]
async fn download_update_to_downloads(
    app: AppHandle,
    download_url: String,
    file_name: String,
) -> Result<String, String> {
    let downloads_dir = app.path().download_dir().map_err(|e| e.to_string())?;
    updater::download_installer_to_dir(&download_url, &file_name, &downloads_dir).await
}

#[tauri::command]
fn install_downloaded_update(app: AppHandle, installer_path: String) -> Result<(), String> {
    let downloads_dir = app.path().download_dir().map_err(|e| e.to_string())?;
    updater::launch_installer_process(std::path::Path::new(&installer_path), &downloads_dir)?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn set_position_locked(
    app: AppHandle,
    state: State<'_, TrayState>,
    locked: bool,
) -> Result<(), String> {
    if let Ok(mut guard) = state.position_locked.lock() {
        *guard = locked;
    }
    if locked {
        if let Some(win) = app.get_webview_window("main") {
            if let Ok(pos) = win.outer_position() {
                save_desktop_position(&app, SavedDesktopPosition { x: pos.x, y: pos.y });
            }
        }
    }
    Ok(())
}
fn apply_position_from_tray(app: &AppHandle, pos: &str) {
    if let Some(state) = app.try_state::<TrayState>() {
        if let Ok(mut guard) = state.position.lock() {
            *guard = pos.to_string();
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        position_window(&win, pos);
        let _ = win.show();
        let _ = win.set_focus();
    }
    let _ = app.emit("tray-position-changed", pos);
}

fn apply_mode_from_tray(app: &AppHandle, mode: &str) {
    if let Some(state) = app.try_state::<TrayState>() {
        if let Ok(mut guard) = state.mode.lock() {
            *guard = mode.to_string();
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        if is_desktop_pin_mode(mode) {
            if let Some(saved) = load_desktop_position(app) {
                let _ = win.set_position(PhysicalPosition::new(saved.x, saved.y));
            }
        }
        apply_window_mode(&win, mode);
    }
    let _ = app.emit("tray-mode-changed", mode);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .manage(TrayState {
            unread_count: Mutex::new(0),
            update_available: Mutex::new(false),
            position: Mutex::new("bottom-right".to_string()),
            mode: Mutex::new("popover".to_string()),
            position_locked: Mutex::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            set_unread_badge,
            set_tray_update_indicator,
            get_app_version,
            set_window_position,
            set_window_theme,
            set_window_dragging,
            get_window_outer_position,
            move_window_to,
            set_widget_mode,
            set_position_locked,
            save_google_client_id,
            get_auth_status,
            start_google_oauth,
            disconnect_google,
            fetch_google_calendar_events,
            save_cached_events,
            load_cached_events,
            open_external_url,
            update_google_calendar_event,
            send_windows_notification,
            check_github_update,
            download_update_to_downloads,
            install_downloaded_update
        ])
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::Moved(pos) => {
                    let (is_desktop, is_locked) = app
                        .try_state::<TrayState>()
                        .map(|s| {
                            let d = s.mode.lock().ok().map(|g| is_desktop_pin_mode(&g)).unwrap_or(false);
                            let l = s.position_locked.lock().ok().map(|g| *g).unwrap_or(false);
                            (d, l)
                        })
                        .unwrap_or((false, false));
                    if is_desktop && !is_locked {
                        if let Ok(mut guard) = app.state::<TrayState>().position.lock() {
                            *guard = format!("custom:{},{}", pos.x, pos.y);
                        }
                    }
                }
                WindowEvent::CloseRequested { .. } => {
                    if let Ok(pos) = window.outer_position() {
                        save_desktop_position(app, SavedDesktopPosition { x: pos.x, y: pos.y });
                    }
                }
                _ => {}
            }
        })
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
                apply_native_rounded_corners(&win);
                if let Some(saved) = load_desktop_position(app.handle()) {
                    let _ = win.set_position(PhysicalPosition::new(saved.x, saved.y));
                } else {
                    position_window(&win, "bottom-right");
                }
                apply_native_blur(&win, "dark", 76, 28);
                apply_window_mode(&win, "popover");
            }

            let open_item = MenuItem::with_id(app, "open", "Abrir Agenda", true, None::<&str>)?;
            let sync_item = MenuItem::with_id(app, "sync", "Sincronizar Agora", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let mode_pop = MenuItem::with_id(app, "mode-popover", "Modo: Popover na Bandeja", true, None::<&str>)?;
            let mode_desk = MenuItem::with_id(app, "mode-desktop", "Modo: Widget Fixo no Desktop", true, None::<&str>)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let pos_br = MenuItem::with_id(app, "pos-br", "Posição: Inferior Direito (Relógio)", true, None::<&str>)?;
            let pos_tr = MenuItem::with_id(app, "pos-tr", "Posição: Superior Direito", true, None::<&str>)?;
            let pos_bl = MenuItem::with_id(app, "pos-bl", "Posição: Inferior Esquerdo", true, None::<&str>)?;
            let pos_tl = MenuItem::with_id(app, "pos-tl", "Posição: Superior Esquerdo", true, None::<&str>)?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[
                    &open_item,
                    &sync_item,
                    &sep1,
                    &mode_pop,
                    &mode_desk,
                    &sep2,
                    &pos_br,
                    &pos_tr,
                    &pos_bl,
                    &pos_tl,
                    &sep3,
                    &quit_item,
                ],
            )?;

            TrayIconBuilder::with_id(TRAY_ID)
                .icon(tray::build_tray_image(0, false))
                .tooltip("GCal Widget")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                        if let Some(state) = app.try_state::<TrayState>() {
                            if let Ok(mut guard) = state.unread_count.lock() {
                                *guard = 0;
                            }
                        }
                        let _ = refresh_tray_icon_from_state(app);
                    }
                    "sync" => {
                        let _ = app.emit("tray-sync-requested", ());
                    }
                    "mode-popover" => apply_mode_from_tray(app, "popover"),
                    "mode-desktop" => apply_mode_from_tray(app, "desktop"),
                    "pos-br" => apply_position_from_tray(app, "bottom-right"),
                    "pos-tr" => apply_position_from_tray(app, "top-right"),
                    "pos-bl" => apply_position_from_tray(app, "bottom-left"),
                    "pos-tl" => apply_position_from_tray(app, "top-left"),
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray_icon, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray_icon.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let is_desktop = app
                                .try_state::<TrayState>()
                                .and_then(|s| s.mode.lock().ok().map(|g| is_desktop_pin_mode(&g)))
                                .unwrap_or(false);

                            if is_desktop {
                                let _ = win.show();
                                let _ = win.set_focus();
                            } else {
                                let is_visible = win.is_visible().unwrap_or(false);
                                if is_visible {
                                    let _ = win.hide();
                                } else {
                                    let pos = app
                                        .try_state::<TrayState>()
                                        .and_then(|s| s.position.lock().ok().map(|g| g.clone()))
                                        .unwrap_or_else(|| "bottom-right".to_string());
                                    position_window(&win, &pos);
                                    let _ = win.show();
                                    let _ = win.set_focus();
                                }
                            }
                            if let Some(state) = app.try_state::<TrayState>() {
                                if let Ok(mut guard) = state.unread_count.lock() {
                                    *guard = 0;
                                }
                            }
                            let _ = refresh_tray_icon_from_state(app);
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o GCal Widget");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tc_window_anchoring_four_corners() {
        assert_eq!(
            compute_window_coords(0, 0, 1920, 1080, 384, 620, 1.0, "bottom-right"),
            (1920 - 384 - 14, 1080 - 620 - 60)
        );
        assert_eq!(
            compute_window_coords(0, 0, 1920, 1080, 384, 620, 1.0, "top-right"),
            (1920 - 384 - 14, 14)
        );
        assert_eq!(
            compute_window_coords(0, 0, 1920, 1080, 384, 620, 1.0, "bottom-left"),
            (14, 1080 - 620 - 60)
        );
        assert_eq!(
            compute_window_coords(0, 0, 1920, 1080, 384, 620, 1.0, "top-left"),
            (14, 14)
        );
    }

    #[test]
    fn tc_acrylic_alpha_and_desktop_pin_mode() {
        assert_eq!(compute_acrylic_alpha(0), 0);
        assert_eq!(compute_acrylic_alpha(95), 242);
        assert_eq!(compute_acrylic_alpha(100), 242);
        assert!(is_desktop_pin_mode("desktop"));
        assert!(!is_desktop_pin_mode("popover"));

        let pos = SavedDesktopPosition { x: 1200, y: 340 };
        let json = serde_json::to_string(&pos).unwrap();
        let decoded: SavedDesktopPosition = serde_json::from_str(&json).unwrap();
        assert_eq!(pos, decoded);
    }

    #[test]
    fn tc_blur_radius_scales_effect_and_alpha_per_pixel() {
        let (k0, a0) = compute_effective_blur_params(76, 0);
        let (k4, a4) = compute_effective_blur_params(76, 4);
        let (k12, a12) = compute_effective_blur_params(76, 12);
        let (k20, a20) = compute_effective_blur_params(76, 20);
        let (k32, a32) = compute_effective_blur_params(76, 32);

        assert_eq!(k0, BlurEffectKind::None);
        assert_eq!(a0, 0);
        assert_eq!(k4, BlurEffectKind::SoftBlur);
        assert_eq!(k12, BlurEffectKind::SoftBlur);
        assert_eq!(k20, BlurEffectKind::Acrylic);
        assert_eq!(k32, BlurEffectKind::Acrylic);
        assert!(a4 < a12 && a12 < a20 && a20 < a32);
    }
}
