import type { AgentSessionSourceStatus, PluginContext } from "./edgeever";
import { loadPluginState, openManagedMemoryNote, type MemoryPluginState, type SyncMemoryResult } from "./memory-sync";
import { SOURCE_LABELS } from "./prompts";
import { loadPreferences } from "./settings";

const escapeHtml = (value: string): string => value
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const formatTime = (iso: string | null): string => {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
};

export const registerMemoryPanel = (
  context: PluginContext,
  handlers: {
    panelId: string;
    runSync: (options?: { rescanWindow?: boolean }) => Promise<SyncMemoryResult>;
    isRunning: () => boolean;
  },
): (() => void) => context.ui.panels.register({
  id: handlers.panelId,
  title: "AI Memory",
  purpose: "dashboard",
  presentation: "dialog",
  mount(container, { shell }) {
    let disposed = false;
    let sources: AgentSessionSourceStatus[] = [];
    let sourceError: string | null = null;
    let state: MemoryPluginState | null = null;
    let scheduleInfo = "";
    let userTitle = "AI 用户画像";
    let memoryTitle = "AI 长期记忆";

    const render = () => {
      if (disposed) return;
      const busy = handlers.isRunning();
      shell.set({
        header: {
          title: "EdgeEver AI Memory",
          description: scheduleInfo || "Daily local AI agent session consolidation (USER + MEMORY)",
          actions: [
            { id: "sync-now", label: busy ? "整合中..." : "立即增量整合", variant: "primary" as const, disabled: busy },
          ],
        },
        onAction: async (actionId) => {
          if (actionId === "sync-now") {
            await triggerSync(false);
          }
        },
      });

      const lastRun = state?.lastRun;
      let statusText = "尚未运行过同步";
      if (lastRun) {
        if (lastRun.status === "updated") {
          const updatedTargets = [
            ...(lastRun.userUpdated ? ["USER"] : []),
            ...(lastRun.memoryUpdated ? ["MEMORY"] : []),
          ].join(" + ");
          statusText = `已更新 ${updatedTargets}（整合 ${lastRun.scannedSessions} 条新会话）`;
        } else if (lastRun.status === "no-changes") {
          statusText = `已扫描 ${lastRun.scannedSessions} 条新会话，无值得写入的新增长期记忆`;
        } else if (lastRun.status === "no-new-sessions") {
          statusText = "未发现新增会话，已跳过写入";
        } else {
          statusText = `同步失败：${lastRun.errorMessage ?? "未知错误"}`;
        }
      }

      const sourceRows = sourceError
        ? `<div class="ee-mem-empty">${escapeHtml(sourceError)}</div>`
        : sources.map((item) => `
            <div class="ee-mem-source">
              <div class="ee-mem-source-head">
                <span class="ee-mem-source-name">${escapeHtml(SOURCE_LABELS[item.source])}</span>
                <span class="ee-mem-pill ${item.available ? "is-ready" : ""}">${item.available ? "已检测到" : "未检测到"}</span>
              </div>
              <div class="ee-mem-source-meta">
                <span>会话数：${item.sessionCount}</span>
                <span>最近活跃：${escapeHtml(formatTime(item.latestUpdatedAt))}</span>
              </div>
            </div>
          `).join("");

      container.innerHTML = `
        <div class="ee-mem-panel">
          <section class="ee-mem-card">
            <div class="ee-mem-card-label">最近同步状态</div>
            <div class="ee-mem-status">${escapeHtml(statusText)}</div>
            <div class="ee-mem-meta-row">
              <span>上次同步时间：${escapeHtml(formatTime(state?.lastSyncedAt ?? null))}</span>
              <span>运行时间：${escapeHtml(formatTime(lastRun?.ranAt ?? null))}</span>
            </div>
            <div class="ee-mem-actions">
              <button type="button" class="ee-mem-btn" data-action="open-user" ${!state?.userNoteId || busy ? "disabled" : ""}>打开 USER · ${escapeHtml(userTitle)}</button>
              <button type="button" class="ee-mem-btn" data-action="open-memory" ${!state?.memoryNoteId || busy ? "disabled" : ""}>打开 MEMORY · ${escapeHtml(memoryTitle)}</button>
              <button type="button" class="ee-mem-btn" data-action="rescan" ${busy ? "disabled" : ""}>重新扫描最近窗口</button>
              <button type="button" class="ee-mem-btn" data-action="refresh" ${busy ? "disabled" : ""}>刷新本机检测</button>
            </div>
          </section>
          <section class="ee-mem-card">
            <div class="ee-mem-card-label">本机 AI Agent 会话源（只读）</div>
            <div class="ee-mem-sources">${sourceRows}</div>
          </section>
        </div>
      `;
    };

    const loadData = async () => {
      const [loadedState, prefs] = await Promise.all([
        loadPluginState(context),
        loadPreferences(context),
      ]);
      state = loadedState;
      userTitle = prefs.userNoteTitle;
      memoryTitle = prefs.memoryNoteTitle;
      scheduleInfo = prefs.autoEnabled
        ? `每日 ${prefs.syncTime} 自动整合至「${prefs.notebookName}」（USER + MEMORY 双笔记）`
        : `自动整合已关闭 · 目标笔记本「${prefs.notebookName}」`;

      if (!context.agentSessions) {
        sourceError = "本机 AI Agent 会话扫描仅在 EdgeEver 桌面端可用。";
        sources = [];
      } else {
        try {
          sources = await context.agentSessions.listSources();
          sourceError = null;
        } catch (error) {
          sourceError = error instanceof Error ? error.message : String(error);
          sources = [];
        }
      }
      render();
    };

    const triggerSync = async (rescanWindow: boolean) => {
      render();
      await handlers.runSync({ rescanWindow });
      await loadData();
    };

    const onClick = (event: Event) => {
      const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("button[data-action]");
      if (!button || handlers.isRunning()) return;
      const action = button.dataset.action;
      if (action === "open-user" && state?.userNoteId) {
        void openManagedMemoryNote(context, "user").then((opened) => {
          if (!opened) context.ui.showNotice("尚未找到用户画像笔记（USER），请先执行一次扫描整合。");
          else void loadData();
        });
      } else if (action === "open-memory" && state?.memoryNoteId) {
        void openManagedMemoryNote(context, "memory").then((opened) => {
          if (!opened) context.ui.showNotice("尚未找到长期记忆笔记（MEMORY），请先执行一次扫描整合。");
          else void loadData();
        });
      } else if (action === "rescan") {
        void triggerSync(true);
      } else if (action === "refresh") {
        void loadData();
      }
    };

    container.addEventListener("click", onClick);
    void loadData();

    return () => {
      disposed = true;
      container.removeEventListener("click", onClick);
    };
  },
});
