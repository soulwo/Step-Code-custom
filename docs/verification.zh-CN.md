# 验证证据与当前同步状态

[English](verification.md) · **简体中文**

本页记录本仓库截至 **2026-12-14** 的真实核验快照（不替代实时 CI 徽章或后续变更所需的重新测试）。

## 当前基线与双源核对

- **下游版本号**：`0.1.9`（源码 CLI、`apps/cli/dist/main.js`、独立 bundle 三入口一致）
- **公开上游源码基线**：`origin/main` = `e1f1f19`（`fix(coding-agent): refresh dates without rewriting legacy prompts (#393)`，2026-12-07）— 当前私有分支相对公开上游 **落后 0 提交**
- **最近关键提交**：
  - `95bd2f0`：合并上游 56 提交并对齐 `0.1.9`
  - `07ca1a8`：第一轮生产依赖安全补丁（18 → 0 漏洞）
  - `6a01931`：固定 CI 至 `ubuntu-24.04` LTS 与 Node 22 执行 Linux sandbox 实测
  - `b7f4687`：重写 `0.1.9` 文档、实测基准与展示图
  - `52665d5`：将 `protobufjs` 从 `7.6.5` 升至 `7.6.6`，修补新披露的 `GHSA-vr58-973w-rrxh`（moderate）与 `GHSA-85hq-9rm8-3w8q`（low），全级别生产漏洞清零
- **云端安全审计（2026-12-14）**：[run 49198058597](https://github.com/soulwo/Step-Code-custom/actions/runs/49198058597)（**通过，0 漏洞**）
- **最近全量功能 CI**：[run 47888069509](https://github.com/soulwo/Step-Code-custom/actions/runs/47888069509)（全绿）与安全补丁 CI [run 49198047658](https://github.com/soulwo/Step-Code-custom/actions/runs/49198047658)

### 关于官方二进制 `0.2.0` 的透明说明（2026-12-14 核查）

- 官方 `latest.json` 已于 `2026-12-12T02:49:23.991Z` 发布 `0.2.0` 二进制包（Windows x64 SHA256 `9e5777f4af7c4e1e83d1e5d6a2b21b69042ebbf8e40ad17abf6d610122b1e333` 已下载校验一致，且 162 行 `--help` 与当前私有版逐字一致）。
- 但逐文件比对实证：`0.2.0` 二进制包内包含尚未合并至公开 `stepfun-ai/Step-Code` `main` 分支的新增内容（例如 `docs/session-import.md` 离线会话导入服务及 20 份更新文档），公开 `origin/main` 仍停留在 `e1f1f19`。
- 为坚持实事求是、不虚标未同步代码的版本号，本仓库当前继续保持 **`0.1.9`**；待官方将 `0.2.0` 对应提交同步至公开 `main` 后再完整合并、复核并升级至 `0.2.0`。

## 本地与云端真实证据

### 2026-12-14 `protobufjs 7.6.6` 安全升级复核

- `pnpm audit --prod --audit-level low` 与 `--audit-level moderate`：**No known vulnerabilities found（0 漏洞）**
- sandbox 示例独立 `package-lock.json` 审计：**found 0 vulnerabilities（0 漏洞）**
- 完整 21 项 `pnpm run check` 与 `pnpm run build:offline`：**通过**（bundle 25 文件，10.2 MiB）
- `packages/lark-adapter`（`protobufjs` 直接消费方）：**43/43 通过**
- `packages/custom`：**5 通过 / 1 跳过**（Windows 跳过 POSIX 权限用例，Linux CI 6/6 全过）
- `packages/coding-agent` 核心定向回归（搜索、绝对 glob、provider、auth、config check/schema）：**171/171 通过**
- 独立 bundle RPC `get_state`：2 轮全部成功（1204.8 ms / 2248.2 ms）

### 云端全量测试统计（Ubuntu 24.04 LTS / Node 22）

| 包 / 场景 | 真实结果 |
| --- | --- |
| scripts | 37 通过 |
| custom | 6 通过 |
| contracts | 5 通过 |
| config | 12 通过 |
| telemetry | 15 通过 |
| lark-adapter | 43 通过 |
| tui | 通过 |
| providers | **532 通过，6 跳过** |
| agent-core | **593 通过，1 跳过** |
| coding-agent | **5,909 通过，56 跳过** |
| apps/cli | **769 通过** |
| 独立 bundle smoke（`--version`/`--help`/RPC） | 通过 |
| Linux sandbox 隔离探针（`ubuntu-24.04` / Node 22） | 通过（允许写、拒绝写、断网三项均为 `true`） |
| 云端 `npm audit`（`49198058597`） | 通过（0 漏洞） |

## 已知未覆盖边界

- GitHub `ubuntu-26.04`（`bubblewrap 0.11.1`）下 `@anthropic-ai/sandbox-runtime@0.0.26` 的 `apply-seccomp` 存在 `126 Permission denied` 兼容边界；CI 已固定在 `ubuntu-24.04` LTS 并显式使用 `sudo "$(which node)"`（Node 22），未削弱任何隔离断言。
- 本快照未声称覆盖真实 Bun 运行时、macOS sandbox、普通权限 Linux sandbox、生产 Step/Lark/远程 MCP 服务以及断电级崩溃持久化语义。
