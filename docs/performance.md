# Performance verification & benchmarks

**English** · [简体中文](performance.zh-CN.md)

This guide documents measured, same-machine comparisons between upstream baseline policies (`=0` fallback) and Step Code Custom defaults, together with reproducible benchmark and RPC profiling commands. Every optimization preserves upstream behavior and output parity and can be switched back to upstream defaults individually through `STEPCODE_CUSTOM_CONFIG`.

![Measured performance comparison](assets/performance-benchmark.svg)

## Same-machine measured results (`v0.1.9` / upstream `ed1d6c0`)

- **Date**: 2026-12-26
- **Commit baseline**: `91d07f9` (downstream `0.1.9`, merged public upstream `ed1d6c0`, security-patched `750a168`)
- **Hardware & OS**: Windows 11 Pro x64, 12th Gen Intel Core i5-12400F, 15.8 GB RAM
- **Runtime**: Node.js `v22.19.0`, pnpm `9.15.9`
- **Build & benchmark script**: `pnpm run build:offline` and `node scripts/bench-custom.mjs --json`

### 1. Streaming tool-call JSON parsing (paced 2ms/delta & burst)

Simulates real-time delta arrival (2 ms/delta) and tight-loop burst delivery across large `write_file` / patch arguments while measuring parser CPU time only. Both paths finish with upstream `parseFinalToolArguments` and produce byte-for-byte identical parsed arguments (`parityVerified: true`).

| Workload | Mode | Upstream (`intervalMs = 0`) | Custom default (`24ms / 128 chars`) | CPU reduction / speedup | Output parity |
| --- | --- | ---: | ---: | ---: | --- |
| 135 KB · 995 deltas | Paced | 1,527.67 ms (995 parses) | **162.23 ms** (65 parses) | **-89.4% CPU (9.4×)** | Identical |
| 135 KB · 995 deltas | Burst | 1,499.06 ms (995 parses) | **0.49 ms** (1 parse) | **3,059.3×** | Identical |
| 300 KB · 1,983 deltas | Paced | 8,062.56 ms (1,983 parses) | **608.06 ms** (128 parses) | **-92.5% CPU (13.3×)** | Identical |
| 300 KB · 1,983 deltas | Burst | 8,065.79 ms (1,983 parses) | **0.71 ms** (1 parse) | **11,360.3×** | Identical |

### 2. Step model-catalog warm startup (800 ms simulated `/v1/models`)

Uses a controlled local HTTP server delaying `/v1/models` by 800 ms, with `ModelRuntime` hydrated from disk via `refresh({ allowNetwork: false })` exactly as `createAgentSessionServices` runs at startup.

| Scenario | Upstream (`modelCatalogTtlMs = 0`) | Custom default (`300000 ms`) | Savings | Visible models |
| --- | ---: | ---: | ---: | --- |
| Cold start (no cache) | — | 891 ms (blocking) | Full discovery kept | Identical |
| Warm start (5-run median) | 871.47 ms | **31.68 ms** (5/5 fast hits) | **-839.79 ms (27.5× faster)** | Identical (`step-5-preview, step-3.5-flash, step-router-v1`) |

- Upstream samples (ms): `1040.99, 871.47, 861.88, 862.53, 873.65`
- Custom samples (ms): `35.56, 28.48, 32.81, 31.68, 25.99`
- Fresh caches enter the session immediately and revalidate asynchronously in the background; failed refreshes retain the last successful catalog without resetting `checkedAt`.

### 3. Bounded file & session directory scanning

#### 3a. `find_files` metadata I/O spike control (3,000 files / 30 dirs, 5 runs)

| Metric | Upstream (`findStatConcurrency = 0`) | Custom (`findStatConcurrency = 32`) | Impact |
| --- | ---: | ---: | --- |
| Peak concurrent `fs.stat` calls | 3,000 | **32** | **-98.9% peak concurrency** |
| Local NVMe elapsed (5-run median) | 21.43 ms | 22.48 ms | ~1 ms difference on fast SSD |
| Sorted 3,000-entry output | 3,000 entries | 3,000 entries | **100% identical** |

