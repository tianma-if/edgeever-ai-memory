# EdgeEver AI Memory

[简体中文](README.zh-CN.md)

An EdgeEver desktop plugin that scans local AI Agent session histories daily (**Claude Code**, **Codex**, and **Antigravity**) and maintains **two dedicated Markdown memory notes** inside EdgeEver—inspired by Hermes Agent's `USER.md` + `MEMORY.md` separation.

## Why Two Notes?

- **User Profile (`USER`, tag `#ai-memory-user`)**: Low-frequency, stable profile storing your role, communication style, technical/design tastes, and collaboration rules (independent budget, default 1,500 chars). Skips rewriting completely (`NO_CHANGES`) when no new user traits appear—preventing drift.
- **Long-Term Memory (`MEMORY`, tag `#ai-memory`)**: High-frequency rolling note storing active projects, architecture decisions, debugging lessons, and open threads (independent budget, default 4,000 chars) so heavy project activity never crowds out your personal preferences.

## Features

- **Read-only local scanning**: Uses EdgeEver Desktop's built-in `context.agentSessions` bridge (fixed roots, symlink-escape protection, bounded file sizes, and host-side secret redaction). Never modifies third-party agent files.
- **Incremental daily automation**: Schedules a daily run via `context.schedules` (with `missedRunPolicy: "run-once"`) and tracks the last synced watermark so only new conversations are processed.
- **Revision safety**: Both notes live natively in EdgeEver with full revision history and multi-device sync, and can be read back by any MCP-connected AI agent.
- **Status dashboard**: View detected local agents, session counts, last sync status, open either `USER` or `MEMORY` note in one click, or trigger an on-demand sync / lookback rescan.

## Requirements

- EdgeEver Desktop with `context.agentSessions` (`agent-sessions:read`) support.
- Configured AI provider or local ACP agent in EdgeEver Settings.

## Development

```bash
bun install
bun run check
```

Build outputs `main.js` and `styles.css` at the repository root for EdgeEver plugin loading / GitHub Release distribution.
