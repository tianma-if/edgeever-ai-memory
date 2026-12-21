import { describe, expect, test } from "bun:test";
import type { AgentSessionScanInput, AgentSessionScanResult, PluginContext, PluginNote, PluginNotebook } from "../src/edgeever";
import { loadPluginState, MEMORY_NOTE_TAG, runMemorySync } from "../src/memory-sync";

const createMockContext = (options: {
  scanImpl: (input?: AgentSessionScanInput) => Promise<AgentSessionScanResult>;
  generateImpl?: (input: { system: string; prompt: string }) => Promise<{ text: string }>;
  aiConfigured?: boolean;
}) => {
  const storage = new Map<string, unknown>();
  const settings = new Map<string, string | number | boolean>();
  const notebooks: PluginNotebook[] = [];
  const notes = new Map<string, PluginNote>();
  const scanCalls: Array<AgentSessionScanInput | undefined> = [];
  const aiCalls: Array<{ system: string; prompt: string }> = [];
  let idSeq = 1;

  const context: PluginContext = {
    ai: {
      status: async () => ({ configured: options.aiConfigured ?? true, modelName: "test-model" }),
      generate: async (input) => {
        aiCalls.push({ system: input.system, prompt: input.prompt });
        if (options.generateImpl) return options.generateImpl(input);
        return {
          text: [
            "## 用户偏好与协作习惯",
            "- 倾向先评估方案再动手，保持代码简洁。",
            "",
            "## 活跃项目与架构决策",
            "- EdgeEver 新增桌面端只读 AI 会话扫描接口 `context.agentSessions`。",
            "",
            "## 关键经验与排障结论",
            "- Codex 历史会话包含 `.jsonl` 与 `.jsonl.zst` 两种格式。",
            "",
            "## 待跟进事项",
            "- 验证独立插件仓库在桌面端运行效果。",
          ].join("\n"),
        };
      },
    },
    agentSessions: {
      listSources: async () => [],
      scan: async (input) => {
        scanCalls.push(input);
        return options.scanImpl(input);
      },
    },
    storage: {
      get: async <T>(key: string) => (storage.has(key) ? (storage.get(key) as T) : null),
      set: async (key, value) => { storage.set(key, value); },
      remove: async (key) => { storage.delete(key); },
    },
    notebooks: {
      list: async () => [...notebooks],
      create: async ({ name }) => {
        const nb: PluginNotebook = { id: `nb-${idSeq++}`, parentId: null, name, memoCount: 0 };
        notebooks.push(nb);
        return nb;
      },
    },
    notes: {
      query: async (input = {}) => {
        const { notebookId, tags } = input;
        const matched = [...notes.values()].filter((note) =>
          (!notebookId || note.notebookId === notebookId)
          && (!tags?.length || tags.every((tag) => note.tags.includes(tag))),
        );
        return { notes: matched, totalCount: matched.length, nextOffset: null };
      },
      get: async (noteId) => {
        const note = notes.get(noteId);
        if (!note) throw new Error("Note not found");
        return note;
      },
      create: async ({ notebookId, title, contentMarkdown, tags }) => {
        const note: PluginNote = {
          id: `note-${idSeq++}`,
          notebookId,
          title: title ?? null,
          contentMarkdown: contentMarkdown ?? "",
          tags: tags ?? [],
          revision: 1,
          contentHash: "hash-1",
          updatedAt: "2026-12-21T12:00:00.000Z",
        };
        notes.set(note.id, note);
        return note;
      },
      update: async (noteId, input) => {
        const existing = notes.get(noteId);
        if (!existing) throw new Error("Note not found");
        const updated: PluginNote = {
          ...existing,
          title: input.title ?? existing.title,
          contentMarkdown: input.contentMarkdown ?? existing.contentMarkdown,
          tags: input.tags ?? existing.tags,
          revision: existing.revision + 1,
          updatedAt: "2026-12-21T13:00:00.000Z",
        };
        notes.set(noteId, updated);
        return updated;
      },
    },
    commands: { register: () => () => {} },
    settings: {
      get: async (key) => settings.get(key) ?? null,
      set: async (key, value) => { settings.set(key, value); },
      remove: async (key) => { settings.delete(key); },
    },
    events: { on: () => () => {} },
    ui: {
      showNotice: () => {},
      openNote: async () => {},
      panels: { register: () => () => {}, open: async () => {} },
    },
  };

  return { context, notes, notebooks, scanCalls, aiCalls };
};

