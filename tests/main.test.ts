import { describe, expect, test } from "bun:test";
import type { AgentSessionScanResult, PluginContext, PluginNote, PluginNotebook } from "../src/edgeever";
import plugin from "../src/main";

type RegisteredCommand = Parameters<PluginContext["commands"]["register"]>[0];

const createActivationFixture = (options: {
  scanImpl: () => Promise<AgentSessionScanResult>;
  generateImpl?: (input: { system: string; prompt: string }) => Promise<{ text: string }>;
}) => {
  const storage = new Map<string, unknown>();
  const settings = new Map<string, string | number | boolean>();
  const notebooks: PluginNotebook[] = [];
  const notes = new Map<string, PluginNote>();
  const commands = new Map<string, RegisteredCommand>();
  const notices: string[] = [];
  let idSeq = 1;

  const context: PluginContext = {
    ai: {
      status: async () => ({ configured: true, modelName: "test-model" }),
      generate: async (input) => {
        if (options.generateImpl) return options.generateImpl(input);
        if (input.system.includes("USER.md")) {
          return {
            text: [
              "## 基本画像与角色",
              "- EdgeEver 维护者与全栈开发者。",
              "",
              "## 沟通与表达偏好",
              "- 偏好中文简洁回复，后台任务默认静默执行不弹窗打扰。",
            ].join("\n"),
          };
        }
        return {
          text: [
            "## 活跃项目与架构决策",
            "- EdgeEver AI 记忆插件定时整合改为静默执行，仅在失败时向定时任务上报错误。",
            "",
            "## 关键经验与排障结论",
            "- 后台定时任务不应调用全局阻塞式 showNotice。",
          ].join("\n"),
        };
      },
    },
    agentSessions: {
      listSources: async () => [],
      scan: async () => options.scanImpl(),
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
      query: async () => ({ notes: [...notes.values()], totalCount: notes.size, nextOffset: null }),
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
          updatedAt: "2026-12-24T15:00:00.000Z",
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
          updatedAt: "2026-12-24T15:01:00.000Z",
        };
        notes.set(noteId, updated);
        return updated;
      },
    },
    commands: {
      register: (command) => {
        commands.set(command.id, command);
        return () => { commands.delete(command.id); };
      },
    },
    schedules: {
      upsert: async (input) => ({
        id: "sched-1",
        key: input.key,
        name: input.name,
        commandId: input.commandId,
        cronExpression: input.cronExpression,
        timezone: input.timezone ?? "UTC",
        missedRunPolicy: input.missedRunPolicy ?? "run-once",
        isEnabled: input.isEnabled ?? true,
        runsOnThisDevice: true,
        nextRunAt: null,
        lastRun: null,
      }),
      list: async () => [],
      remove: async () => {},
    },
    settings: {
      get: async (key) => settings.get(key) ?? null,
      set: async (key, value) => { settings.set(key, value); },
      remove: async (key) => { settings.delete(key); },
    },
    events: { on: () => () => {} },
    ui: {
      showNotice: (message) => { notices.push(message); },
      openNote: async () => {},
      panels: { register: () => () => {}, open: async () => {} },
    },
  };

  const dispose = plugin.activate(context);
  return { commands, notices, dispose };
};

describe("sync-ai-memory command", () => {
  test("runs silently without calling showNotice on updated or no-new-sessions outcomes", async () => {
    let call = 0;
    const { commands, notices, dispose } = createActivationFixture({
      scanImpl: async () => {
        call += 1;
        if (call === 1) {
          return {
            scannedAt: "2026-12-24T15:00:00.000Z",
            sessions: [{
              source: "codex",
              sessionId: "codex-1",
              title: "Silent sync",
              workspacePath: "/Users/dev/edgeever",
              startedAt: "2026-12-24T14:00:00.000Z",
              updatedAt: "2026-12-24T14:30:00.000Z",
              messageCount: 1,
              truncated: false,
              messages: [{ role: "user", text: "Keep background sync silent", timestamp: "2026-12-24T14:00:00.000Z" }],
            }],
            skippedCount: 0,
            truncated: false,
            warnings: [],
          };
        }
        return {
          scannedAt: "2026-12-24T16:00:00.000Z",
          sessions: [],
          skippedCount: 0,
          truncated: false,
          warnings: [],
        };
      },
    });

    const syncCommand = commands.get("sync-ai-memory");
    expect(syncCommand).toBeDefined();

    await syncCommand!.run();
    await syncCommand!.run();
    expect(notices).toEqual([]);

    if (typeof dispose === "function") dispose();
  });

  test("rejects with error instead of calling showNotice when sync fails", async () => {
    const { commands, notices, dispose } = createActivationFixture({
      scanImpl: async () => {
        throw new Error("Local session store unreadable");
      },
    });

    const syncCommand = commands.get("sync-ai-memory");
    await expect(syncCommand!.run()).rejects.toThrow("Local session store unreadable");
    expect(notices).toEqual([]);

    if (typeof dispose === "function") dispose();
  });
});
