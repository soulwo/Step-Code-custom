<h1 align="center">Step Code Custom</h1>

<p align="center">
  <strong>基于官方 Step-Code 持续同步的定制增强版终端编程助手：零功能阉割、实测性能提速、定制逻辑完全隔离。</strong>
</p>

<p align="center">
  <a href="https://github.com/soulwo/Step-Code-custom"><img src="https://img.shields.io/badge/repository-private-24292f?logo=github&logoColor=white" alt="私有仓库"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/version-0.1.9-2563eb" alt="版本 0.1.9"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-339933?logo=node.js&logoColor=white" alt="Node.js 22.19 或更高版本">
  <img src="https://img.shields.io/badge/pnpm-9.15.9-f69220?logo=pnpm&logoColor=white" alt="pnpm 9.15.9">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="MIT 许可"></a>
  <a href="https://github.com/stepfun-ai/Step-Code"><img src="https://img.shields.io/badge/upstream-Step--Code%20e1f1f19-6e56cf" alt="同步上游 Step-Code"></a>
  <a href="https://github.com/soulwo/Step-Code-custom/actions/workflows/ci.yml"><img src="https://github.com/soulwo/Step-Code-custom/actions/workflows/ci.yml/badge.svg?branch=main" alt="主 CI"></a>
  <a href="https://github.com/soulwo/Step-Code-custom/actions/workflows/npm-audit.yml"><img src="https://github.com/soulwo/Step-Code-custom/actions/workflows/npm-audit.yml/badge.svg?branch=main" alt="生产依赖安全审计"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong><br>
  <a href="#与官方上游的区别零功能阉割">与官方区别</a> ·
  <a href="#实测性能对比">性能实测</a> ·
  <a href="#终端展示">终端展示</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#项目架构与隔离设计">架构设计</a> ·
  <a href="#安装与运行">安装运行</a> ·
  <a href="#自定义配置与一键还原">自定义配置</a> ·
  <a href="docs/README.zh-CN.md">中文文档索引</a>
</p>

---