describe("runMemorySync", () => {
  test("creates target notebook and rolling note on first sync, then updates incrementally", async () => {
    let callIndex = 0;
    const { context, notes, notebooks, scanCalls, aiCalls } = createMockContext({
      scanImpl: async () => {
        callIndex += 1;
        if (callIndex === 1) {
          return {
            scannedAt: "2026-12-21T12:00:00.000Z",
            sessions: [{
              source: "codex",
              sessionId: "codex-1",
              title: "Plugin API",
              workspacePath: "/Users/dev/edgeever",
              startedAt: "2026-12-21T10:00:00.000Z",
              updatedAt: "2026-12-21T11:00:00.000Z",
              messageCount: 2,
              truncated: false,
              messages: [
                { role: "user", text: "Add agent session scanner", timestamp: "2026-12-21T10:00:00.000Z" },
                { role: "assistant", text: "Added read-only scanner", timestamp: "2026-12-21T11:00:00.000Z" },
              ],
            }],
            skippedCount: 0,
            truncated: false,
            warnings: [],
          };
        }
        return {
          scannedAt: "2026-12-22T12:00:00.000Z",
          sessions: [],
          skippedCount: 0,
          truncated: false,
          warnings: [],
        };
      },
    });

    // First sync creates notebook + 1 note
    const first = await runMemorySync(context, { now: () => new Date("2026-12-21T12:00:00.000Z") });
    expect(first.summary.status).toBe("updated");
    expect(notebooks).toHaveLength(1);
    expect(notes.size).toBe(1);
    const createdNote = [...notes.values()][0]!;
    expect(createdNote.tags).toContain(MEMORY_NOTE_TAG);
    expect(createdNote.contentMarkdown).toContain("## 用户偏好与协作习惯");
    expect(scanCalls[0]?.since).toBe("2026-12-20T12:00:00.000Z");

    // Second sync passes stored watermark and skips AI when no new sessions
    const second = await runMemorySync(context, { now: () => new Date("2026-12-22T12:00:00.000Z") });
    expect(second.summary.status).toBe("no-new-sessions");
    expect(scanCalls[1]?.since).toBe("2026-12-21T12:00:00.000Z");
    expect(aiCalls).toHaveLength(1);
    expect(notes.size).toBe(1);
  });

  test("preserves existing watermark when AI consolidation fails", async () => {
    const { context } = createMockContext({
      scanImpl: async () => ({
        scannedAt: "2026-12-21T15:00:00.000Z",
        sessions: [{
          source: "antigravity",
          sessionId: "ag-1",
          title: "Design",
          workspacePath: null,
          startedAt: "2026-12-21T14:00:00.000Z",
          updatedAt: "2026-12-21T14:30:00.000Z",
          messageCount: 1,
          truncated: false,
          messages: [{ role: "user", text: "Test failure handling", timestamp: "2026-12-21T14:00:00.000Z" }],
        }],
        skippedCount: 0,
        truncated: false,
        warnings: [],
      }),
      generateImpl: async () => {
        throw new Error("Upstream rate limit");
      },
    });

    const result = await runMemorySync(context, { now: () => new Date("2026-12-21T15:00:00.000Z") });
    expect(result.summary.status).toBe("failed");
    expect(result.summary.errorMessage).toContain("Upstream rate limit");
    const savedState = await loadPluginState(context);
    expect(savedState.lastSyncedAt).toBeNull();
  });
});
