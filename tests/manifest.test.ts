import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

describe("manifest.json", () => {
  test("declares valid EdgeEver Plugin API v2 desktop metadata and permissions", () => {
    const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
    expect(manifest.type).toBe("plugin");
    expect(manifest.id).toBe("org.edgeever.plugins.ai-memory");
    expect(manifest.apiVersion).toBe("2");
    expect(manifest.settingsUi).toBe("host");
    expect(manifest.entry).toBe("./main.js");
    expect(manifest.platforms).toEqual(["desktop"]);
    expect(manifest.permissions).toContain("agent-sessions:read");
    expect(manifest.permissions).toContain("schedules");
    expect(manifest.permissions).toContain("ai:generate");
    expect(Array.isArray(manifest.settings?.fields)).toBe(true);
    expect(manifest.settings.fields.length).toBeGreaterThanOrEqual(8);
  });
});
