import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

describe("manifest.json", () => {
  test("declares valid EdgeEver Plugin API v2 desktop metadata and dual-note settings", () => {
    const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
    expect(manifest.type).toBe("plugin");
    expect(manifest.id).toBe("org.edgeever.plugins.ai-memory");
    expect(manifest.version).toBe("0.3.0");
    expect(manifest.apiVersion).toBe("2");
    expect(manifest.settingsUi).toBe("host");
    expect(manifest.entry).toBe("./main.js");
    expect(manifest.platforms).toEqual(["desktop"]);
    expect(manifest.permissions).toContain("agent-sessions:read");
    expect(manifest.permissions).toContain("schedules");
    expect(manifest.permissions).toContain("ai:generate");
    const keys = manifest.settings.fields.map((field: { key: string }) => field.key);
    expect(keys).toContain("user.note-title");
    expect(keys).toContain("user.max-chars");
    expect(keys).toContain("memory.note-title");
    expect(keys).toContain("memory.max-chars");
    expect(manifest.settings.groups).toEqual([
      expect.objectContaining({ id: "sources" }),
    ]);
    const sourceFields = manifest.settings.fields.filter((field: { key: string }) => field.key.startsWith("sources."));
    expect(sourceFields.map((field: { key: string; group?: string; icon?: string }) => ({
      key: field.key,
      group: field.group,
      icon: field.icon,
    }))).toEqual([
      { key: "sources.claude-code", group: "sources", icon: "agent:claude-code" },
      { key: "sources.codex", group: "sources", icon: "agent:codex" },
      { key: "sources.antigravity", group: "sources", icon: "agent:antigravity" },
      { key: "sources.hermes-agent", group: "sources", icon: "agent:hermes-agent" },
      { key: "sources.workbuddy", group: "sources", icon: "agent:workbuddy" },
      { key: "sources.deepseek-harness", group: "sources", icon: "agent:deepseek-harness" },
    ]);
  });
});
