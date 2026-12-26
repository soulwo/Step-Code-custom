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
  <a href="https://github.com/stepfun-ai/Step-Code"><img src="https://img.shields.io/badge/upstream-Step--Code%20ed1d6c0-6e56cf" alt="同步上游 Step-Code"></a>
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

**Step Code Custom** 是基于上游 [stepfun-ai/Step-Code](https://github.com/stepfun-ai/Step-Code) 持续跟踪维护的私有下游版本（已完整同步至公开上游 `origin/main` `ed1d6c0`，2026-12-22 PR #404，相对公开上游 **落后 0 提交**；下游版本号诚实保持 **`0.1.9`**）。

它**不删减、不阉割任何官方功能**：完整保留全部 `step` 命令、163 行 `--help` 接口（含 `--mode acp` 与 `--toolsearch-mode`）、交互式 TUI、Headless/JSON/RPC/ACP/SDK stdio 模式、`apply_patch`、`/undo`、Plan/Subagent/Goal/Cron 编排、MCP、Skills 与配置格式；在此基础上，通过独立的 `packages/custom` 模块解决真实运行中的**流式 CPU 热点、启动网络阻塞、I/O 尖峰、文件截断损坏、Windows 跨平台/打包故障与独立 bundle 体积冗余**。

> 本仓库由 [soulwo/Step-Code-custom](https://github.com/soulwo/Step-Code-custom) 独立维护，并非上游官方发布页，也不分发上游官方安装器。

---

## 与官方上游的区别（零功能阉割）

全仓 `2,015` 个受管文件（`1,712` 个代码文件：非测试源码 `894` + 测试 `818`；TypeScript 文件 `1,643`）中，本地定制策略完全收敛在 `packages/custom`（双入口 `9` 个源码文件），被外部 `18` 个文件引用（`10` 个运行时源码、`1` 个测试、`7` 个工程配置），配合 `9` 个上游定点修复与构建协同文件（按上游运行时/构建改造计共 `19` 个文件，`packages/agent-core` 核心循环零改动），且每一项策略均可经 `STEPCODE_CUSTOM_CONFIG` 设 `=0` 一键还原为官方原生行为。

| 维度 | 官方上游基线 | Step Code Custom 增强 | 是否影响最终结果 / 可否关闭 |
| --- | --- | --- | --- |
| **定制隔离** | 策略分散在运行时模块 | 收敛在 `packages/custom`（浏览器安全 + Node 专用双入口） | 零功能删减，便于持续合并上游 |
| **流式工具参数解析** | 每个 delta 均全量重跑 JSON 解析 | 单次采样节流（`24ms / 128 字符`）并跳过已初始化重复空增量；结束块仍走官方 `parseFinalToolArguments` | **最终参数逐字节一致**；设 `streamingParseIntervalMs = 0` 立即还原 |
| **模型目录启动刷新** | 每次启动强等 `{base}/v1/models` | 新鲜缓存（默认 5 分钟 TTL）立即放行并后台刷新；失败/离线保留最后一份好缓存 | **可见模型完全一致**；设 `modelCatalogTtlMs = 0` 立即还原 |
| **文件与会话 I/O** | `find_files` 最多 5000 路无界并发 `stat`；`listStepSessionRoot` 与 `createStepSessionListCache` 无界并发 | 有界 worker pool（`findStatConcurrency = 32`，`sessionScanConcurrency = 8`）与空/单元素零分配快路径 | **排序结果逐条一致**；任意一项设 `0` 立即恢复无界 `Promise.all` |
| **状态文件写入** | 直接覆盖写入 | 同目录临时文件 + `fsync` + 原子重命名，保留原文件 POSIX 权限并正确处理 `umask` | 防止异常中断截断 `auth.json` / 会话 JSONL / 外部配置 |
| **独立 Bundle 与跨平台** | Windows 直接运行打包脚本缺 `npm_execpath` 报错；复制冗余 `examples/**/node_modules` | 修复 Windows 跨入口 `npm` 调用与 `__dirname` 冲突，打包剔除 `examples/**/node_modules`（`256 文件 / 17.475 MiB`，`-62.8%` 文件），修复 Windows 绝对 glob 与 `getStepAuthPath` | 独立 bundle 可脱离源码树独立运行 |
| **生产依赖安全** | 传递依赖存在已披露安全公告 | 升级 `axios`（`1.23.0`）、`semver`（`7.8.6`）、`hono`（`4.13.28`）、MCP SDK、`cross-spawn`、`minimatch`、`ws`、`node-forge`、`protobufjs`（`7.6.6`） | 工作区（含 `low` 级）与 sandbox 独立锁审计均为 **0 漏洞** |

---

## 实测性能对比

以下数据均为 **2026-12-26 同机同条件实测**（Windows 11 x64 · Intel Core i5-12400F · 15.8 GB RAM · Node.js `v22.19.0` · pnpm `9.15.9` · 提交 `91d07f9` / 上游 `ed1d6c0`，经 `node scripts/bench-custom.mjs --json` 采集），且全部输出一致性断言通过（`parityVerified: true`）。原始样本与复现步骤见 [性能验证与实测报告（中文）](docs/performance.zh-CN.md)。

<p align="center">
  <img src="docs/assets/performance-benchmark.zh-CN.svg" alt="Step Code Custom 0.1.9 中文同机实测性能对比图" width="1000">
</p>

| 实测项目 | 官方基线（`=0` 回退） | Step Code Custom 表现 | 实测收益与一致性结论 |
| --- | ---: | ---: | --- |
| **流式工具参数解析（135 KB / 995 delta，2ms 节拍）** | 1,527.67 ms（995 次） | **162.23 ms**（65 次） | **CPU 降低 89.4%（快 9.4×）**，突发流 `0.49 ms`，最终参数一致 |
| **流式工具参数解析（300 KB / 1,983 delta，2ms 节拍）** | 8,062.56 ms（1,983 次） | **608.06 ms**（128 次） | **CPU 降低 92.5%（快 13.3×）**，突发流 `0.71 ms`，消除卡顿 |
| **模型目录热启动（模拟 800 ms 慢网，5 轮中位数）** | 871.47 ms（每次阻塞） | **31.68 ms**（5/5 命中） | **少等 839.79 ms（快 27.5×）**，后台异步刷新，模型一致 |
| **`find_files` 3,000 文件元数据 `stat`** | 峰值并发 3,000（21.43 ms） | 峰值并发 **32**（22.48 ms） | **瞬时并发尖峰压降 98.9%**，本地 SSD 耗时相近，3,000 条排序一致 |
| **`createStepSessionListCache`（120 目录 / 480 会话）** | 无界冷扫描 99.47 ms | 热缓存命中 **8.89 ms** | **提速 11.3×**（有界冷扫描 `100.90 ms`），条目一致 |
| **独立 Bundle 打包体积（`dist/bundle`）** | 688 文件 / 20.435 MiB（`e1f1f19` 基线） | **256 文件 / 17.475 MiB** | **文件数 -62.8% / 总体积 -14.5%**（`examples/` 缩减 **-84.7%**） |
| **仓外独立 Bundle `--version` 与 RPC `get_state`** | `e1f1f19` JS `10.204 MiB`（`681.83 ms`） | **761.17 ms**（`--version`） / **1,492.72 ms**（RPC） | 仓内 `profile:rpc --bundle` `1,555.1 ms`（注：上游 `ed1d6c0` 新增 `@google/genai`、ACP、ToolSearch 使 JS 增至 `12.366 MiB`） |

---

## 终端展示

<p align="center">
  <img src="docs/assets/terminal-demo.zh-CN.svg" alt="Step Code Custom 0.1.9 中文真实终端输出参考" width="1000">
</p>

终端图基于 `0.1.9` 独立 bundle 的真实 `--version`、`config check` 与 163 行 `--help` 输出（含 `--mode acp` 与 `--toolsearch-mode`）制作。在源码目录运行 `pnpm step --help` 可查看全部命令与选项。

---

## 核心能力

- **完整编码工作流与 ACP 双角色支持**：在交互式 TUI 中使用 `edit_file` / `write_file` / `apply_patch`（`edit-match`）编辑并运行测试，或通过 `step -p`、`--mode json`、`--mode rpc`、`--mode acp`（ndjson stdio ACP v1 服务端 + `[acp_agents]` 外部子代理客户端）及 `--sdk-stdio` 接入外部编排器。
- **延迟工具加载（`ToolSearch`）**：支持 `--toolsearch-mode off|auto|local|native`（`LocalToolSearch` / `DeferredToolCall` 与原生工具搜索），避免大型 MCP 目录污染初始提示词缓存前缀。
- **提示词与文件撤销（`/undo`）**：支持交互式按轮次从活动分支回退用户输入（可选“仅对话”或“对话及工作区文件”），基于只读白名单校验防止半截回滚并自动暂停活动 Goal。
- **原生摘要压缩与证据留存**：默认采用原生摘要压缩（`contextProjection = "off"`，CLM 按需开启）与 UTF-8 字节估算，保留用户原话、确定性证据账本与防重复框架，支持全局或单模型比例触发。
- **工具参数安全、循环拦截与配置 Schema**：拒绝未完成流式工具参数（`argumentsError`），拦截重复工具/推理死循环，内置 `config.toml` / `models.json` JSON Schema（`step config schema` / `step config check`），并支持无凭据 Web 搜索自动回退（`[search] provider = "auto"`）。
- **子代理路由、共享 MCP 与 StepPage**：按任务路由子代理模型、`models` 工具、`/ps` / `/subagents` / `/cron` / `/goal` / `/ultracode`、进程内共享 MCP 连接池与 StepPage 静态页发布。

---

## 项目架构与隔离设计

<p align="center">
  <img src="docs/assets/project-architecture.zh-CN.svg" alt="Step Code Custom 中文分层架构与独立定制层" width="1000">
</p>

上游主链路保持 `apps/cli → packages/coding-agent → packages/agent-core → packages/providers` 及共享基础包（`tui`、`config`、`contracts`、`telemetry`、`lark-adapter`）的清晰单向依赖；所有本地增强均封装在 `packages/custom` 中，通过 `check:layer-direction`、`check:browser-smoke`、`check:node-mode-selector`、`check:public-boundary` 与 `check:workspace-registry` 在 CI 中强制守卫边界。详见[定制指南（中文）](docs/customization.zh-CN.md)。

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
| **独立自包含 Bundle（推荐日常）** | `node packages/coding-agent/dist/bundle/step.js` | 自包含 Node 22 ESM bundle（RPC 约 1.56s），可整体复制到源码树外独立运行 |
| **已加入 PATH 的安装版** | `step` | 仅当自行链接全局命令后使用，不会自动指向当前源码目录 |

### 登录 Step Provider

默认内置 **Step（StepFun）** provider，四种入口仅区分区域与计费方式：

| 入口 | 鉴权方式 | 计费 |
| --- | --- | --- |
| Step Plan（国内，[platform.stepfun.com](https://platform.stepfun.com/step-plan)） | 浏览器 OAuth，自动刷新 | Mini / Plus / Pro / Max 订阅额度 |
| Step Plan Oversea（海外，[platform.stepfun.ai](https://platform.stepfun.ai/step-plan)） | 浏览器 OAuth，自动刷新 | Mini / Plus / Pro / Max 订阅额度 |
| Step Platform（国内） | [platform.stepfun.com/interface-key](https://platform.stepfun.com/interface-key) API Key | 按量计费 |
| Step Platform Oversea（海外） | [platform.stepfun.ai/interface-key](https://platform.stepfun.ai/interface-key) API Key | 按量计费 |

运行 `/login` 或 `step login` 登录，也可通过 `STEP_API_KEY` 或 `--api-key` 传入密钥。凭据安全原子写入 `~/.stepcode/auth.json`，`/logout` 或 `step logout` 清除，`/status` 与 `step login status --json` 查看状态。

### 常用上手命令与快捷键

```bash
step                                         # 进入交互式 TUI
step -p "检查当前项目的架构与测试结构"         # 无界面单次执行并退出
step --mode acp                              # 作为 ACP v1 stdio 服务端运行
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

- **统一 `=0` 一键还原上游原生策略**：将 `streamingParseIntervalMs`、`modelCatalogTtlMs`、`findStatConcurrency` 或 `sessionScanConcurrency` 任意一项设为 `0`，即可无需重编译立即切回上游逐块解析、启动阻塞刷新或无界 `Promise.all` 扫描。
- **自适应上下文、工具搜索与搜索配置**（`~/.stepcode/config.toml`）：

```toml
[compaction]
contextProjection = "off"   # 默认原生摘要压缩；按需改 "clm-v1" 启用 CLM
triggerRatio = 0.90         # 0.50 ~ 0.95，支持按模型覆盖

[compaction.modelTriggerRatios]
"step/step-5-preview" = 0.85

[tools]
tool_search_mode = "off"    # off | auto | local | native

[search]
provider = "auto"           # auto | step | exa | firecrawl | parallel | tavily | tinyfish | off
```

完整字段说明见 [定制指南（中文）](docs/customization.zh-CN.md)、[自适应上下文管理](docs/context-management.md) 与 [Step 配置文件参考](docs/step-configuration.md)。

---

## 上游同步、验证与安全

- **上游同步**：`origin` 跟踪 `stepfun-ai/Step-Code`，`custom` 指向私有仓库 `soulwo/Step-Code-custom`。完整合并步骤、冲突清单与回退分支（`backup/pre-sync-audit-20261226`）规范见 [上游同步指南](docs/upstream-sync.md)。
- **最新核验状态（2026-12-26）**：
  - 当前版本 **`0.1.9`**（`package.json` 与 `STEPCODE_FALLBACK_VERSION` 一致），已完整同步公开上游 `origin/main` `ed1d6c0`（2026-12-22 PR #404，落后 0 提交；公开 `origin/main` 源码版本号仍为 `0.1.0`）。官方发布频道 `0.3.0`（`2026-12-22T08:49:44.721Z`，Windows x64 SHA256 `f69a519361b94e8e326d75d6761030e96efcb6147ca434707f1c0eb9c9919fa`）仍含尚未同步至公开分支的内容（如 `docs/session-import.md`、15 份文档差异及包内指向内部 GitLab 仓库地址的元数据），本仓库坚持不虚标版本号，待公开源码同步后再升级。
  - **依赖安全漏洞清零（2026-12-26）**：针对 `2026-12-16`（Run `49707647775`）至 `2026-12-25`（Run `51804823059`）期间云端 `npm audit` 失败的问题，已完成 `axios`（`1.20.0 → 1.23.0`）、`semver`（`7.8.0 → 7.8.6`）与 `hono`（`4.13.23 → 4.13.28`）安全修复；工作区（含新合入的 `@google/genai@2.32.0`、`@agentclientprotocol/sdk@1.4.0` 与 `low` 级）以及 sandbox 独立锁审计均已归 **0 漏洞**。
  - **本地全量验证已通过（2026-12-26）**：`build:offline`、直接运行 `node scripts/build-coding-agent-bundle.mjs`、`pnpm run check`（Biome + `tsgo` + 21+ 项守卫）、`node scripts/check-docs-and-svgs.mjs`（0 断链/错图）、`@step-harness/custom`（`8/8` + 1 Win32 skip）、`step-session-wrapper`（`13/13`）、`bench-custom.mjs` 同机对照与仓外独立 bundle `--version`/RPC `get_state` 均通过。推送后实时云端 CI 与 `npm audit` 结果见仓库 Actions 页面与首页徽章。
  - 历史云端全量运行记录（如 2026-12-14 `49198764447`）与平台边界说明见 [验证证据（中文）](docs/verification.zh-CN.md) 与 [0.1.9 同步说明](docs/release-0.1.9.md)。

---

## 文档索引

- [中文文档总目录](docs/README.zh-CN.md)（[English Docs](docs/README.md)） · [定制指南（中文）](docs/customization.zh-CN.md) · [定制包契约](packages/custom/README.md)
- [性能验证与实测报告（中文）](docs/performance.zh-CN.md) · [验证证据（中文）](docs/verification.zh-CN.md) · [0.1.9 同步说明](docs/release-0.1.9.md) · [0.1.7 同步说明](docs/release-0.1.7.md)
- [ACP 支持](docs/acp.md) · [提示词撤销（`/undo`）](docs/prompt-undo.md) · [自适应上下文管理](docs/context-management.md) · [Step 配置文件参考](docs/step-configuration.md) · [上游同步指南](docs/upstream-sync.md)
- [故障排查](docs/troubleshooting.md) · [开发指南](docs/development.md) · [测试指南](docs/testing.md) · [贡献指南](contribute.md) · [安全政策](SECURITY.md)

## 许可

本项目以 MIT 许可发布，详见 [LICENSE](LICENSE)。
