import { describe, expect, test } from "bun:test";
import { buildDailyCronExpression, loadPreferences, normalizeSyncTime, SETTING_KEYS } from "../src/settings";

describe("settings", () => {
  test("normalizes sync time and builds daily cron expression", () => {
    expect(normalizeSyncTime("09:00")).toBe("09:00");
    expect(normalizeSyncTime("25:00")).toBe("23:00");
    expect(buildDailyCronExpression("08:00")).toBe("0 8 * * *");
    expect(buildDailyCronExpression("23:00")).toBe("0 23 * * *");
  });

  test("loads defaults and respects disabled sources and custom limits", async () => {
    const map = new Map<string, string | number | boolean>([
      [SETTING_KEYS.sourceClaudeCode, false],
      [SETTING_KEYS.language, "en"],
      [SETTING_KEYS.maxChars, 50000],
      [SETTING_KEYS.initialLookbackHours, 48],
    ]);

    const prefs = await loadPreferences({
      settings: {
        get: async (key) => map.get(key) ?? null,
        set: async () => {},
        remove: async () => {},
      },
    });

    expect(prefs.sources).toEqual(["codex", "antigravity"]);
    expect(prefs.language).toBe("en");
    expect(prefs.maxChars).toBe(12000);
    expect(prefs.initialLookbackHours).toBe(48);
  });
});
