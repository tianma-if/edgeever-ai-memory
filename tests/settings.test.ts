import { describe, expect, test } from "bun:test";
import { buildDailyCronExpression, loadPreferences, normalizeSyncTime, SETTING_KEYS } from "../src/settings";

describe("settings", () => {
  test("normalizes sync time and builds daily cron expression", () => {
    expect(normalizeSyncTime("09:00")).toBe("09:00");
    expect(normalizeSyncTime("25:00")).toBe("23:00");
    expect(buildDailyCronExpression("08:00")).toBe("0 8 * * *");
    expect(buildDailyCronExpression("23:00")).toBe("0 23 * * *");
  });

  test("loads defaults and respects independent USER and MEMORY budgets", async () => {
    const map = new Map<string, string | number | boolean>([
      [SETTING_KEYS.sourceClaudeCode, false],
      [SETTING_KEYS.sourceWorkBuddy, false],
      [SETTING_KEYS.language, "en"],
      [SETTING_KEYS.userMaxChars, 99999],
      [SETTING_KEYS.memoryMaxChars, 50000],
      [SETTING_KEYS.initialLookbackHours, 48],
    ]);

    const prefs = await loadPreferences({
      settings: {
        get: async (key) => map.get(key) ?? null,
        set: async () => {},
        remove: async () => {},
      },
    });

    expect(prefs.sources).toEqual(["codex", "antigravity", "hermes-agent", "deepseek-harness"]);
    expect(prefs.language).toBe("en");
    expect(prefs.userMaxChars).toBe(6000);
    expect(prefs.memoryMaxChars).toBe(12000);
    expect(prefs.initialLookbackHours).toBe(48);
  });
});
