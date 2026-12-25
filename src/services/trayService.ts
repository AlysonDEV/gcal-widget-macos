import { invoke } from "@tauri-apps/api/core";
import { WidgetMode, WidgetTheme, WindowPosition } from "../types/calendar";

export function formatTrayBadgeCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count <= 9) return String(Math.floor(count));
  return "9+";
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function setUnreadTrayBadge(count: number): Promise<void> {
  if (!isTauriRuntime()) return;
  const safeCount = Math.max(0, Math.floor(count));
  await invoke("set_unread_badge", { count: safeCount });
}

export async function setTrayUpdateIndicator(hasUpdate: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_tray_update_indicator", { hasUpdate });
}

export async function setNativeWindowPosition(
  position: WindowPosition
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_window_position", { position });
}

export async function setNativeWindowTheme(
  theme: WidgetTheme,
  opacity: number = 76,
  blur: number = 28
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_window_theme", { theme, opacity, blur });
}

export async function setNativeWidgetMode(mode: WidgetMode): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_widget_mode", { mode });
}

export async function setNativePositionLocked(locked: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_position_locked", { locked });
}

export async function setNativeWindowDragging(
  dragging: boolean,
  theme: WidgetTheme,
  opacity: number,
  blur: number
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_window_dragging", { dragging, theme, opacity, blur });
}

export async function getNativeWindowOuterPosition(): Promise<[number, number] | null> {
  if (!isTauriRuntime()) return null;
  return invoke<[number, number]>("get_window_outer_position");
}

export async function moveNativeWindowTo(x: number, y: number): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("move_window_to", { x: Math.round(x), y: Math.round(y) });
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("open_external_url", { url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
