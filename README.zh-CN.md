# EdgeEver AI 记忆（EdgeEver AI Memory）

[English](README.md)

一款面向 EdgeEver 桌面端的插件：每天自动只读扫描本机常见 AI Agent（**Claude Code**、**Codex**、**Antigravity**）的新增会话记录，并将高价值信息持续提纯合并到 EdgeEver 中的**单篇 Markdown 长期记忆笔记**。

## 核心特性

- **本机只读扫描 + 内置脱敏**：通过 EdgeEver 桌面端专用只读桥 `context.agentSessions` 采集（固定目录白名单、符号链接逃逸防护、单文件大小限制及宿主侧密钥脱敏），绝不修改任何第三方 Agent 原始文件。
- **每日增量自动整合**：基于 `context.schedules` 每日定时运行（支持错过补跑 `run-once`），按水位线仅处理上次同步后的新增会话，无新增时自动跳过不耗 Token。
- **单篇滚动长期记忆**：借鉴精选 `MEMORY.md` 思路，按「新增 / 更新 / 精简淘汰」原则合并用户偏好、活跃项目决策、排障经验与待跟进事项，严格控长；每次更新均由 EdgeEver 原生版本历史兜底，随时可回滚。
- **状态面板与手动触发**：在面板中查看本机已检测到的 Agent 与会话数、上次同步状态，一键打开记忆笔记、立即增量整合或重扫最近窗口。

## 运行前提

- 支持 `context.agentSessions`（`agent-sessions:read`）能力的 EdgeEver 桌面客户端。
- 已在 EdgeEver 设置中配置可用 AI 模型或本机 ACP Agent。

## 本地开发与构建

```bash
bun install
bun run check
```

构建后会在仓库根目录生成单文件产物 `main.js` 与 `styles.css`，可直接用于 EdgeEver 插件调试或 GitHub Release 分发。
