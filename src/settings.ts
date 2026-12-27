import type { AgentSessionSource, PluginContext } from "./edgeever";

export const SETTING_KEYS = {
  sourceClaudeCode: "sources.claude-code",
  sourceCodex: "sources.codex",
  sourceAntigravity: "sources.antigravity",
  sourceHermesAgent: "sources.hermes-agent",
  sourceWorkBuddy: "sources.workbuddy",
  sourceDeepSeekHarness: "sources.deepseek-harness",
  autoEnabled: "memory.auto-enabled",
  syncTime: "memory.sync-time",
  notebookName: "memory.notebook-name",
  userNoteTitle: "user.note-title",
  userMaxChars: "user.max-chars",
  memoryNoteTitle: "memory.note-title",
  memoryMaxChars: "memory.max-chars",
  language: "memory.language",
  initialLookbackHours: "memory.initial-lookback-hours",
} as const;

export type MemoryLanguage = "zh-CN" | "en";

export interface MemoryPreferences {
  sources: AgentSessionSource[];
  autoEnabled: boolean;
  syncTime: string;
  notebookName: string;
  userNoteTitle: string;
  userMaxChars: number;
  memoryNoteTitle: string;
  memoryMaxChars: number;
  language: MemoryLanguage;
  initialLookbackHours: number;
}

export const DEFAULT_PREFERENCES: MemoryPreferences = {
  sources: [
    "claude-code",
    "codex",
    "antigravity",
    "hermes-agent",
    "workbuddy",
    "deepseek-harness",
  ],
  autoEnabled: true,
  syncTime: "23:00",
  notebookName: "AI Memory",
  userNoteTitle: "AI User Profile",
  userMaxChars: 1500,
  memoryNoteTitle: "AI Long-Term Memory",
  memoryMaxChars: 4000,
  language: "zh-CN",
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
    hermesEnabled,
    workbuddyEnabled,
    deepseekHarnessEnabled,
    autoEnabled,
    syncTime,
    notebookName,
    userNoteTitle,
    userMaxChars,
    memoryNoteTitle,
    memoryMaxChars,
    language,
    initialLookbackHours,
  ] = await Promise.all([
    context.settings.get(SETTING_KEYS.sourceClaudeCode),
    context.settings.get(SETTING_KEYS.sourceCodex),
    context.settings.get(SETTING_KEYS.sourceAntigravity),
    context.settings.get(SETTING_KEYS.sourceHermesAgent),
    context.settings.get(SETTING_KEYS.sourceWorkBuddy),
    context.settings.get(SETTING_KEYS.sourceDeepSeekHarness),
    context.settings.get(SETTING_KEYS.autoEnabled),
    context.settings.get(SETTING_KEYS.syncTime),
    context.settings.get(SETTING_KEYS.notebookName),
    context.settings.get(SETTING_KEYS.userNoteTitle),
    context.settings.get(SETTING_KEYS.userMaxChars),
    context.settings.get(SETTING_KEYS.memoryNoteTitle),
    context.settings.get(SETTING_KEYS.memoryMaxChars),
    context.settings.get(SETTING_KEYS.language),
    context.settings.get(SETTING_KEYS.initialLookbackHours),
  ]);

  const sources: AgentSessionSource[] = [];
  if (claudeEnabled !== false) sources.push("claude-code");
  if (codexEnabled !== false) sources.push("codex");
  if (antigravityEnabled !== false) sources.push("antigravity");
  if (hermesEnabled !== false) sources.push("hermes-agent");
  if (workbuddyEnabled !== false) sources.push("workbuddy");
  if (deepseekHarnessEnabled !== false) sources.push("deepseek-harness");

  const resolvedLanguage: MemoryLanguage = language === "en" ? "en" : "zh-CN";
  const resolvedNotebook = typeof notebookName === "string" && notebookName.trim()
    ? notebookName.trim()
    : DEFAULT_PREFERENCES.notebookName;
  const resolvedUserTitle = typeof userNoteTitle === "string" && userNoteTitle.trim()
    ? userNoteTitle.trim()
    : (resolvedLanguage === "zh-CN" ? "AI 用户画像" : DEFAULT_PREFERENCES.userNoteTitle);
  const resolvedMemoryTitle = typeof memoryNoteTitle === "string" && memoryNoteTitle.trim()
    ? memoryNoteTitle.trim()
    : (resolvedLanguage === "zh-CN" ? "AI 长期记忆" : DEFAULT_PREFERENCES.memoryNoteTitle);

  return {
    sources,
    autoEnabled: autoEnabled !== false,
    syncTime: normalizeSyncTime(syncTime),
    notebookName: resolvedNotebook,
    userNoteTitle: resolvedUserTitle,
    userMaxChars: clampNumber(userMaxChars, DEFAULT_PREFERENCES.userMaxChars, 800, 6000),
    memoryNoteTitle: resolvedMemoryTitle,
    memoryMaxChars: clampNumber(memoryMaxChars, DEFAULT_PREFERENCES.memoryMaxChars, 1500, 12000),
    language: resolvedLanguage,
    initialLookbackHours: clampNumber(initialLookbackHours, DEFAULT_PREFERENCES.initialLookbackHours, 1, 168),
  };
};
