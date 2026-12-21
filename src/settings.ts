import type { AgentSessionSource, PluginContext } from "./edgeever";

export const SETTING_KEYS = {
  sourceClaudeCode: "sources.claude-code",
  sourceCodex: "sources.codex",
  sourceAntigravity: "sources.antigravity",
  autoEnabled: "memory.auto-enabled",
  syncTime: "memory.sync-time",
  notebookName: "memory.notebook-name",
  noteTitle: "memory.note-title",
  language: "memory.language",
  maxChars: "memory.max-chars",
  initialLookbackHours: "memory.initial-lookback-hours",
} as const;

export type MemoryLanguage = "zh-CN" | "en";

export interface MemoryPreferences {
  sources: AgentSessionSource[];
  autoEnabled: boolean;
  syncTime: string;
  notebookName: string;
  noteTitle: string;
  language: MemoryLanguage;
  maxChars: number;
  initialLookbackHours: number;
}

export const DEFAULT_PREFERENCES: MemoryPreferences = {
  sources: ["claude-code", "codex", "antigravity"],
  autoEnabled: true,
  syncTime: "23:00",
  notebookName: "AI Memory",
  noteTitle: "AI Long-Term Memory",
  language: "zh-CN",
  maxChars: 4000,
  initialLookbackHours: 24,
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
};

export const normalizeSyncTime = (value: unknown): string => {
  if (typeof value !== "string") return DEFAULT_PREFERENCES.syncTime;
  const match = value.trim().match(/^(\d{2}):00$/);
  if (!match) return DEFAULT_PREFERENCES.syncTime;
  const hour = Number(match[1]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return DEFAULT_PREFERENCES.syncTime;
  return `${String(hour).padStart(2, "0")}:00`;
};

export const buildDailyCronExpression = (syncTime: string): string => {
  const normalized = normalizeSyncTime(syncTime);
  const hour = Number(normalized.slice(0, 2));
  return `0 ${hour} * * *`;
};

export const loadPreferences = async (context: Pick<PluginContext, "settings">): Promise<MemoryPreferences> => {
  const [
    claudeEnabled,
    codexEnabled,
    antigravityEnabled,
    autoEnabled,
    syncTime,
    notebookName,
    noteTitle,
    language,
    maxChars,
    initialLookbackHours,
  ] = await Promise.all([
    context.settings.get(SETTING_KEYS.sourceClaudeCode),
    context.settings.get(SETTING_KEYS.sourceCodex),
    context.settings.get(SETTING_KEYS.sourceAntigravity),
    context.settings.get(SETTING_KEYS.autoEnabled),
    context.settings.get(SETTING_KEYS.syncTime),
    context.settings.get(SETTING_KEYS.notebookName),
    context.settings.get(SETTING_KEYS.noteTitle),
    context.settings.get(SETTING_KEYS.language),
    context.settings.get(SETTING_KEYS.maxChars),
    context.settings.get(SETTING_KEYS.initialLookbackHours),
  ]);

  const sources: AgentSessionSource[] = [];
  if (claudeEnabled !== false) sources.push("claude-code");
  if (codexEnabled !== false) sources.push("codex");
  if (antigravityEnabled !== false) sources.push("antigravity");

  const resolvedLanguage: MemoryLanguage = language === "en" ? "en" : "zh-CN";
  const resolvedNotebook = typeof notebookName === "string" && notebookName.trim()
    ? notebookName.trim()
    : DEFAULT_PREFERENCES.notebookName;
  const resolvedTitle = typeof noteTitle === "string" && noteTitle.trim()
    ? noteTitle.trim()
    : (resolvedLanguage === "zh-CN" ? "AI 长期记忆" : DEFAULT_PREFERENCES.noteTitle);

  return {
    sources,
    autoEnabled: autoEnabled !== false,
    syncTime: normalizeSyncTime(syncTime),
    notebookName: resolvedNotebook,
    noteTitle: resolvedTitle,
    language: resolvedLanguage,
    maxChars: clampNumber(maxChars, DEFAULT_PREFERENCES.maxChars, 1500, 12000),
    initialLookbackHours: clampNumber(initialLookbackHours, DEFAULT_PREFERENCES.initialLookbackHours, 1, 168),
  };
};
