import { describe, expect, it } from "vitest";
import { checkForUpdates, downloadUpdateToDownloads } from "./updaterService";

describe("Updater Service (GitHub Releases)", () => {
  it("retorna status seguro fora do runtime Tauri", async () => {
    const res = await checkForUpdates();
    expect(res.updateAvailable).toBe(false);
    expect(res.currentVersion).toBe("0.1.0");

    const path = await downloadUpdateToDownloads(
      "https://github.com/AlysonDEV/gcal-widget-macos/releases/download/v0.1.1/setup.exe",
      "GCal-setup.exe"
    );
    expect(path).toContain("GCal-setup.exe");
  });
});
