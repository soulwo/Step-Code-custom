# 验证证据与当前同步状态

[English](verification.md) · **简体中文**

本页记录本仓库截至 **2026-12-26** 的真实核验状态（完成公开上游 `ed1d6c0` 全量合并、M2 纯提升优化与依赖安全漏洞清零后的本地全量验证结果）。推送后的实时云端 CI 与 `npm audit` 结果见仓库 Actions 页面与首页徽章。

## 当前基线与双源核对

- **下游版本号**：`0.1.9`（根 `package.json` `"version"` 与 `STEPCODE_FALLBACK_VERSION` 均为 `0.1.9`；源码 CLI、`apps/cli/dist/main.js`、独立 `dist/bundle/step.js` 三入口均输出 `0.1.9`）
- **公开上游源码基线**：`origin/main` = `ed1d6c0`（`Merge pull request #404 from stepfun-ai/chore/opensource-main-promotion-20261222`，2026-12-22，自 `e1f1f19` 起合入 +32 个新提交，**相对公开 `origin/main` 落后 0 提交**；公开 `origin/main` 自身版本号仍为 `0.1.0`）
- **当前关键提交**：
  - `750a168`：`chore(sync): merge origin/main ed1d6c0 and patch prod advisories`
  - `91d07f9`：`perf(custom): optimize streaming schedule, zero-fallback concurrency, and standalone bundle`
- **保留回退分支**：`backup/pre-sync-audit-20261226`（指向同步前 `9a35e63`）
- **官方二进制频道核验（2026-12-26 实测）**：
  - 官方 `https://static-openapi.stepfun.com/stepcode/latest.json` 已于 `2026-12-22T08:49:44.721Z` 发布 **`0.3.0`**。
  - Windows x64 包 `step-0.3.0-windows-x64.zip` 实测 SHA256 与清单一致：`f69a519361b94e8e326d75d6761030e96efcb6147ca434707f1c0eb9c9919fa`；`step.exe --version` 输出 `0.3.0`，CLI 参数（`--mode acp`、`--toolsearch-mode`、`--tui-mode`、`--approve/-a`、`--update-check`）与 `ed1d6c0` 一致。
  - 逐文件比对实证：`0.3.0` 包内仍含尚未同步至公开 `origin/main` 的内容（包括 `docs/session-import.md`、15 份 `docs/` 文档差异及官方包内 `package.json` `"repository"` 仍指向内部 GitLab 仓库地址）。本仓库坚持实事求是、不虚标未公开同步的版本号，下游继续保持 **`0.1.9`**。

## 安全依赖清零与云端历史记录

- **历史云端基线（2026-12-14）**：主 CI（`49198764447`、`49198047658`）与 `npm audit`（`49198058597`）在 `e1f1f19` 基线均绿灯通过。
- **定时审计失败实据（2026-12-16 至 2026-12-25）**：因上游传递依赖新披露安全公告，云端 `npm audit` 自 `2026-12-16`（Run `49707647775`）起至 `2026-12-25`（Run `51804823059`）连续失败。
- **2026-12-26 安全修复清零（4 项生产漏洞全部解决）**：
  - `axios`：`1.20.0 → 1.23.0` override（解决 `GHSA-6746-99mh-37fc` High 与 `GHSA-26pv-57r2-4g6r` Moderate）
  - `semver`：`7.8.0 → 7.8.6`（解决 `GHSA-rfgr-cjwv-66j6` Moderate）
  - `hono`：`4.13.23 → 4.13.28` override（解决 `GHSA-fchq-xxfc-3c5m` Low）
  - 以上审计已覆盖合并上游 `ed1d6c0` 新引入的 `@google/genai@2.32.0` 与 `@agentclientprotocol/sdk@1.4.0` 依赖树。

## 本次验证覆盖的上游与定制能力

- **合入上游特性**：ACP 双角色模式（`--mode acp`、`[acp_agents]`、`docs/acp.md`）、延迟工具加载 `ToolSearch`（`--toolsearch-mode`、`LocalToolSearch`/`DeferredToolCall`）、`apply_patch` 与 `edit-match`（替代 `find_tools`）、交互式 `/undo` 撤销（`docs/prompt-undo.md`）、`createStepSessionListCache`、`step login`/`logout` 与 `step_plan_oversea`、StepPage 插件与共享 MCP 连接池，以及强化型守卫（`check:node-mode-selector`、`check:public-boundary`、`check:no-observability`、`test.sh` 分片）。
- **M2 纯提升与统一 `=0` 回退**：
  - `parseStreamingWithSchedule` 合并单次配置/时间采样并跳过已初始化后的重复空增量（首次调用、`final = true` 与 `intervalMs = 0` 必解析）；
  - 统一 `streamingParseIntervalMs`、`modelCatalogTtlMs`、`findStatConcurrency`、`sessionScanConcurrency` 的 `=0` 一键回退语义（`mapWithConcurrency` 新增空数组/单元素零分配快速路径）；
  - `createStepSessionListCache` 接入 `sessionScanConcurrency` 有界目录扫描；
  - `scripts/build-coding-agent-bundle.mjs` 修复 Windows 无 `npm_execpath` 跨入口 `ENOENT`，保留插件且避免 `__dirname` 重复声明，剔除 `examples/**/node_modules` 非运行冗余（`dist/bundle` 从 `688 文件 / 20.435 MiB` 降至 `256 文件 / 17.475 MiB`）。

