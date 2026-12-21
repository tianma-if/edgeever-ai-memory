import type { AgentSessionSource, PluginContext, PluginNote } from "./edgeever";
import {
  buildChunkExtractPrompt,
  buildProjectMemoryPrompt,
  buildUserProfilePrompt,
  chunkSessionsForPrompt,
  decorateMemoryMarkdown,
  isNoChangesResponse,
  sanitizeModelMarkdown,
  type MemoryNoteRole,
} from "./prompts";
import { loadPreferences } from "./settings";

export const MEMORY_STATE_STORAGE_KEY = "ai-memory-state-v1";
export const USER_NOTE_TAG = "ai-memory-user";
export const MEMORY_NOTE_TAG = "ai-memory";

export interface MemorySyncRunSummary {
  ranAt: string;
  status: "updated" | "no-changes" | "no-new-sessions" | "failed";
  scannedSessions: number;
  sourcesUsed: AgentSessionSource[];
  userNoteId: string | null;
  userNoteTitle: string | null;
  userUpdated: boolean;
  memoryNoteId: string | null;
  memoryNoteTitle: string | null;
  memoryUpdated: boolean;
  warnings: string[];
  errorMessage?: string;
}

export interface MemoryPluginState {
  userNoteId: string | null;
  memoryNoteId: string | null;
  lastSyncedAt: string | null;
  lastRun: MemorySyncRunSummary | null;
}

const DEFAULT_STATE: MemoryPluginState = {
  userNoteId: null,
  memoryNoteId: null,
  lastSyncedAt: null,
  lastRun: null,
};

export const loadPluginState = async (context: Pick<PluginContext, "storage">): Promise<MemoryPluginState> => {
  const stored = await context.storage.get<Partial<MemoryPluginState>>(MEMORY_STATE_STORAGE_KEY);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_STATE };
  return {
    userNoteId: typeof stored.userNoteId === "string" ? stored.userNoteId : null,
    memoryNoteId: typeof stored.memoryNoteId === "string" ? stored.memoryNoteId : null,
    lastSyncedAt: typeof stored.lastSyncedAt === "string" ? stored.lastSyncedAt : null,
    lastRun: stored.lastRun && typeof stored.lastRun === "object" ? stored.lastRun : null,
  };
};

export const savePluginState = async (
  context: Pick<PluginContext, "storage">,
  state: MemoryPluginState,
): Promise<void> => {
  await context.storage.set(MEMORY_STATE_STORAGE_KEY, state);
};

const ensureTargetNotebook = async (context: PluginContext, notebookName: string): Promise<string> => {
  const notebooks = await context.notebooks.list();
  const normalized = notebookName.trim().toLowerCase();
  const matched = notebooks.find((item) => item.name.trim().toLowerCase() === normalized);
  if (matched) return matched.id;
  const created = await context.notebooks.create({ name: notebookName.trim() });
  return created.id;
};

const resolveExistingNote = async (
  context: PluginContext,
  boundNoteId: string | null,
  notebookId: string,
  noteTitle: string,
  tag: string,
  excludeNoteId?: string | null,
): Promise<PluginNote | null> => {
  if (boundNoteId) {
    try {
      return await context.notes.get(boundNoteId);
    } catch {
      // Bound note may have been deleted; fall through to search by tag/title.
    }
  }
  const byTag = await context.notes.query({
    notebookId,
    tags: [tag],
    sort: "updated-desc",
    limit: 10,
  });
  const candidates = byTag.notes.filter((item) => item.id !== excludeNoteId);
  const matchedSummary = candidates.find((item) => item.title?.trim() === noteTitle.trim()) ?? candidates[0];
  if (!matchedSummary) return null;
  try {
    return await context.notes.get(matchedSummary.id);
  } catch {
    return null;
  }
};

