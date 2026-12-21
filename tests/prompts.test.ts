import { describe, expect, test } from "bun:test";
import {
  buildConsolidationPrompt,
  chunkSessionsForPrompt,
  decorateMemoryMarkdown,
  sanitizeModelMarkdown,
  stripMemoryMetadata,
} from "../src/prompts";

describe("prompts", () => {
  test("chunks large session lists cleanly", () => {
    const sessions = Array.from({ length: 4 }, (_, index) => ({
      source: "codex" as const,
      sessionId: `s-${index}`,
      title: `Session ${index}`,
      workspacePath: "/Users/dev/app",
      startedAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T01:00:00.000Z",
      messageCount: 1,
      truncated: false,
      messages: [{ role: "user" as const, text: "a".repeat(300), timestamp: "2026-12-21T00:10:00.000Z" }],
    }));

    const chunks = chunkSessionsForPrompt(sessions, 700);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("\n")).toContain("s-0");
    expect(chunks.join("\n")).toContain("s-3");
  });

  test("strips metadata header and guards against collapsed AI responses", () => {
    const decorated = decorateMemoryMarkdown(
      "## 用户偏好与协作习惯\n- 回复保持简洁。\n\n## 活跃项目与架构决策\n- EdgeEver 使用 Cloudflare D1。",
      {
        syncedAt: "2026-12-21T12:00:00.000Z",
        sources: ["codex", "antigravity"],
        sessionCount: 3,
        language: "zh-CN",
      },
    );

    expect(decorated).toContain("<!-- edgeever-ai-memory:meta");
    expect(stripMemoryMetadata(decorated)).toStartWith("## 用户偏好与协作习惯");

    const prompt = buildConsolidationPrompt({
      existingMemory: decorated,
      newObservations: "- New item",
      language: "zh-CN",
      maxChars: 4000,
      syncedAt: "2026-12-21T13:00:00.000Z",
      sources: ["codex"],
    });
    expect(prompt.prompt).not.toContain("<!-- edgeever-ai-memory:meta");

    const fenced = "```markdown\n# AI 长期记忆\n\n## 用户偏好与协作习惯\n- 回复简洁、代码优先可读性与低风险改动。\n```";
    expect(sanitizeModelMarkdown(fenced, "")).toStartWith("## 用户偏好与协作习惯");
    expect(() => sanitizeModelMarkdown("short", "")).toThrow("unexpectedly empty");
    expect(() => sanitizeModelMarkdown("a".repeat(50), "x".repeat(1000))).toThrow("collapsed existing memory");
  });
});
