export type AgentSessionSource =
  | "claude-code"
  | "codex"
  | "antigravity"
  | "hermes-agent"
  | "workbuddy"
  | "deepseek-harness";

export interface AgentSessionSourceStatus {
  source: AgentSessionSource;
  available: boolean;
  rootPath: string | null;
  sessionCount: number;
  latestUpdatedAt: string | null;
}

export interface AgentSessionMessage {
  role: "user" | "assistant";
  text: string;
  timestamp: string | null;
}

export interface AgentSessionRecord {
  source: AgentSessionSource;
  sessionId: string;
  title: string | null;
  workspacePath: string | null;
  startedAt: string | null;
  updatedAt: string;
  messageCount: number;
  truncated: boolean;
  messages: AgentSessionMessage[];
}

export interface AgentSessionScanInput {
  sources?: AgentSessionSource[];
  since?: string;
  maxSessions?: number;
  maxMessagesPerSession?: number;
  maxCharsPerMessage?: number;
  maxTotalChars?: number;
}

export interface AgentSessionScanResult {
  scannedAt: string;
  sessions: AgentSessionRecord[];
  skippedCount: number;
  truncated: boolean;
  warnings: string[];
}

export interface PluginNotebook {
  id: string;
  parentId: string | null;
  name: string;
  memoCount: number;
}

export interface PluginNoteSummary {
  id: string;
  notebookId: string;
  title: string | null;
  tags: string[];
  updatedAt: string;
}

export interface PluginNote extends PluginNoteSummary {
  revision: number;
  contentMarkdown: string;
  contentHash: string;
}

export interface PluginSchedule {
  key: string;
  name: string;
  commandId: string;
  cronExpression: string;
  timezone: string;
  missedRunPolicy: "run-once" | "skip";
  isEnabled: boolean;
  runsOnThisDevice: boolean;
}

export type PluginSettingValue = string | number | boolean;

export interface PluginPanelChrome {
  header?: {
    title?: string;
    description?: string | null;
    actions?: Array<{ id: string; label: string; variant?: "default" | "primary" | "ghost"; disabled?: boolean }>;
  };
  onAction?: (actionId: string) => void | Promise<void>;
}

export interface PluginContext {
  pluginId?: string;
  ai: {
    status(): Promise<{ configured: boolean; modelName?: string }>;
    generate(input: {
      system: string;
      prompt: string;
      maxOutputTokens?: number;
      signal?: AbortSignal;
    }): Promise<{ text: string }>;
  };
  agentSessions?: {
    listSources(): Promise<AgentSessionSourceStatus[]>;
    scan(input?: AgentSessionScanInput): Promise<AgentSessionScanResult>;
  };
  storage: {
    get<T>(key: string): Promise<T | null>;
    set<T>(key: string, value: T): Promise<void>;
    remove(key: string): Promise<void>;
  };
  notebooks: {
    list(): Promise<PluginNotebook[]>;
    create(input: { name: string; parentId?: string | null }): Promise<PluginNotebook>;
  };
  notes: {
    query(input?: {
      notebookId?: string;
      text?: string;
      tags?: string[];
      sort?: "updated-desc" | "created-desc" | "title-asc";
      limit?: number;
      offset?: number;
    }): Promise<{ notes: PluginNoteSummary[]; totalCount: number; nextOffset: number | null }>;
    get(noteId: string): Promise<PluginNote>;
    create(input: {
      notebookId: string;
      title?: string;
      contentMarkdown?: string;
      tags?: string[];
    }): Promise<PluginNote>;
    update(noteId: string, input: {
      title?: string;
      contentMarkdown?: string;
      tags?: string[];
    }): Promise<PluginNote>;
  };
  commands: {
    register(command: {
      id: string;
      title: string;
      listed?: boolean;
      menu?: boolean;
      run(): void | Promise<void>;
    }): () => void;
  };
  schedules?: {
    upsert(input: {
      key: string;
      name: string;
      commandId: string;
      cronExpression: string;
      timezone?: string;
      missedRunPolicy?: "run-once" | "skip";
      isEnabled?: boolean;
    }): Promise<PluginSchedule>;
    list(): Promise<PluginSchedule[]>;
    remove(key: string): Promise<void>;
  };
  settings: {
    get(key: string): Promise<PluginSettingValue | null>;
    set(key: string, value: PluginSettingValue): Promise<void>;
    remove(key: string): Promise<void>;
  };
  events: {
    on(event: "settings.changed", listener: (payload: { key: string }) => void | Promise<void>): () => void;
  };
  ui: {
    showNotice(message: string): void;
    openNote(noteId: string): Promise<void>;
    panels: {
      register(panel: {
        id: string;
        title: string;
        purpose: "workflow" | "dashboard";
        presentation?: "dialog" | "fullscreen" | "workspace";
        mount(
          container: HTMLElement,
          context: { shell: { set(chrome: PluginPanelChrome): void } },
        ): void | (() => void) | Promise<void | (() => void)>;
      }): () => void;
      open(panelId: string): Promise<void>;
    };
  };
}

export interface EdgeEverPlugin {
  activate(context: PluginContext): void | (() => void) | Promise<void | (() => void)>;
  deactivate?(): void | Promise<void>;
}