const upsertMemoryNote = async (
  context: PluginContext,
  input: {
    role: MemoryNoteRole;
    existingNote: PluginNote | null;
    notebookId: string;
    title: string;
    tag: string;
    rawModelOutput: string;
    syncedAt: string;
    sources: AgentSessionSource[];
    sessionCount: number;
    language: "zh-CN" | "en";
  },
): Promise<{ note: PluginNote | null; updated: boolean }> => {
  if (isNoChangesResponse(input.rawModelOutput)) {
    return { note: input.existingNote, updated: false };
  }
  const existingMarkdown = input.existingNote?.contentMarkdown ?? "";
  const sanitizedBody = sanitizeModelMarkdown(input.rawModelOutput, existingMarkdown, input.role);
  const finalMarkdown = decorateMemoryMarkdown(sanitizedBody, {
    role: input.role,
    syncedAt: input.syncedAt,
    sources: input.sources,
    sessionCount: input.sessionCount,
    language: input.language,
  });

  if (input.existingNote) {
    const nextTags = input.existingNote.tags.includes(input.tag)
      ? input.existingNote.tags
      : [...input.existingNote.tags, input.tag];
    const updatedNote = await context.notes.update(input.existingNote.id, {
      title: input.title,
      contentMarkdown: finalMarkdown,
      tags: nextTags,
    });
    return { note: updatedNote, updated: true };
  }

  const createdNote = await context.notes.create({
    notebookId: input.notebookId,
    title: input.title,
    contentMarkdown: finalMarkdown,
    tags: [input.tag],
  });
  return { note: createdNote, updated: true };
};

export interface SyncMemoryOptions {
  /** When true, ignores stored watermark and rescans using `initialLookbackHours`. */
  rescanWindow?: boolean;
  now?: () => Date;
}

export interface SyncMemoryResult {
  summary: MemorySyncRunSummary;
  state: MemoryPluginState;
}

