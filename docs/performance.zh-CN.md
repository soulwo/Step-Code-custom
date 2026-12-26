# 性能验证与实测报告

[English](performance.md) · **简体中文**

本文记录 Step Code Custom 默认定制策略与官方上游基线（`=0` 原生回退）在**同一台机器、同一输入数据**下的实测对比，以及可复现的基准测试与启动性能测量命令。全部优化均保留官方原有功能与最终输出一致性，并可通过 `STEPCODE_CUSTOM_CONFIG` 将每一项策略随时单独切回上游原生行为。

![Step Code Custom 同机同条件实测性能对比](assets/performance-benchmark.zh-CN.svg)

## 同机同条件实测汇总（`v0.1.9` / 上游 `ed1d6c0`）

- **测试日期**：2026-12-26
- **提交基线**：`91d07f9`（下游 `0.1.9`，已合并公开上游 `ed1d6c0` 与安全补丁 `750a168`）
- **测试硬件与系统**：Windows 11 专业版 x64 · Intel Core i5-12400F · 15.8 GB RAM
- **运行环境**：Node.js `v22.19.0` · pnpm `9.15.9`
- **构建与基准脚本**：`pnpm run build:offline` 与 `node scripts/bench-custom.mjs --json`

### 1. 流式工具参数 JSON 解析（2ms/delta 模拟流与突发流）

在大段 `write_file` / 补丁生成场景中仅计量 JSON 解析器 CPU 耗时。两条路径结束块均调用官方 `parseFinalToolArguments`，最终解析对象逐字节一致（`parityVerified: true`）。

| 测试负载 | 模式 | 官方策略（`intervalMs = 0`） | 定制默认（`24ms / 128 字符`） | CPU 降幅 / 倍率 | 最终输出一致性 |
| --- | --- | ---: | ---: | ---: | --- |
| 135 KB · 995 delta | 2ms 节拍流 | 1,527.67 ms（995 次解析） | **162.23 ms**（65 次解析） | **-89.4% CPU（9.4×）** | 逐字节一致 |
| 135 KB · 995 delta | 连续突发流 | 1,499.06 ms（995 次解析） | **0.49 ms**（1 次解析） | **3,059.3×** | 逐字节一致 |
| 300 KB · 1,983 delta | 2ms 节拍流 | 8,062.56 ms（1,983 次解析） | **608.06 ms**（128 次解析） | **-92.5% CPU（13.3×）** | 逐字节一致 |
| 300 KB · 1,983 delta | 连续突发流 | 8,065.79 ms（1,983 次解析） | **0.71 ms**（1 次解析） | **11,360.3×** | 逐字节一致 |

### 2. Step 模型目录热启动等待（模拟 800 ms `/v1/models` 延迟）

使用受控本地 HTTP 服务器延迟 800 ms 返回 `/v1/models`，并严格按生产 `createAgentSessionServices` 链路先执行 `refresh({ allowNetwork: false })` 从磁盘预热缓存。

| 场景 | 官方策略（`modelCatalogTtlMs = 0`） | 定制默认（`300000 ms`） | 实测节省 | 可见模型一致性 |
| --- | ---: | ---: | ---: | --- |
| 首次冷启动（无缓存） | — | 891 ms（正常阻塞拉取） | 不跳过模型发现 | 完全一致 |
| 二次热启动（5 轮中位数） | 871.47 ms（每次强等） | **31.68 ms**（5/5 命中快路径） | **少等 839.79 ms（快 27.5×）** | 完全一致（`step-5-preview, step-3.5-flash, step-router-v1`） |

- 官方样本（ms）：`1040.99, 871.47, 861.88, 862.53, 873.65`
- 定制样本（ms）：`35.56, 28.48, 32.81, 31.68, 25.99`
- 新鲜缓存立即进入会话并在后台异步刷新；刷新失败或离线时自动保留最后一份好缓存且不刷新 `checkedAt`。

### 3. 有界文件与会话目录扫描控制

#### 3a. `find_files` 3,000 文件元数据并发尖峰控制（30 目录 / 5 轮）

