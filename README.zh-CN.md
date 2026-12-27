# EdgeEver AI 记忆（EdgeEver AI Memory）

[English](README.md)

**打通各家 AI 的长期记忆，换模型、换工具或新开对话，都不必再从头自我介绍。**

EdgeEver AI 记忆是一款面向 EdgeEver 桌面端的插件：自动将本机 **Claude Code**、**Codex**、**Antigravity**、**Hermes Agent**、**WorkBuddy** 与 **DeepSeek Harness** 对话中的个人偏好、项目决策与踩坑经验沉淀为属于你的 EdgeEver Markdown 笔记——随时可看可改、多端同步、带版本历史，还可通过 EdgeEver MCP 共享给其他 AI 继续使用，让你的 AI 记忆真正属于你自己。

## 你能获得什么

- **不再重复交代背景**：换工具、换模型或新开窗口时，不用反复解释你的角色、沟通习惯、技术偏好与项目现状。
- **透明掌控，拒绝黑盒**：记忆直接存放在你的 EdgeEver 笔记本中，随时翻看、手动修正或按版本历史回退，不再被单一 AI 平台锁死。
- **跨工具共享反哺**：搭配 EdgeEver Remote MCP，任意支持 MCP 的 AI 助手都能读取这份长期记忆，越用越懂你。

## 为什么拆成两篇笔记？

- **用户画像笔记（`USER`，标签 `#ai-memory-user`）**：低频更新，专注记录你的背景角色、沟通偏好、技术/审美倾向与协作规范（独立字数预算，默认 1,500 字）。当天没有新的个人偏好时直接跳过重写（`NO_CHANGES`），避免反复重述导致漂移。
- **长期记忆笔记（`MEMORY`，标签 `#ai-memory`）**：高频滚动更新，记录活跃项目与架构决策、踩坑排障结论和待跟进事项（独立字数预算，默认 4,000 字），再密集的项目活动也不会挤掉个人画像。

## 核心特性

- **本机只读扫描 + 内置脱敏**：通过 EdgeEver 桌面端专用只读桥 `context.agentSessions` 采集（固定目录白名单、符号链接逃逸防护、单文件大小限制及宿主侧密钥脱敏），绝不修改任何第三方 Agent 原始文件。
- **每日增量自动整合**：基于 `context.schedules` 每日定时运行（支持错过补跑 `run-once`），按水位线仅处理上次同步后的新增会话，无新增时自动跳过不耗 Token。
- **安全可回溯**：两篇笔记均原生享受 EdgeEver 多端同步与版本历史兜底，并可通过 EdgeEver Remote MCP 反哺给其他 AI Agent 读取。
- **状态面板与手动触发**：在面板中查看本机已检测到的 Agent 与会话数、上次同步状态，一键打开 `USER` 或 `MEMORY` 笔记、立即增量整合或重扫最近窗口。

## 运行前提

- 支持 `context.agentSessions`（`agent-sessions:read`）能力的 EdgeEver 桌面客户端。
- 已在 EdgeEver 设置中配置可用 AI 模型或本机 ACP Agent。

## 本地开发与构建

```bash
bun install
bun run check
```

构建后会在仓库根目录生成单文件产物 `main.js` 与 `styles.css`，可直接用于 EdgeEver 插件调试或 GitHub Release 分发。
