# 定制指南与零阉割架构说明

[English](customization.md) · **简体中文**

Step Code Custom 将全部本地策略集中在独立包 `packages/custom` 中，上游核心模块保持原有职责并通过极小的接入点调用。该设计既保证合并上游更新时冲突最少，又让每一项定制参数都可统一配置、随时还原。

![Step Code Custom 分层架构与独立定制层](assets/project-architecture.zh-CN.svg)

## 零功能阉割与一键还原承诺

本仓库所有定制均遵守三条底线：

1. **零官方功能删减**：完整保留所有 `step` 子命令、162 行 `--help` 契约、内置工具、协议方言、Plan/Subagent/Goal/Cron 编排、MCP 与 Skills。
2. **最终输出 100% 等价**：流式中间预览节流、有界并发、目录缓存均不改变最终工具参数、排序文件列表或模型目录。
3. **一键切回上游原生行为**：无需重新编译或改代码，只需将 `STEPCODE_CUSTOM_CONFIG` 指向如下 JSON 即可立即恢复官方逐块解析与每次启动阻塞刷新：

```json
{
  "streamingParseIntervalMs": 0,
  "modelCatalogTtlMs": 0
}
```

## 双入口包边界

| 入口 | 运行环境 | 职责 |
| --- | --- | --- |
| `@step-harness/custom` | 浏览器安全 | 统一配置、有界并发池、流式 JSON 解析调度、模型目录 TTL 新鲜度判定 |
| `@step-harness/custom/node` | 仅 Node.js | 同目录原子文件写入（保留 POSIX 权限与 `umask`）、选择性 Warning 过滤、启动加载 JSON 配置 |

严禁在浏览器安全代码中导入 `@step-harness/custom/node`，CI 中的 `pnpm run check:browser-smoke` 会强制拦截违例导入。

## 全仓 18 个薄接入点清单

在仓库 1,355 个源码文件中，定制逻辑仅触及以下最小接入位置（`packages/agent-core` 核心循环零改动）：

| 层次 | 涉及文件 | 改动目的 |
| --- | --- | --- |
| CLI 宿主 | `apps/cli/src/main.ts`、`apps/cli/src/bun/stepcode.ts` | 外层 async 入口包装（消除 Node 22 独立 bundle 语法冲突）、启动加载配置与选择性 Warning 过滤 |
| 模型协议层 | `packages/providers/src/api/{anthropic-messages,openai-completions,openai-responses-shared}.ts` | 流式中间 delta 预览节流；结束块原封不动走官方 `parseFinalToolArguments` |
| 状态持久化 | `auth-storage.ts`、`session-manager.ts`、`stepcode-config.ts`、`sdk.ts` | 同目录临时文件 + `fsync` + 原子重命名（继承权限与 `umask`）；修复 `usesDefaultSessionDir()` 跨根误判 |
| I/O 与 Windows 修复 | `tool-profile.ts`、`step/session.ts`、`search-web-tool.ts`、`config/migrations.ts`、`tui/terminal-image.ts` | 有界 `find_files`（32）与会话扫描（8）；修复 Windows 绝对 glob、会话迁移 `basename`、`search_web` 规范凭据路径与图片路径显示 |
| 模型目录 TTL | `model-runtime.ts`、`features/step-provider/index.ts`、`coding-agent/src/main.ts` | 真实刷新成功才落盘 `checkedAt`，失败保留旧缓存，新鲜缓存秒进会话并后台刷新 |
| 打包与版本 | `scripts/build-coding-agent-bundle.mjs`、`step/version.ts`、`package.json` | Node 22 自包含独立 ESM bundle、同步官方版本号、补齐 `contracts`/`custom` 构建与安全补丁 |

## 配置文件用法与默认值

通过环境变量 `STEPCODE_CUSTOM_CONFIG` 指向仓库外的 JSON 文件：

```bash
# Bash
export STEPCODE_CUSTOM_CONFIG="$HOME/.stepcode/custom.json"
step
```

```powershell
# Windows PowerShell
$env:STEPCODE_CUSTOM_CONFIG = "$HOME\.stepcode\custom.json"
step
```

默认值示例（未配置的键自动回退默认值；非法类型或数值会在启动时明确报错）：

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

| 参数 | 默认值 | 说明 |
| --- | ---: | --- |
| `streamingParseIntervalMs` | `24` | 同一流式工具调用两次中间解析的最小时间间隔（ms）；`0` 恢复每块即刻解析 |
| `streamingParseMinChars` | `128` | 触发下次中间解析的最小新增字符数（正整数） |
| `findStatConcurrency` | `32` | `find_files` 读取文件元数据的最大并发数（正整数） |
| `sessionScanConcurrency` | `8` | 全局会话列表并行扫描项目目录的最大并发数（正整数） |
| `modelCatalogTtlMs` | `300000` | 模型目录缓存新鲜期（5 分钟）；`0` 强制启动阻塞刷新 |
| `suppressedWarningPatterns` | `["SQLite"]` | CLI 按子串过滤的 Warning 规则列表，其余 Warning 照常输出 |

更多接口契约见 [packages/custom/README.md](../packages/custom/README.md)，同机实测收益见 [性能验证与实测报告](performance.zh-CN.md)，上游合并规范见 [上游同步指南](upstream-sync.md)。