| 指标 | 官方（`findStatConcurrency = 0`） | 定制（`findStatConcurrency = 32`） | 实测结论 |
| --- | ---: | ---: | --- |
| 峰值同时活跃 `fs.stat` 数 | 3,000 | **32** | **瞬时并发尖峰降低 98.9%** |
| 本地 NVMe 耗时（5 轮中位数） | 21.43 ms | 22.48 ms | 高速本地 SSD 差约 1 ms |
| 排序后输出条目 | 3,000 条 | 3,000 条 | **逐项 100% 一致，零截断** |

- `findStatConcurrency = 0` 样本（ms）：`37.56, 21.98, 20.65, 21.43, 19.84`
- `findStatConcurrency = 32` 样本（ms）：`26.53, 21.68, 25.46, 21.32, 22.48`

#### 3b. `createStepSessionListCache` 多目录扫描（120 目录 / 480 会话 / 5 轮）

| 场景 | 中位数 | 原始样本（ms） | 说明与一致性 |
| --- | ---: | --- | --- |
| 无界冷扫描（`sessionScanConcurrency = 0`） | 99.47 ms | `108.62, 104.65, 99.47, 91.45, 92.8` | 上游原生 `Promise.all` 基线 |
| 有界冷扫描（`sessionScanConcurrency = 8`） | 100.90 ms | `125.12, 118.69, 100.9, 78.58, 98.66` | 稳健限制并发句柄并保证排序一致 |
| 热缓存命中 | **8.89 ms** | `8.89, 8.04, 7.81, 16.56, 28.16` | **提速 11.3×**，`parityVerified: true` |

### 4. 独立 Bundle 体积与真实 CLI / RPC 启动

`scripts/build-coding-agent-bundle.mjs` 剔除非运行冗余 `examples/**/node_modules` 后显著缩小整包体积；同时因合入上游 `ed1d6c0` 新增 ACP、ToolSearch 与 `@google/genai` 模块，JS bundle 本身有所增长，以下透明对照：

| 指标 | 同步前基线（`e1f1f19`） | 当前（`ed1d6c0` + `91d07f9`） | 说明 |
| --- | ---: | ---: | --- |
| `dist/bundle` 全目录 | 688 文件 / 20.435 MiB | **256 文件 / 17.475 MiB** | **文件数 -62.8% / 总体积 -14.5%**（`examples/` 缩减 **-84.7%**） |
| esbuild JS 产物（`step.js` + `index.js` + `chunks/`） | 25 文件 / 10.204 MiB | 35 文件 / 12.366 MiB | 上游新增 `@google/genai`、ACP、ToolSearch 使 JS +2.162 MiB（`step.js` `2.864 MiB`） |
| 仓内 `profile:rpc --bundle`（2 预热 + 5 轮） | 1,175.9 ms | **1,555.1 ms** | 样本：`1525.4, 1546.3, 1555.1, 1574.2, 1579.6` |
| 仓外独立 Bundle `--version`（10 轮） | 471.93 ms | **761.17 ms** | 输出 `0.1.9`；样本：`771.8, 660.98, 596.17, 642.93, 750.55, 895.48, 861.12, 840.13, 1007.97, 727.72` |
| 仓外独立 Bundle RPC `get_state`（1 预热 + 10 轮） | 681.83 ms | **1,492.72 ms** | 响应中位数 `1492.72 ms`（含进程退出 `1563.19 ms`），隔离 `STEP_CODING_AGENT_DIR` |

## 可复现基准与启动测量命令

运行同机对照基准（输出 Markdown 摘要或 `--json` 原始数据，含全项输出一致性校验）：

```bash
node scripts/bench-custom.mjs
node scripts/bench-custom.mjs --json
```

构建后使用隔离配置目录测量真实 RPC `get_state` 启动耗时：

```bash
pnpm run build:offline
pnpm run profile:rpc --bundle --runs 5 --warmup 2 --isolated-agent-dir --skip-build
pnpm run profile:rpc --runs 5 --warmup 2 --isolated-agent-dir --skip-build
```

需要更深入 CPU 采样时可附加 `--cpu-profile`（输出至 `profiles-node`）。每次性能对照都应先通过 `pnpm run check` 与对应功能测试，切勿只报单次最快耗时或忽略输出一致性。
