import { describe, expect, it } from "vitest";
import { formatTrayBadgeCount, setUnreadTrayBadge } from "./trayService";

describe("FEAT-08 — System Tray Badge Service", () => {
  it("TC-08.3: formata corretamente 0, 1..9 e 9+ para legibilidade na bandeja", () => {
    expect(formatTrayBadgeCount(0)).toBeNull();
    expect(formatTrayBadgeCount(-2)).toBeNull();
    expect(formatTrayBadgeCount(1)).toBe("1");
    expect(formatTrayBadgeCount(9)).toBe("9");
    expect(formatTrayBadgeCount(10)).toBe("9+");
    expect(formatTrayBadgeCount(27)).toBe("9+");
  });

  it("executa setUnreadTrayBadge sem erros quando fora do runtime Tauri (browser/testes)", async () => {
    await expect(setUnreadTrayBadge(3)).resolves.toBeUndefined();
    await expect(setUnreadTrayBadge(0)).resolves.toBeUndefined();
  });
});