## 2026-12-26 本地全量实测结果（Windows 11 x64 · Node `v22.19.0`）

| 检查项 / 套件 | 命令 | 结果 | 关键实据 |
| --- | --- | --- | --- |
| 离线全量构建 | `corepack.cmd pnpm run build:offline` | **PASS** | 全工作区编译通过；`dist/bundle` 共 `256 文件 / 17.475 MiB`（JS `35 文件 / 12.366 MiB`） |
| 独立 Bundle 脚本直调 | `node scripts/build-coding-agent-bundle.mjs` | **PASS** | Windows 下无 `npm_execpath` 不再报 `ENOENT`，独立构建成功 |
| 全量静态与边界守卫 | `corepack.cmd pnpm run check` | **PASS** | Biome（1,516 文件）、`tsgo --noEmit` 与 21+ 项守卫（含 `check:public-boundary`、`check:node-mode-selector`、`check:config-schema`、`check:browser-smoke` 等）全绿 |
| 文档与 SVG 守卫 | `node scripts/check-docs-and-svgs.mjs` | **PASS** | 全仓 46 份 Markdown（行内/引用式/尖括号链接、锚点与 Windows `\` 拦截）及 6 张 SVG（剥离注释后 `&`/`NaN` 检查与注释禁 `--` 校验）全部通过 |
| 工作区生产安全审计 | `corepack.cmd pnpm audit --prod --audit-level low` | **PASS** | `No known vulnerabilities found`（含 `low` 级 `0` 漏洞） |
| Sandbox 独立锁审计 | `npm.cmd --prefix "packages/coding-agent/examples/extensions/sandbox" audit --workspaces=false --audit-level low` | **PASS** | `found 0 vulnerabilities` |
| `@step-harness/custom` 单测 | `corepack.cmd pnpm --filter @step-harness/custom test` | **PASS** | `8 passed \| 1 skipped (9)`（1 skip 为 Win32 下 POSIX 权限用例） |
| `step-session-wrapper` 单测 | `corepack.cmd pnpm --filter @step-harness/coding-agent test -- test/step-session-wrapper.test.ts` | **PASS** | `13 passed (13)`（覆盖 `createStepSessionListCache` 有界扫描） |
| 脚本测试套件 | `corepack.cmd pnpm run test:scripts` | **73 pass / 1 环境失败 / 4 skip** | `check-docs-and-svgs.test.mjs` 7/7 通过（含 `--self-test` 与全仓实时扫描）；唯一失败为上游 `scripts/release-bundle.test.mjs:467` 在 Windows 硬编码调用 `/bin/sh`（`null !== 0`） |
| 同机对照基准 JSON | `node scripts/bench-custom.mjs --json` | **PASS** | 全部 `parityVerified: true`（135 KB `-89.4%` CPU，300 KB `-92.5%` CPU，目录热启动 `31.68 ms` / `27.5×`，`find_files` 峰值 `32` `-98.9%`，`createStepSessionListCache` 热命中 `8.89 ms`） |
| 仓内 RPC Bundle 测量 | `corepack.cmd pnpm run profile:rpc --bundle --runs 5 --warmup 2 --isolated-agent-dir --skip-build` | **PASS** | `median = 1555.1 ms` |
| 仓外独立 Bundle 验证 | `node step.js --version`（10 轮）与 `--mode rpc` `get_state`（1+10 轮） | **PASS** | `--version` 输出 `0.1.9`（`median = 761.17 ms`）；RPC `get_state` 响应 `median = 1492.72 ms` |

本地全量验证已通过（2026-12-26），推送后实时云端 CI 与 `npm audit` 结果见仓库 Actions 页面与首页徽章。

## 云端全量 CI 与安全审计快照（`ed1d6c0` · Run `51907806509` & `51907852543` @ 2026-12-26）

| 包 / 场景 | 真实结果 |
| --- | --- |
| `scripts` / `custom` / `contracts` / `config` / `telemetry` / `lark-adapter` | 73 (+5 skip) / 9 / 5 / 12 / 15 / 43 通过 |
| `pi-tui` / `providers` / `agent-core` / `coding-agent` / `apps/cli` | 1,245 / 643 (+6 skip) / 596 (+1 skip) / 6,900 (+59 skip) / 808 通过 |
| 独立 Bundle smoke 与 Linux sandbox 隔离探针（`ubuntu-24.04` / Node 22） | 通过（允许写、拒绝写、断网三项均为 `true`） |
| 云端 `npm audit`（[run 51907852543](https://github.com/soulwo/Step-Code-custom/actions/runs/51907852543)） | 通过（`No known vulnerabilities found`） |

## 已知边界与环境说明

- GitHub `ubuntu-26.04`（`bubblewrap 0.11.1`）下 `@anthropic-ai/sandbox-runtime@0.0.26` 的 `apply-seccomp` 存在 `126 Permission denied` 兼容边界；CI 已固定在 `ubuntu-24.04` LTS 并显式使用 `sudo "$(which node)"`（Node 22）。
- 在装有 Git Bash 的 Windows 主机上，上游 `scripts/release-bundle.test.mjs:467` 仅检测 `bash --version` 却硬编码执行 `/bin/sh`，在 Win32 `CreateProcess` 下返回 `ENOENT`。
- 本页面不声称覆盖真实 Bun 运行时、macOS sandbox、普通权限 Linux sandbox、生产 Step/Lark/远程 MCP 服务以及断电级崩溃持久化语义。