export const runMemorySync = async (
  context: PluginContext,
  options: SyncMemoryOptions = {},
): Promise<SyncMemoryResult> => {
  const now = options.now ?? (() => new Date());
  const ranAt = now().toISOString();
  const state = await loadPluginState(context);
  const prefs = await loadPreferences(context);

  const persistFailure = async (message: string): Promise<SyncMemoryResult> => {
    const summary: MemorySyncRunSummary = {
      ranAt,
      status: "failed",
      scannedSessions: 0,
      sourcesUsed: prefs.sources,
      userNoteId: state.userNoteId,
      userNoteTitle: prefs.userNoteTitle,
      userUpdated: false,
      memoryNoteId: state.memoryNoteId,
      memoryNoteTitle: prefs.memoryNoteTitle,
      memoryUpdated: false,
      warnings: [],
      errorMessage: message,
    };
    const nextState: MemoryPluginState = { ...state, lastRun: summary };
    await savePluginState(context, nextState);
    return { summary, state: nextState };
  };

  if (!context.agentSessions) {
    return persistFailure("Local AI agent session scanning requires the EdgeEver desktop app (with agentSessions support).");
  }
  if (prefs.sources.length === 0) {
    return persistFailure("No AI agent sources are enabled in plugin settings.");
  }

  const aiStatus = await context.ai.status();
  if (!aiStatus.configured) {
    return persistFailure("EdgeEver AI is not configured yet. Please configure a model or local ACP agent in Settings.");
  }

  const since = !options.rescanWindow && state.lastSyncedAt
    ? state.lastSyncedAt
    : new Date(now().getTime() - prefs.initialLookbackHours * 60 * 60 * 1000).toISOString();

  let scanResult;
  try {
    scanResult = await context.agentSessions.scan({
      sources: prefs.sources,
      since,
      maxSessions: 60,
      maxMessagesPerSession: 40,
      maxCharsPerMessage: 1800,
      maxTotalChars: 140_000,
    });
  } catch (error) {
    return persistFailure(error instanceof Error ? error.message : String(error));
  }

  if (scanResult.sessions.length === 0) {
    const summary: MemorySyncRunSummary = {
      ranAt,
      status: "no-new-sessions",
      scannedSessions: 0,
      sourcesUsed: prefs.sources,
      userNoteId: state.userNoteId,
      userNoteTitle: prefs.userNoteTitle,
      userUpdated: false,
      memoryNoteId: state.memoryNoteId,
      memoryNoteTitle: prefs.memoryNoteTitle,
      memoryUpdated: false,
      warnings: scanResult.warnings,
    };
    const nextState: MemoryPluginState = {
      ...state,
      lastSyncedAt: scanResult.scannedAt,
      lastRun: summary,
    };
    await savePluginState(context, nextState);
    return { summary, state: nextState };
  }

  try {
    const notebookId = await ensureTargetNotebook(context, prefs.notebookName);
    const existingUserNote = await resolveExistingNote(
      context,
      state.userNoteId,
      notebookId,
      prefs.userNoteTitle,
      USER_NOTE_TAG,
      state.memoryNoteId,
    );
    const existingMemoryNote = await resolveExistingNote(
      context,
      state.memoryNoteId,
      notebookId,
      prefs.memoryNoteTitle,
      MEMORY_NOTE_TAG,
      existingUserNote?.id ?? state.userNoteId,
    );

    const chunks = chunkSessionsForPrompt(scanResult.sessions);
    let observationsText: string;

    if (chunks.length === 1) {
      observationsText = chunks[0]!;
    } else {
      const extractedParts: string[] = [];
      for (const chunk of chunks) {
        const prompt = buildChunkExtractPrompt(chunk, prefs.language);
        const result = await context.ai.generate({
          system: prompt.system,
          prompt: prompt.prompt,
          maxOutputTokens: 1500,
        });
        if (result.text.trim()) extractedParts.push(result.text.trim());
      }
      observationsText = extractedParts.join("\n\n---\n\n");
    }

    const activeSources = [...new Set(scanResult.sessions.map((item) => item.source))];

    // 1. Update USER profile note (low-frequency; skips write completely on NO_CHANGES)
    const userPrompt = buildUserProfilePrompt({
      existingUserProfile: existingUserNote?.contentMarkdown ?? "",
      newObservations: observationsText,
      language: prefs.language,
      maxChars: prefs.userMaxChars,
      syncedAt: scanResult.scannedAt,
      sources: activeSources,
    });
    const userMaxTokens = Math.min(2500, Math.max(800, Math.ceil(prefs.userMaxChars * 0.85)));
    const userGenerated = await context.ai.generate({
      system: userPrompt.system,
      prompt: userPrompt.prompt,
      maxOutputTokens: userMaxTokens,
    });
    const userResult = await upsertMemoryNote(context, {
      role: "user",
      existingNote: existingUserNote,
      notebookId,
      title: prefs.userNoteTitle,
      tag: USER_NOTE_TAG,
      rawModelOutput: userGenerated.text,
      syncedAt: scanResult.scannedAt,
      sources: activeSources,
      sessionCount: scanResult.sessions.length,
      language: prefs.language,
    });

    // 2. Update MEMORY project/experience note (high-frequency; independent budget)
    const memoryPrompt = buildProjectMemoryPrompt({
      existingMemory: existingMemoryNote?.contentMarkdown ?? "",
      newObservations: observationsText,
      language: prefs.language,
      maxChars: prefs.memoryMaxChars,
      syncedAt: scanResult.scannedAt,
      sources: activeSources,
    });
    const memoryMaxTokens = Math.min(4096, Math.max(1200, Math.ceil(prefs.memoryMaxChars * 0.85)));
    const memoryGenerated = await context.ai.generate({
      system: memoryPrompt.system,
      prompt: memoryPrompt.prompt,
      maxOutputTokens: memoryMaxTokens,
    });
    const memoryResult = await upsertMemoryNote(context, {
      role: "memory",
      existingNote: existingMemoryNote,
      notebookId,
      title: prefs.memoryNoteTitle,
      tag: MEMORY_NOTE_TAG,
      rawModelOutput: memoryGenerated.text,
      syncedAt: scanResult.scannedAt,
      sources: activeSources,
      sessionCount: scanResult.sessions.length,
      language: prefs.language,
    });

    const anyUpdated = userResult.updated || memoryResult.updated;
    const summary: MemorySyncRunSummary = {
      ranAt,
      status: anyUpdated ? "updated" : "no-changes",
      scannedSessions: scanResult.sessions.length,
      sourcesUsed: activeSources,
      userNoteId: userResult.note?.id ?? state.userNoteId,
      userNoteTitle: userResult.note?.title ?? prefs.userNoteTitle,
      userUpdated: userResult.updated,
      memoryNoteId: memoryResult.note?.id ?? state.memoryNoteId,
      memoryNoteTitle: memoryResult.note?.title ?? prefs.memoryNoteTitle,
      memoryUpdated: memoryResult.updated,
      warnings: scanResult.warnings,
    };
    const nextState: MemoryPluginState = {
      userNoteId: summary.userNoteId,
      memoryNoteId: summary.memoryNoteId,
      lastSyncedAt: scanResult.scannedAt,
      lastRun: summary,
    };
    await savePluginState(context, nextState);
    return { summary, state: nextState };
  } catch (error) {
    return persistFailure(error instanceof Error ? error.message : String(error));
  }
};
