# EdgeEver AI Memory

[简体中文](README.zh-CN.md)

**Unify your long-term memory across AI tools so switching models or starting a new chat never means starting from scratch.**

EdgeEver AI Memory is an EdgeEver desktop plugin that automatically distills your preferences, project decisions, and lessons from local **Claude Code**, **Codex**, **Antigravity**, **Hermes Agent**, **WorkBuddy**, and **DeepSeek Harness** sessions into editable, synced Markdown notes in EdgeEver—giving you full ownership, revision history, and cross-AI sharing via EdgeEver MCP.

## Why Use It

- **Stop repeating yourself**: Switch models, tools, or chat threads without re-explaining your role, communication style, technical preferences, or active project context.
- **Transparent and yours to own**: Your memory lives as plain Markdown notes in your EdgeEver workspace—easy to inspect, edit, sync across devices, and roll back via revision history instead of being trapped in one vendor's black box.
- **Reusable across AI tools**: Connect any MCP-compatible AI assistant to EdgeEver so every tool benefits from the same up-to-date memory.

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
