import { describe, expect, test } from "bun:test";
import {
  buildProjectMemoryPrompt,
  buildUserProfilePrompt,
  chunkSessionsForPrompt,
  decorateMemoryMarkdown,
  isNoChangesResponse,
  NO_CHANGES_SENTINEL,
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

  test("handles NO_CHANGES sentinel and independent USER / MEMORY prompts", () => {
    expect(isNoChangesResponse(NO_CHANGES_SENTINEL)).toBe(true);
    expect(isNoChangesResponse("  `NO_CHANGES` \n")).toBe(true);
    expect(isNoChangesResponse("## 基本画像与角色\n- 开发者")).toBe(false);

    const userPrompt = buildUserProfilePrompt({
      existingUserProfile: "",
      newObservations: "- User prefers concise Chinese answers.",
      language: "zh-CN",
      maxChars: 1500,
      syncedAt: "2026-12-21T13:00:00.000Z",
      sources: ["codex"],
    });
    expect(userPrompt.system).toContain("USER.md");
    expect(userPrompt.system).toContain("NO_CHANGES");

    const decorated = decorateMemoryMarkdown(
      "## 活跃项目与架构决策\n- EdgeEver 使用 Cloudflare D1。",
      {
        role: "memory",
        syncedAt: "2026-12-21T12:00:00.000Z",
        sources: ["codex", "antigravity"],
        sessionCount: 3,
        language: "zh-CN",
      },
    );
    expect(decorated).toContain("<!-- edgeever-ai-memory:meta");
    expect(stripMemoryMetadata(decorated)).toStartWith("## 活跃项目与架构决策");

    const memoryPrompt = buildProjectMemoryPrompt({
      existingMemory: decorated,
      newObservations: "- New item",
      language: "zh-CN",
      maxChars: 4000,
      syncedAt: "2026-12-21T13:00:00.000Z",
      sources: ["codex"],
    });
    expect(memoryPrompt.prompt).not.toContain("<!-- edgeever-ai-memory:meta");

    const fenced = "```markdown\n# AI 长期记忆\n\n## 活跃项目与架构决策\n- EdgeEver 采用双笔记长期记忆架构。\n```";
    expect(sanitizeModelMarkdown(fenced, "", "memory")).toStartWith("## 活跃项目与架构决策");
    expect(() => sanitizeModelMarkdown("short", "", "user")).toThrow("unexpectedly empty");
    expect(() => sanitizeModelMarkdown("a".repeat(50), "x".repeat(1000), "memory")).toThrow("collapsed existing MEMORY");
  });
});
