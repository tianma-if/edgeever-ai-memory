import type { EdgeEverPlugin, PluginContext } from "./edgeever";
import { loadPluginState, runMemorySync, type SyncMemoryResult } from "./memory-sync";
import { registerMemoryPanel } from "./panel";
import { buildDailyCronExpression, loadPreferences, SETTING_KEYS } from "./settings";

const SYNC_COMMAND_ID = "sync-ai-memory";
const OPEN_PANEL_COMMAND_ID = "open-ai-memory-panel";
const OPEN_NOTE_COMMAND_ID = "open-ai-memory-note";
const PANEL_ID = "ai-memory-dashboard";
const DAILY_SCHEDULE_KEY = "daily-ai-memory-sync";

const syncSchedule = async (context: PluginContext): Promise<void> => {
  if (!context.schedules) return;
  const prefs = await loadPreferences(context);
  try {
    await context.schedules.upsert({
      key: DAILY_SCHEDULE_KEY,
      name: prefs.language === "en" ? "Daily AI Memory Consolidation" : "每日 AI 记忆整合",
      commandId: SYNC_COMMAND_ID,
      cronExpression: buildDailyCronExpression(prefs.syncTime),
      missedRunPolicy: "run-once",
      isEnabled: prefs.autoEnabled,
    });
  } catch {
    // Schedules are desktop-only; ignore cleanly on non-desktop hosts.
  }
};

const plugin: EdgeEverPlugin = {
  activate(context) {
    let activeSync: Promise<SyncMemoryResult> | null = null;

    const executeSync = async (options?: { rescanWindow?: boolean; silent?: boolean }): Promise<SyncMemoryResult> => {
      if (activeSync) return activeSync;
      activeSync = runMemorySync(context, { rescanWindow: options?.rescanWindow }).finally(() => {
        activeSync = null;
      });
      const result = await activeSync;
      if (!options?.silent) {
        if (result.summary.status === "updated") {
          context.ui.showNotice(`AI 记忆已更新：共整合 ${result.summary.scannedSessions} 条新会话。`);
        } else if (result.summary.status === "no-new-sessions") {
          context.ui.showNotice("本次扫描未发现新的 AI Agent 会话。");
        } else {
          context.ui.showNotice(`AI 记忆整合失败：${result.summary.errorMessage ?? "未知错误"}`);
        }
      }
      return result;
    };

    const disposers: Array<() => void> = [
      context.commands.register({
        id: SYNC_COMMAND_ID,
        title: "AI 记忆：立即扫描并整合",
        run: async () => {
          await executeSync();
        },
      }),
      context.commands.register({
        id: OPEN_PANEL_COMMAND_ID,
        title: "AI 记忆：打开状态面板",
        run: () => context.ui.panels.open(PANEL_ID),
      }),
      context.commands.register({
        id: OPEN_NOTE_COMMAND_ID,
        title: "AI 记忆：打开长期记忆笔记",
        run: async () => {
          const state = await loadPluginState(context);
          if (!state.memoryNoteId) {
            context.ui.showNotice("尚未生成记忆笔记，请先执行一次扫描整合。");
            return;
          }
          await context.ui.openNote(state.memoryNoteId);
        },
      }),
      registerMemoryPanel(context, {
        panelId: PANEL_ID,
        runSync: (options) => executeSync(options),
        isRunning: () => activeSync !== null,
      }),
      context.events.on("settings.changed", ({ key }) => {
        if (
          key === SETTING_KEYS.autoEnabled
          || key === SETTING_KEYS.syncTime
          || key === SETTING_KEYS.language
        ) {
          void syncSchedule(context);
        }
      }),
    ];

    void syncSchedule(context);

    return () => {
      for (const dispose of disposers) dispose();
    };
  },
};

export default plugin;
