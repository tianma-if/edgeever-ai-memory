import { describe, expect, test } from "bun:test";
import type { AgentSessionScanInput, AgentSessionScanResult, PluginContext, PluginNote, PluginNotebook } from "../src/edgeever";
import { loadPluginState, MEMORY_NOTE_TAG, openManagedMemoryNote, runMemorySync, savePluginState, USER_NOTE_TAG } from "../src/memory-sync";
import { NO_CHANGES_SENTINEL } from "../src/prompts";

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
        if (input.system.includes("USER.md")) {
          return {
            text: [
              "## 基本画像与角色",
              "- EdgeEver 维护者与全栈开发者。",
              "",
              "## 沟通与表达偏好",
              "- 偏好中文简洁回复、先给方案评估再动手。",
            ].join("\n"),
          };
        }
        return {
          text: [
            "## 活跃项目与架构决策",
            "- EdgeEver 新增桌面端只读 AI 会话扫描接口 `context.agentSessions`。",
            "",
            "## 关键经验与排障结论",
            "- Codex 历史会话包含 `.jsonl` 与 `.jsonl.zst` 两种格式。",
            "",
            "## 待跟进事项",
            "- 在桌面端验证 USER + MEMORY 双笔记同步效果。",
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

describe("runMemorySync (dual USER + MEMORY notes)", () => {
  test("creates separate USER and MEMORY notes, and skips rewriting USER on NO_CHANGES", async () => {
    let callIndex = 0;
    const { context, notes, notebooks, scanCalls } = createMockContext({
      scanImpl: async () => {
        callIndex += 1;
        return {
          scannedAt: callIndex === 1 ? "2026-12-21T12:00:00.000Z" : "2026-12-22T12:00:00.000Z",
          sessions: [{
            source: "codex",
            sessionId: `codex-${callIndex}`,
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
      },
      generateImpl: async (input) => {
        if (input.system.includes("USER.md")) {
          if (callIndex === 2) return { text: NO_CHANGES_SENTINEL };
          return { text: "## 基本画像与角色\n- EdgeEver 维护者，注重产品稳定性与简洁设计。" };
        }
        return { text: `## 活跃项目与架构决策\n- 第 ${callIndex} 轮同步：EdgeEver AI 记忆插件已升级为双笔记架构。` };
      },
    });

    // First sync creates 1 notebook + 2 separate notes (USER + MEMORY)
    const first = await runMemorySync(context, { now: () => new Date("2026-12-21T12:00:00.000Z") });
    expect(first.summary.status).toBe("updated");
    expect(first.summary.userUpdated).toBe(true);
    expect(first.summary.memoryUpdated).toBe(true);
    expect(notebooks).toHaveLength(1);
    expect(notes.size).toBe(2);

    const userNote = notes.get(first.summary.userNoteId!)!;
    const memoryNote = notes.get(first.summary.memoryNoteId!)!;
    expect(userNote.id).not.toBe(memoryNote.id);
    expect(userNote.tags).toContain(USER_NOTE_TAG);
    expect(memoryNote.tags).toContain(MEMORY_NOTE_TAG);
    expect(userNote.revision).toBe(1);
    expect(memoryNote.revision).toBe(1);

    // Second sync: USER returns NO_CHANGES so revision stays 1, while MEMORY updates to revision 2
    const second = await runMemorySync(context, { now: () => new Date("2026-12-22T12:00:00.000Z") });
    expect(second.summary.status).toBe("updated");
    expect(second.summary.userUpdated).toBe(false);
    expect(second.summary.memoryUpdated).toBe(true);
    expect(scanCalls[1]?.since).toBe("2026-12-21T12:00:00.000Z");
    expect(notes.get(userNote.id)!.revision).toBe(1);
    expect(notes.get(memoryNote.id)!.revision).toBe(2);
  });

  test("preserves existing watermark when AI consolidation fails and does not create an orphan notebook", async () => {
    const { context, notebooks } = createMockContext({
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
    expect(notebooks).toHaveLength(0);
    const savedState = await loadPluginState(context);
    expect(savedState.lastSyncedAt).toBeNull();
  });

  test("re-resolves target notebook ID after AI calls when background sync remaps nb_local_*", async () => {
    const notebooks: PluginNotebook[] = [];
    const notes = new Map<string, PluginNote>();
    let noteSeq = 1;

    const { context } = createMockContext({
      scanImpl: async () => ({
        scannedAt: "2026-12-22T06:08:14.703Z",
        sessions: [{
          source: "codex",
          sessionId: "codex-remap",
          title: "Remap test",
          workspacePath: "/Users/dev/edgeever",
          startedAt: "2026-12-22T05:00:00.000Z",
          updatedAt: "2026-12-22T06:00:00.000Z",
          messageCount: 1,
          truncated: false,
          messages: [{ role: "user", text: "Check notebook remap", timestamp: "2026-12-22T05:00:00.000Z" }],
        }],
        skippedCount: 0,
        truncated: false,
        warnings: [],
      }),
      generateImpl: async (input) => {
        if (input.system.includes("USER.md")) {
          return { text: "## 基本画像与角色\n- EdgeEver 维护者与全栈开发者，关注桌面端离线同步稳定性。" };
        }
        // Simulate desktop background sync remapping the newly created local
        // notebook ID between USER write and MEMORY AI generation.
        const localNotebook = notebooks.find((item) => item.id.startsWith("nb_local_"));
        if (localNotebook) {
          localNotebook.id = "nb_remote_synced";
        }
        return { text: "## 活跃项目与架构决策\n- 修复桌面端后台同步重映射临时笔记本 ID 导致的外键报错问题。" };
      },
    });

    context.notebooks.list = async () => notebooks.map((item) => ({ ...item }));
    context.notebooks.create = async ({ name }) => {
      const nb: PluginNotebook = { id: "nb_local_1", parentId: null, name, memoCount: 0 };
      notebooks.push(nb);
      return { ...nb };
    };
    context.notes.create = async ({ notebookId, title, contentMarkdown, tags }) => {
      if (!notebooks.some((item) => item.id === notebookId)) {
        throw new Error("FOREIGN KEY constraint failed");
      }
      const note: PluginNote = {
        id: `memo_local_${noteSeq++}`,
        notebookId,
        title: title ?? null,
        contentMarkdown: contentMarkdown ?? "",
        tags: tags ?? [],
        revision: 1,
        contentHash: "hash-1",
        updatedAt: "2026-12-22T06:10:00.000Z",
      };
      notes.set(note.id, note);
      return note;
    };

    const result = await runMemorySync(context, { now: () => new Date("2026-12-22T06:08:14.703Z") });
    expect(result.summary.status).toBe("updated");
    expect(result.summary.userUpdated).toBe(true);
    expect(result.summary.memoryUpdated).toBe(true);
    expect(notebooks).toHaveLength(1);
    expect(notes.get(result.summary.memoryNoteId!)?.notebookId).toBe("nb_remote_synced");
  });

  test("openManagedMemoryNote heals a stale remapped memo_local_* ID by falling back to tag lookup", async () => {
    const opened: string[] = [];
    const { context, notebooks, notes } = createMockContext({
      scanImpl: async () => ({
        scannedAt: "2026-12-22T06:20:00.000Z",
        sessions: [],
        skippedCount: 0,
        truncated: false,
        warnings: [],
      }),
    });

    notebooks.push({ id: "nb_remote_1", parentId: null, name: "AI Memory", memoCount: 1 });
    notes.set("memo_remote_user", {
      id: "memo_remote_user",
      notebookId: "nb_remote_1",
      title: "AI User Profile",
      contentMarkdown: "# Profile",
      tags: [USER_NOTE_TAG],
      revision: 1,
      contentHash: "hash-1",
      updatedAt: "2026-12-22T06:18:36.226Z",
    });
    context.ui.openNote = async (noteId) => {
      if (!notes.has(noteId)) throw new Error("Note not found");
      opened.push(noteId);
    };

    await savePluginState(context, {
      userNoteId: "memo_local_stale",
      memoryNoteId: null,
      lastSyncedAt: "2026-12-22T06:18:36.226Z",
      lastRun: null,
    });

    const didOpen = await openManagedMemoryNote(context, "user");
    expect(didOpen).toBe(true);
    expect(opened).toEqual(["memo_remote_user"]);
    const healedState = await loadPluginState(context);
    expect(healedState.userNoteId).toBe("memo_remote_user");
  });

  test("filters enabled sources to host-supported sources for backward compatibility with older desktop hosts", async () => {
    const { context, scanCalls } = createMockContext({
      scanImpl: async () => ({
        scannedAt: "2026-12-27T04:00:00.000Z",
        sessions: [],
        skippedCount: 0,
        truncated: false,
        warnings: [],
      }),
    });

    context.agentSessions!.listSources = async () => [
      { source: "claude-code", available: true, rootPath: "/Users/dev/.claude/projects", sessionCount: 1, latestUpdatedAt: null },
      { source: "codex", available: true, rootPath: "/Users/dev/.codex/sessions", sessionCount: 1, latestUpdatedAt: null },
      { source: "antigravity", available: false, rootPath: null, sessionCount: 0, latestUpdatedAt: null },
    ];

    const result = await runMemorySync(context, { now: () => new Date("2026-12-27T04:00:00.000Z") });
    expect(result.summary.status).toBe("no-new-sessions");
    expect(scanCalls[0]?.sources).toEqual(["claude-code", "codex", "antigravity"]);
    expect(result.summary.warnings.some((warning) => warning.includes("hermes-agent"))).toBe(true);
  });
});
