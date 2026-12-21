# EdgeEver AI Memory

[简体中文](README.zh-CN.md)

An EdgeEver desktop plugin that scans local AI Agent session histories daily (**Claude Code**, **Codex**, and **Antigravity**) and consolidates durable insights into **one rolling Markdown memory note** inside EdgeEver.

## Features

- **Read-only local scanning**: Uses EdgeEver Desktop's built-in `context.agentSessions` bridge (fixed roots, symlink-escape protection, bounded file sizes, and host-side secret redaction). Never modifies third-party agent files.
- **Incremental daily automation**: Schedules a daily run via `context.schedules` (with `missedRunPolicy: "run-once"`) and tracks the last synced watermark so only new conversations are processed.
- **Single rolling Markdown memory**: Merges new preferences, active project decisions, troubleshooting lessons, and open threads using an Add / Update / Prune strategy within your configured character budget—protected by EdgeEver's native note revision history.
- **Status dashboard**: View detected local agents, session counts, last sync status, and trigger an on-demand incremental sync or lookback rescan.

## Requirements

- EdgeEver Desktop with `context.agentSessions` (`agent-sessions:read`) support.
- Configured AI provider or local ACP agent in EdgeEver Settings.

## Development

```bash
bun install
bun run check
```

Build outputs `main.js` and `styles.css` at the repository root for EdgeEver plugin loading / GitHub Release distribution.
