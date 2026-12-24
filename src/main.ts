import type { EdgeEverPlugin, PluginContext } from "./edgeever";
import { openManagedMemoryNote, runMemorySync, type SyncMemoryResult } from "./memory-sync";
import { registerMemoryPanel } from "./panel";
import { buildDailyCronExpression, loadPreferences, SETTING_KEYS } from "./settings";

const SYNC_COMMAND_ID = "sync-ai-memory";
const OPEN_PANEL_COMMAND_ID = "open-ai-memory-panel";
const OPEN_USER_NOTE_COMMAND_ID = "open-ai-user-note";
const OPEN_MEMORY_NOTE_COMMAND_ID = "open-ai-memory-note";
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

    const executeSync = async (options?: { rescanWindow?: boolean; throwOnFailure?: boolean }): Promise<SyncMemoryResult> => {
      if (!activeSync) {
        activeSync = runMemorySync(context, { rescanWindow: options?.rescanWindow }).finally(() => {
          activeSync = null;
        });
      }
      const result = await activeSync;
      if (options?.throwOnFailure && result.summary.status === "failed") {
        throw new Error(result.summary.errorMessage ?? "AI 记忆整合失败");
      }
      return result;
    };

    const disposers: Array<() => void> = [
      context.commands.register({
        id: SYNC_COMMAND_ID,
        title: "AI 记忆：立即扫描并整合",
        run: async () => {
          await executeSync({ throwOnFailure: true });
        },
      }),
      context.commands.register({
        id: OPEN_PANEL_COMMAND_ID,
        title: "AI 记忆：打开状态面板",
        run: () => context.ui.panels.open(PANEL_ID),
      }),
      context.commands.register({
        id: OPEN_USER_NOTE_COMMAND_ID,
        title: "AI 记忆：打开用户画像笔记 (USER)",
        run: async () => {
          const opened = await openManagedMemoryNote(context, "user");
          if (!opened) {
            context.ui.showNotice("尚未生成用户画像笔记（USER），请先执行一次扫描整合。");
          }
        },
      }),
      context.commands.register({
        id: OPEN_MEMORY_NOTE_COMMAND_ID,
        title: "AI 记忆：打开长期记忆笔记 (MEMORY)",
        run: async () => {
          const opened = await openManagedMemoryNote(context, "memory");
          if (!opened) {
            context.ui.showNotice("尚未生成长期记忆笔记（MEMORY），请先执行一次扫描整合。");
          }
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