- `findStatConcurrency = 0` samples (ms): `37.56, 21.98, 20.65, 21.43, 19.84`
- `findStatConcurrency = 32` samples (ms): `26.53, 21.68, 25.46, 21.32, 22.48`

#### 3b. `createStepSessionListCache` multi-directory scan (120 dirs / 480 sessions, 5 runs)

| Scenario | Median | Samples (ms) | Impact & parity |
| --- | ---: | --- | --- |
| Unbounded cold scan (`sessionScanConcurrency = 0`) | 99.47 ms | `108.62, 104.65, 99.47, 91.45, 92.8` | Native `Promise.all` baseline |
| Bounded cold scan (`sessionScanConcurrency = 8`) | 100.90 ms | `125.12, 118.69, 100.9, 78.58, 98.66` | Bounds directory scan fan-out cleanly |
| Warm cache hit | **8.89 ms** | `8.89, 8.04, 7.81, 16.56, 28.16` | **11.3× faster**; `parityVerified: true` |

### 4. Standalone bundle footprint, CLI & RPC startup

Pruning non-runtime `examples/**/node_modules` in `scripts/build-coding-agent-bundle.mjs` reduced the total standalone bundle footprint while merging upstream `ed1d6c0` (ACP, ToolSearch, and `@google/genai`) grew the JS bundle portion:

| Metric | Pre-sync baseline (`e1f1f19`) | Current (`ed1d6c0` + `91d07f9`) | Notes |
| --- | ---: | ---: | --- |
| Full `dist/bundle` directory | 688 files / 20.435 MiB | **256 files / 17.475 MiB** | **-62.8% files / -14.5% total size** (`examples/` `-84.7%`) |
| esbuild JS output (`step.js` + `index.js` + `chunks/`) | 25 files / 10.204 MiB | 35 files / 12.366 MiB | +2.162 MiB from newly merged `@google/genai`, ACP, ToolSearch (`step.js` `2.864 MiB`) |
| `profile:rpc --bundle` (2 warmup + 5 runs) | 1,175.9 ms | **1,555.1 ms** | Samples: `1525.4, 1546.3, 1555.1, 1574.2, 1579.6` |
| Out-of-repo bundle `--version` (10 runs) | 471.93 ms | **761.17 ms** | Prints `0.1.9`; samples: `771.8, 660.98, 596.17, 642.93, 750.55, 895.48, 861.12, 840.13, 1007.97, 727.72` |
| Out-of-repo bundle RPC `get_state` (1 warmup + 10 runs) | 681.83 ms | **1,492.72 ms** | Response median `1492.72 ms` (full process exit `1563.19 ms`), isolated `STEP_CODING_AGENT_DIR` |

## Reproducible benchmark & profile commands

Run the controlled microbenchmarks with parity assertions (Markdown summary or `--json`):

```bash
node scripts/bench-custom.mjs
node scripts/bench-custom.mjs --json
```

Build and measure standalone RPC startup with an isolated agent directory:

```bash
pnpm run build:offline
pnpm run profile:rpc --bundle --runs 5 --warmup 2 --isolated-agent-dir --skip-build
pnpm run profile:rpc --runs 5 --warmup 2 --isolated-agent-dir --skip-build
```

The profiler measures startup through a real RPC `get_state` response. Warmup runs reduce first-load distortion, and the isolated agent directory avoids reading normal credentials, sessions, and machine-specific settings. Add `--cpu-profile` to write profiles under `profiles-node`.

## Configuration experiments

| Experiment | Upstream baseline (`=0`) | Custom default | What to verify |
| --- | --- | --- | --- |
| Streaming parse scheduling | `streamingParseIntervalMs = 0` | `24` (min `128` chars) | Parser CPU work and identical `parseFinalToolArguments` output |
| Model-catalog freshness | `modelCatalogTtlMs = 0` | `300000` | Warm startup wait, background refresh, and failed-refresh cache preservation |
| File metadata I/O | `findStatConcurrency = 0` (unbounded `Promise.all`) | `32` | Peak active `stat` calls, elapsed time, and identical sorted list |
| Session scanning | `sessionScanConcurrency = 0` (unbounded `Promise.all`) | `8` | Discovery time and disk/FD pressure across `listStepSessionRoot` and `createStepSessionListCache` |
