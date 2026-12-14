# Performance verification & benchmarks

**English** · [简体中文](performance.zh-CN.md)

This guide documents measured, same-machine comparisons between upstream baseline policies and Step Code Custom defaults, together with reproducible profiling commands. Every optimization preserves upstream behavior and output parity and can be switched back to upstream defaults through `STEPCODE_CUSTOM_CONFIG`.

![Measured performance comparison](assets/performance-benchmark.svg)

## Same-machine measured results (`v0.1.9` / upstream `e1f1f19`)

- **Date**: 2026-12-08
- **Commit baseline**: `2efc6a9` (downstream `0.1.9`, merged upstream `e1f1f19`)
- **Hardware & OS**: Windows 11 Pro x64, 12th Gen Intel Core i5-12400F, 15.8 GB RAM
- **Runtime**: Node.js `v22.19.0`, pnpm `9.15.9`
- **Build**: `pnpm run build:offline` (reproducible local model data)

### 1. Streaming tool-call JSON parsing (paced real-time stream)

Simulates real-time delta arrival (2 ms/delta) across large `write_file` / patch arguments while measuring parser CPU time only. Both paths finish with upstream `parseFinalToolArguments` and produce byte-for-byte identical parsed arguments.

| Workload | Upstream (`intervalMs = 0`) | Custom default (`24ms / 128 chars`) | CPU reduction | Output parity |
| --- | ---: | ---: | ---: | --- |
| 135 KB · 997 deltas (2s stream) | 1,888.8 ms (997 parses) | **159.0 ms** (84 parses) | **-91.6% (11.9×)** | Identical |
| 300 KB · 1,995 deltas (4s stream) | 9,169.4 ms (1,995 parses) | **746.8 ms** (167 parses) | **-91.9% (12.3×)** | Identical |

Under burst (tight-loop) delivery without network spacing, the same 5-run medians dropped from **1,696.4 ms → 0.68 ms** (135 KB) and **10,164.9 ms → 0.91 ms** (300 KB).

### 2. Step model-catalog warm startup (800 ms simulated `/v1/models`)

Uses a controlled local HTTP server delaying `/v1/models` by 800 ms, with `ModelRuntime` hydrated from disk via `refresh({ allowNetwork: false })` exactly as `createAgentSessionServices` runs at startup.

| Scenario | Upstream (`modelCatalogTtlMs = 0`) | Custom default (`300000 ms`) | Savings | Visible models |
| --- | ---: | ---: | ---: | --- |
| Cold start (no cache) | — | 917.5 ms (blocking) | Full discovery kept | Identical |
| Warm start (5-run median) | 862.7 ms | **20.3 ms** (5/5 fast hits) | **-842.4 ms (42.5×)** | Identical |

- Upstream samples (ms): `859.46, 891.75, 853.34, 925.35, 862.66`
- Custom samples (ms): `20.29, 18.84, 16.84, 24.56, 23.27`
- Fresh caches enter the session immediately and revalidate asynchronously in the background; failed refreshes retain the last successful catalog.

### 3. `find_files` metadata I/O spike control (3,000 files)

Creates 3,000 files across 30 directories in a temp tree and compares unbounded `Promise.all(fs.stat)` against `mapWithConcurrency(..., 32)` over 5 runs.

| Metric | Upstream (unbounded) | Custom (`findStatConcurrency = 32`) | Impact |
| --- | ---: | ---: | --- |
| Peak concurrent `fs.stat` calls | 3,000 | **32** | **-98.9% peak concurrency** |
| Local NVMe elapsed (5-run median) | 20.1 ms | 24.1 ms | ~4 ms difference on fast SSD |
| Sorted 3,000-entry output | 3,000 entries | 3,000 entries | **100% identical** |

- Unbounded samples (ms): `34.27, 25.2, 20.05, 17.58, 19.98`
- Bounded-32 samples (ms): `27.6, 24.14, 21.31, 24.47, 18.83`
- Bounded concurrency is a stability and tail-latency guard rather than a raw NVMe throughput trick: it prevents file-descriptor exhaustion and event-loop stalls on large repos, network shares, and spinning disks without truncating results.

### 4. Real CLI & RPC startup (5-run median)

| Entrypoint / mode | Runtime | Median | Samples (ms) | Notes |
| --- | --- | ---: | --- | --- |
| `step --version` (Custom standalone bundle) | Node 22 ESM bundle | **656.9 ms** | `665.9, 656.9, 684.8, 559.8, 569.3` | 1 warmup + 5 runs; **28.9% faster** than official `step.exe` on this host |
| `step --version` (Official `0.1.9` `step.exe`) | 131 MB Bun single-file binary | 923.8 ms | `994.4, 915.2, 1760.2, 923.8, 781.7` | Different packaging/runtime; shown for transparent reference |
| `step --version` (`apps/cli/dist/main.js`) | Unbundled Node 22 ESM | 2,871.7 ms | `3151.7, 2871.7, 2749.1, 3349, 2433.7` | Resolves full workspace module graph |
| RPC `get_state` (`--bundle`) | Node 22 ESM bundle | **1,177.4 ms** | `1177.4, 1194.8, 1236.5, 1050.0, 1071.7` | 2 warmup + 5 runs, isolated `agentDir`; **2.73× faster** than unbundled |
| RPC `get_state` (`apps/cli`) | Unbundled Node 22 ESM | 3,210.2 ms | `2998.4, 3141.4, 3210.2, 7197.5, 50954.6` | Higher tail variance under cold module loading |

## Built-in startup profile commands

Build first, then run repeated RPC startup measurements with an isolated agent directory:

```bash
pnpm run build:offline
pnpm run profile:rpc --runs 5 --warmup 2 --isolated-agent-dir --skip-build
```

Profile the standalone coding-agent bundle separately:

```bash
pnpm run profile:rpc --bundle --runs 5 --warmup 2 --isolated-agent-dir --skip-build
```

The profiler measures startup through a real RPC `get_state` response. Warmup runs reduce first-load distortion, and the isolated agent directory avoids reading normal credentials, sessions, and machine-specific settings. Add `--cpu-profile` to write profiles under `profiles-node`.

## Compare changes consistently

1. Choose a baseline commit and a candidate commit (or toggle one custom key at a time via `STEPCODE_CUSTOM_CONFIG`).
2. Keep the Node.js version, dependency installation mode, model data (`build:offline`), and hardware constant.
3. Run the same warmup and measurement counts and report medians plus all raw samples.
4. Separate cold-cache first runs from warm-cache runs, and never compare different runtimes (such as a Bun binary vs. Node ESM) without labeling them explicitly.
5. Verify functional parity (`pnpm run check` and relevant test suites) alongside every performance claim.

## Configuration experiments

| Experiment | Upstream baseline | Custom default | What to verify |
| --- | --- | --- | --- |
| Streaming parse scheduling | `streamingParseIntervalMs = 0` | `24` (min `128` chars) | Parser CPU work and identical `parseFinalToolArguments` output |
| Model-catalog freshness | `modelCatalogTtlMs = 0` | `300000` | Warm startup wait, background refresh, and failed-refresh cache preservation |
| File metadata I/O | Unbounded `Promise.all` | `findStatConcurrency = 32` | Peak active `stat` calls, elapsed time, and identical sorted list |
| Session scanning | Unbounded per-project scan | `sessionScanConcurrency = 8` | Discovery time and disk/FD pressure across many project directories |
