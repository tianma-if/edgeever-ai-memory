import type { AgentSessionSource, PluginContext, PluginNote } from "./edgeever";
import {
  buildChunkExtractPrompt,
  buildConsolidationPrompt,
  chunkSessionsForPrompt,
  decorateMemoryMarkdown,
  sanitizeModelMarkdown,
} from "./prompts";
import { loadPreferences } from "./settings";

export const MEMORY_STATE_STORAGE_KEY = "ai-memory-state-v1";
export const MEMORY_NOTE_TAG = "ai-memory";

export interface MemorySyncRunSummary {
  ranAt: string;
  status: "updated" | "no-new-sessions" | "failed";
  scannedSessions: number;
  sourcesUsed: AgentSessionSource[];
  noteId: string | null;
  noteTitle: string | null;
  warnings: string[];
  errorMessage?: string;
}

export interface MemoryPluginState {
  memoryNoteId: string | null;
  lastSyncedAt: string | null;
  lastRun: MemorySyncRunSummary | null;
}

const DEFAULT_STATE: MemoryPluginState = {
  memoryNoteId: null,
  lastSyncedAt: null,
  lastRun: null,
};

export const loadPluginState = async (context: Pick<PluginContext, "storage">): Promise<MemoryPluginState> => {
  const stored = await context.storage.get<Partial<MemoryPluginState>>(MEMORY_STATE_STORAGE_KEY);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_STATE };
  return {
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

const resolveExistingMemoryNote = async (
  context: PluginContext,
  state: MemoryPluginState,
  notebookId: string,
  noteTitle: string,
): Promise<PluginNote | null> => {
  if (state.memoryNoteId) {
    try {
      return await context.notes.get(state.memoryNoteId);
    } catch {
      // Bound note may have been deleted; fall through to search by tag/title.
    }
  }
  const byTag = await context.notes.query({
    notebookId,
    tags: [MEMORY_NOTE_TAG],
    sort: "updated-desc",
    limit: 10,
  });
  const matchedSummary = byTag.notes.find((item) => item.title?.trim() === noteTitle.trim()) ?? byTag.notes[0];
  if (!matchedSummary) return null;
  try {
    return await context.notes.get(matchedSummary.id);
  } catch {
    return null;
  }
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
      noteId: state.memoryNoteId,
      noteTitle: prefs.noteTitle,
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
      noteId: state.memoryNoteId,
      noteTitle: prefs.noteTitle,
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
    const existingNote = await resolveExistingMemoryNote(context, state, notebookId, prefs.noteTitle);
    const existingMarkdown = existingNote?.contentMarkdown ?? "";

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
    const consolidationPrompt = buildConsolidationPrompt({
      existingMemory: existingMarkdown,
      newObservations: observationsText,
      language: prefs.language,
      maxChars: prefs.maxChars,
      syncedAt: scanResult.scannedAt,
      sources: activeSources,
    });

    const maxOutputTokens = Math.min(4096, Math.max(1200, Math.ceil(prefs.maxChars * 0.85)));
    const consolidated = await context.ai.generate({
      system: consolidationPrompt.system,
      prompt: consolidationPrompt.prompt,
      maxOutputTokens,
    });

    const sanitizedBody = sanitizeModelMarkdown(consolidated.text, existingMarkdown);
    const finalMarkdown = decorateMemoryMarkdown(sanitizedBody, {
      syncedAt: scanResult.scannedAt,
      sources: activeSources,
      sessionCount: scanResult.sessions.length,
      language: prefs.language,
    });

    let savedNote: PluginNote;
    if (existingNote) {
      const nextTags = existingNote.tags.includes(MEMORY_NOTE_TAG)
        ? existingNote.tags
        : [...existingNote.tags, MEMORY_NOTE_TAG];
      savedNote = await context.notes.update(existingNote.id, {
        title: prefs.noteTitle,
        contentMarkdown: finalMarkdown,
        tags: nextTags,
      });
    } else {
      savedNote = await context.notes.create({
        notebookId,
        title: prefs.noteTitle,
        contentMarkdown: finalMarkdown,
        tags: [MEMORY_NOTE_TAG],
      });
    }

    const summary: MemorySyncRunSummary = {
      ranAt,
      status: "updated",
      scannedSessions: scanResult.sessions.length,
      sourcesUsed: activeSources,
      noteId: savedNote.id,
      noteTitle: savedNote.title ?? prefs.noteTitle,
      warnings: scanResult.warnings,
    };
    const nextState: MemoryPluginState = {
      memoryNoteId: savedNote.id,
      lastSyncedAt: scanResult.scannedAt,
      lastRun: summary,
    };
    await savePluginState(context, nextState);
    return { summary, state: nextState };
  } catch (error) {
    return persistFailure(error instanceof Error ? error.message : String(error));
  }
};