**Step Code Custom** 是基于上游 [stepfun-ai/Step-Code](https://github.com/stepfun-ai/Step-Code) 持续跟踪维护的私有下游版本（当前已完整同步官方 **`0.1.9`** 与最新上游提交 `e1f1f19`，相对上游落后 0 提交）。

它**不删减、不阉割任何官方功能**：完整保留全部 `step` 命令、162 行 `--help` 接口、交互式 TUI、Headless/JSON/RPC/SDK stdio 模式、Plan/Subagent/Goal/Cron 编排、MCP、Skills 与配置格式；在此基础上，通过独立的 `packages/custom` 模块与 18 个薄接入点，解决真实运行中的**流式 CPU 热点、启动网络阻塞、I/O 尖峰、文件截断损坏、Windows 跨平台缺陷与独立 bundle 打包故障**。

> 本仓库由 [soulwo/Step-Code-custom](https://github.com/soulwo/Step-Code-custom) 独立维护，并非上游官方发布页，也不分发上游官方安装器。

---

## 与官方上游的区别（零功能阉割）

全仓 1,355 个源码文件中，所有本地定制均收敛在 `packages/custom`（双入口 9 个文件）与 18 个最小接入点中，**不重写核心 Agent Loop、不删除任何工具或协议能力**，且所有性能策略均可通过 `STEPCODE_CUSTOM_CONFIG` 一键还原为官方原生行为。

| 维度 | 官方上游基线 | Step Code Custom 增强 | 是否影响最终结果 / 可否关闭 |
| --- | --- | --- | --- |
| **定制隔离** | 策略分散在运行时模块 | 收敛在 `packages/custom`（浏览器安全 + Node 专用双入口） | 零功能删减，便于持续合并上游 |
| **流式工具参数解析** | 每个 delta 均全量重跑 JSON 解析 | 中间预览按 `24ms / 128 字符` 节流；结束块仍走官方 `parseFinalToolArguments` | **最终参数逐字节一致**；设 `streamingParseIntervalMs = 0` 立即还原 |
| **模型目录启动刷新** | 每次启动强等 `{base}/v1/models` | 新鲜缓存（默认 5 分钟 TTL）立即放行并后台刷新；失败/离线保留最后一份好缓存 | **可见模型完全一致**；设 `modelCatalogTtlMs = 0` 立即还原 |
| **文件与会话 I/O** | `find_files` 最多 5000 路无界并发 `stat`；会话目录无界并发 | 有界 worker pool：`findStatConcurrency = 32`，`sessionScanConcurrency = 8` | **排序结果逐条一致**；并发上限可自由调大 |
| **状态文件写入** | 直接覆盖写入 | 同目录临时文件 + `fsync` + 原子重命名，保留原文件 POSIX 权限并正确处理 `umask` | 防止异常中断截断 `auth.json` / 会话 JSONL / 外部配置 |
| **独立 Bundle 与跨平台** | ESM/CJS 混用导致独立 bundle 无法启动；Windows 反斜杠绝对 glob 失效 | 修复 Node 22 自包含独立 bundle；修复 Windows 绝对 glob、会话迁移 `basename`、`search_web` 规范凭据路径与跨根会话目录判定 | 独立 bundle 可脱离源码树运行，并通过 CI 实测 |
| **生产依赖安全** | 依赖旧补丁存在已披露公告 | 升级 MCP SDK / `cross-spawn` / `minimatch` / `ws` / `node-forge` / `hono` / `protobufjs 7.6.6` 等补丁版 | 工作区（含 low 级）与 sandbox 独立锁审计均为 **0 漏洞** |

---

## 实测性能对比

以下数据均为 **同机同条件实测**（Windows 11 x64 · Intel Core i5-12400F · 15.8 GB RAM · Node.js v22.19.0 · pnpm 9.15.9 · 上游 `e1f1f19`，2026-12-14 安全补丁后复测稳定），并全部完成输出一致性校验。原始样本与复现步骤见 [性能验证与实测报告（中文）](docs/performance.zh-CN.md)。

<p align="center">
  <img src="docs/assets/performance-benchmark.zh-CN.svg" alt="Step Code Custom 0.1.9 中文同机实测性能对比图" width="1000">
</p>

| 实测项目 | 官方基线表现 | Step Code Custom 表现 | 实测收益与一致性结论 |
| --- | ---: | ---: | --- |
| **流式工具参数解析（135 KB / 997 delta，2s 速率）** | 1,888.8 ms（997 次） | **159.0 ms**（84 次） | **CPU 降低 91.6%（快 11.9×）**，最终参数逐字节一致 |
| **流式工具参数解析（300 KB / 1,995 delta，4s 速率）** | 9,169.4 ms（1,995 次） | **746.8 ms**（167 次） | **CPU 降低 91.9%（快 12.3×）**，消除大文件写入卡顿 |
| **模型目录热启动（模拟 800 ms 慢网，5 轮中位数）** | 862.7 ms（每次阻塞） | **20.3 ms**（5/5 命中） | **少等 842.4 ms（快 42.5×）**，后台异步刷新，模型一致 |
| **`find_files` 3,000 文件元数据 `stat`** | 峰值并发 3,000（20.1 ms） | 峰值并发 **32**（24.1 ms） | **瞬时并发尖峰压降 98.9%**，本地 SSD 耗时相近，3,000 条排序一致 |
| **真实 `--version` 启动（5 轮中位数）** | 官方 `0.1.9` `step.exe`：923.8 ms | Node 独立 bundle：**656.9 ms** | 独立 bundle **快 28.9%**（注：官方为 131 MB Bun 单文件二进制，运行时不同） |
| **真实 RPC `get_state` 启动（2 预热 + 5 轮中位数）** | 未打包 `apps/cli`：3,210.2 ms | Node 独立 bundle：**1,177.4 ms** | 独立 bundle **快 2.73×**，且大幅降低尾延迟波动 |

---

## 终端展示

<p align="center">
  <img src="docs/assets/terminal-demo.zh-CN.svg" alt="Step Code Custom 0.1.9 中文真实终端输出参考" width="1000">
</p>

终端图基于 `0.1.9` 独立 bundle 的真实 `--version`、`config check` 与 `--help` 输出制作（完整 162 行帮助经实测与官方 `0.1.9` 二进制逐字一致）。在源码目录运行 `pnpm step --help` 可查看全部命令与选项。

---

## 核心能力

- **完整编码工作流**：在交互式 TUI 中阅读、编辑、运行命令与测试，或通过 `step -p` / `--mode json` / `--mode rpc` / `--sdk-stdio` 接入脚本与外部宿主。
- **原生摘要压缩与证据留存（0.1.9）**：默认采用原生摘要压缩（`contextProjection = "off"`，CLM 按需开启）与 UTF-8 字节估算，保留用户原话、确定性证据账本与防重复框架，支持按全局或单模型比例触发压缩并保护小窗口响应空间。
- **工具参数安全与防死循环（0.1.9）**：拒绝未完成的流式工具参数（防止输出截断导致半截文件落盘），输出达上限无有效答案时显式失败，自动检测并拦截重复相同工具调用循环。
- **配置 Schema 与校验（0.1.9）**：随构建内置 `config.toml` / `models.json` JSON Schema，支持 `step config schema`、`step config init` 与 `step config check`。
- **无凭据 Web 搜索回退（0.1.9）**：`search_web` 优先使用规范路径 `~/.stepcode/auth.json` 的 Step 凭据，在无凭据或额度耗尽时自动回退至免费搜索源（可通过 `[search] provider` 指定或关闭）。
- **子代理模型路由、后台生命周期与排队**：支持按任务指定子代理 `model` 与短标签，内置 `models` 工具、`/ps`、`/subagents`、会话级定时任务 `/cron`、持续目标 `/goal`、多代理 `/ultracode` 以及 Step 服务端请求排队。
- **缓存友好的实时上下文**：系统提示不固化 Git 分支、未提交文件数与动态日期，变化时通过隐藏运行时上下文注入，保持提示词缓存前缀稳定。
- **扩展与迁移生态**：支持 MCP 服务器、Agent Skills（连续展开前缀 `/skill:`）、插件、StepPage 发布，以及 Claude Code / Codex MCP 配置导入与 `CLAUDE.md` 直接复用。

---

## 项目架构与隔离设计

<p align="center">
  <img src="docs/assets/project-architecture.zh-CN.svg" alt="Step Code Custom 中文分层架构与独立定制层" width="1000">
</p>

上游主链路保持 `apps/cli → packages/coding-agent → packages/agent-core → packages/providers` 及共享基础包（`tui`、`config`、`contracts`、`telemetry`、`lark-adapter`）的清晰单向依赖；所有本地增强均封装在 `packages/custom` 中，通过 `check:layer-direction`、`check:browser-smoke` 与 `check:workspace-registry` 在 CI 中强制守卫边界。详见[定制指南（中文）](docs/customization.zh-CN.md)。

---

## 安装与运行

本私有仓库通过源码构建运行，环境要求：**Git**、**Node.js >= 22.19.0**、**pnpm 9.15.9**。

```bash
git clone https://github.com/soulwo/Step-Code-custom.git
cd Step-Code-custom
corepack enable
pnpm install --ignore-scripts
pnpm run build:offline
```

> 离线构建使用仓库内置模型数据，稳定且可复现；如需联网刷新最新模型清单，改用 `pnpm run build`。

### 三种运行入口对照

| 使用场景 | 命令 | 说明 |
| --- | --- | --- |
| **源码目录开发运行** | `pnpm step` / `pnpm step --help` | 经 `tsx` 直接执行源码，适合改代码调试 |
| **独立自包含 Bundle（推荐日常）** | `node packages/coding-agent/dist/bundle/step.js` | 启动最快（RPC 约 1.18s），可整体复制到源码树外独立运行 |
| **已加入 PATH 的安装版** | `step` | 仅当自行链接全局命令后使用，不会自动指向当前源码目录 |

### 登录 Step Provider

默认内置 **Step（StepFun）** provider，四种入口仅区分区域与计费方式：

| 入口 | 鉴权方式 | 计费 |
| --- | --- | --- |
| Step Plan（国内，[platform.stepfun.com](https://platform.stepfun.com/step-plan)） | 浏览器 OAuth，自动刷新 | Mini / Plus / Pro / Max 订阅额度 |
| Step Plan Oversea（海外，[platform.stepfun.ai](https://platform.stepfun.ai/step-plan)） | 浏览器 OAuth，自动刷新 | Mini / Plus / Pro / Max 订阅额度 |
| Step Platform（国内） | [platform.stepfun.com/interface-key](https://platform.stepfun.com/interface-key) API Key | 按量计费 |
| Step Platform Oversea（海外） | [platform.stepfun.ai/interface-key](https://platform.stepfun.ai/interface-key) API Key | 按量计费 |

运行 `/login` 或 `step login` 登录，也可通过 `STEP_API_KEY` 或 `--api-key` 传入密钥。凭据安全原子写入 `~/.stepcode/auth.json`，`/logout` 清除，`/status` 与 `step login status --json` 查看状态。

### 常用上手命令与快捷键

```bash
step                                         # 进入交互式 TUI
step -p "检查当前项目的架构与测试结构"         # 无界面单次执行并退出
step -p "ultracode: 审查 API 变更并补齐测试"   # 单轮多代理工作流（/ultraloop 等价）
step -c                                      # 继续最近一次会话
step -r                                      # 选择历史会话恢复
step config check                            # 校验 config.toml / models.json
step config schema config                    # 输出编辑器 JSON Schema
```

| 快捷键 | 作用 | 快捷键 | 作用 |
| --- | --- | --- | --- |
| `Enter` | 发送消息（流式时排队） | `Shift+Enter` / `Ctrl+J` | 换行 |
| `@` | 引用项目文件 | `!命令` | 执行 Shell 命令并交给模型 |
| `Shift+Tab` | 切换权限档位（Ask / Approve / Full Access） | `Ctrl+O` / `Esc` | 折叠工具输出 / 中断任务 |

---

## 自定义配置与一键还原

所有本地性能与可靠性参数统一通过 `STEPCODE_CUSTOM_CONFIG` 指向的 JSON 文件控制（不设置则使用内置默认值；非法值会在启动时明确报错）：

```json
{
  "streamingParseIntervalMs": 24,
  "streamingParseMinChars": 128,
  "findStatConcurrency": 32,
  "sessionScanConcurrency": 8,
  "modelCatalogTtlMs": 300000,
  "suppressedWarningPatterns": ["SQLite"]
}
```

- **一键还原上游原生策略**：将 `streamingParseIntervalMs` 和 `modelCatalogTtlMs` 设为 `0` 即可立即切回上游逐块解析与每次启动阻塞刷新，无需重新编译。
- **自适应上下文配置**（`~/.stepcode/config.toml`）：

```toml
[compaction]
contextProjection = "off"   # 默认原生摘要压缩；按需改 "clm-v1" 启用 CLM
triggerRatio = 0.90         # 0.50 ~ 0.95，支持按模型覆盖

[compaction.modelTriggerRatios]
"step/step-5-preview" = 0.85

[search]
provider = "auto"           # auto | step | exa | firecrawl | parallel | tavily | tinyfish | off
```

完整字段说明见 [定制指南（中文）](docs/customization.zh-CN.md)、[自适应上下文管理](docs/context-management.md) 与 [Step 配置文件参考](docs/step-configuration.md)。

---

## 上游同步、验证与安全

- **上游同步**：`origin` 跟踪 `stepfun-ai/Step-Code`，`custom` 指向私有仓库 `soulwo/Step-Code-custom`。完整合并步骤、冲突清单与回退分支规范见 [上游同步指南](docs/upstream-sync.md)。
- **最新验证状态（2026-12-14 核验）**：
  - 当前版本 **`0.1.9`**（完整同步公开上游 `origin/main` `e1f1f19`，落后 0 提交；官方已发布 `0.2.0` 二进制包，其新增代码如离线会话导入尚未同步至公开 `main`，本仓库坚持不虚标版本号，待公开源码同步后立即合入升级）。
  - 主 CI 全绿通过：`coding-agent` **5,909**、`apps/cli` **769**、`agent-core` **593**、`providers` **532**、`lark-adapter` **43**、`scripts` **37**、`telemetry` **15**、`config` **12**、`custom` **6**、`contracts` **5**、`tui` 全通过，独立 bundle smoke 与 Ubuntu 24.04 Linux sandbox 三项隔离断言全通过。
  - 2026-12-14 已将 `protobufjs` 升级至 `7.6.6`（`52665d5`），工作区生产依赖审计（含 `low` 级）与 sandbox 独立锁审计均为 **0 漏洞**，云端 `npm audit` 全绿。
  - 详细验证记录、云端运行链接与平台未覆盖边界见 [验证证据（中文）](docs/verification.zh-CN.md) 与 [0.1.9 同步说明](docs/release-0.1.9.md)。

---

## 文档索引

- [中文文档总目录](docs/README.zh-CN.md)（[English Docs](docs/README.md)） · [定制指南（中文）](docs/customization.zh-CN.md) · [定制包契约](packages/custom/README.md)
- [性能验证与实测报告（中文）](docs/performance.zh-CN.md) · [验证证据（中文）](docs/verification.zh-CN.md) · [0.1.9 同步说明](docs/release-0.1.9.md) · [0.1.7 同步说明](docs/release-0.1.7.md)
- [自适应上下文管理](docs/context-management.md) · [Step 配置文件参考](docs/step-configuration.md) · [上游同步指南](docs/upstream-sync.md)
- [故障排查](docs/troubleshooting.md) · [开发指南](docs/development.md) · [测试指南](docs/testing.md) · [贡献指南](contribute.md) · [安全政策](SECURITY.md)

## 许可

本项目以 MIT 许可发布，详见 [LICENSE](LICENSE)。
