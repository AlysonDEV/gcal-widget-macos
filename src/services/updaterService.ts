import { invoke } from "@tauri-apps/api/core";

export interface UpdateCheckResult {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  downloadUrl?: string;
  fileName?: string;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return "0.1.3";
  return invoke<string>("get_app_version");
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    return {
      updateAvailable: false,
      currentVersion: "0.1.0",
      latestVersion: "0.1.0",
      releaseNotes: "",
    };
  }
  return invoke<UpdateCheckResult>("check_github_update");
}

export async function downloadUpdateToDownloads(
  downloadUrl: string,
  fileName: string
): Promise<string> {
  if (!isTauriRuntime()) {
    return `Downloads\\${fileName}`;
  }
  return invoke<string>("download_update_to_downloads", {
    downloadUrl,
    fileName,
  });
}

export async function installDownloadedUpdate(
  installerPath: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("install_downloaded_update", { installerPath });
}
