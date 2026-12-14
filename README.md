<h1 align="center">Step Code Custom</h1>

<p align="center">
  <strong>A continuously synced downstream build of Step-Code: zero feature stripping, measured runtime gains, and isolated customization.</strong>
</p>

<p align="center">
  <a href="https://github.com/soulwo/Step-Code-custom"><img src="https://img.shields.io/badge/repository-private-24292f?logo=github&logoColor=white" alt="Private repository"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/version-0.1.9-2563eb" alt="Version 0.1.9"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-339933?logo=node.js&logoColor=white" alt="Node.js 22.19 or newer">
  <img src="https://img.shields.io/badge/pnpm-9.15.9-f69220?logo=pnpm&logoColor=white" alt="pnpm 9.15.9">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="MIT license"></a>
  <a href="https://github.com/stepfun-ai/Step-Code"><img src="https://img.shields.io/badge/upstream-Step--Code%20e1f1f19-6e56cf" alt="Synced with Step-Code"></a>
  <a href="https://github.com/soulwo/Step-Code-custom/actions/workflows/ci.yml"><img src="https://github.com/soulwo/Step-Code-custom/actions/workflows/ci.yml/badge.svg?branch=main" alt="Main CI"></a>
  <a href="https://github.com/soulwo/Step-Code-custom/actions/workflows/npm-audit.yml"><img src="https://github.com/soulwo/Step-Code-custom/actions/workflows/npm-audit.yml/badge.svg?branch=main" alt="Production dependency audit"></a>
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a><br>
  <a href="#what-is-different-from-upstream-zero-feature-stripping">Upstream comparison</a> ·
  <a href="#measured-performance-benchmarks">Benchmarks</a> ·
  <a href="#terminal-at-a-glance">Terminal</a> ·
  <a href="#core-capabilities">Capabilities</a> ·
  <a href="#architecture--isolation">Architecture</a> ·
  <a href="#installation--running">Installation</a> ·
  <a href="#custom-configuration--reversibility">Configuration</a> ·
  <a href="docs/README.md">Docs</a>
</p>

---

**Step Code Custom** is a privately maintained downstream build synced with [stepfun-ai/Step-Code](https://github.com/stepfun-ai/Step-Code) (currently aligned with official **`0.1.9`** and upstream commit `e1f1f19`, 0 commits behind upstream).

It **removes zero upstream capabilities**: every `step` command, the full 162-line `--help` contract, interactive TUI, headless/JSON/RPC/SDK stdio modes, Plan/Subagent/Goal/Cron workflows, MCP, Skills, and config formats stay intact. On top of upstream, an isolated `packages/custom` package connected through 18 thin adapters resolves real-world **streaming parser CPU spikes, blocking catalog startup waits, unbounded metadata I/O spikes, non-atomic state writes, Windows path bugs, and standalone bundle packaging regressions**.

> Maintained independently at [soulwo/Step-Code-custom](https://github.com/soulwo/Step-Code-custom). This is not the upstream project's official release page and does not distribute upstream installers.

---

## What is different from upstream (zero feature stripping)

Across 1,355 source files in the repository, local policy is isolated inside `packages/custom` (9 files split into browser-safe and Node-only entries) plus 18 thin call-site adapters. Core agent loops, tools, and model protocols are never stripped or forked, and every tuning policy can be reverted to upstream behavior via `STEPCODE_CUSTOM_CONFIG`.

| Area | Upstream baseline | Step Code Custom enhancement | Output parity / reversibility |
| --- | --- | --- | --- |
| **Isolation** | Policies scattered in runtime modules | Concentrated in `packages/custom` (browser-safe + Node-only split) | Zero features removed; low-conflict upstream merges |
| **Streaming JSON parsing** | Re-parses full accumulated JSON on every delta | Throttles intermediate previews (`24ms / 128 chars`); finalized calls run upstream `parseFinalToolArguments` verbatim | **Byte-for-byte identical final args**; set `streamingParseIntervalMs = 0` to revert |
| **Model catalog startup** | Blocks every launch waiting on `{base}/v1/models` | Uses fresh cache immediately (default 5 min TTL) and refreshes asynchronously; preserves last good cache on failure | **Identical visible models**; set `modelCatalogTtlMs = 0` to revert |
| **File & session I/O** | Unbounded `Promise.all` (up to 5,000 `stat`s) & unbounded dir scans | Bounded worker pools: `findStatConcurrency = 32`, `sessionScanConcurrency = 8` | **Identical sorted file list**; limits are configurable |
| **State durability** | Direct overwrite writes | Same-directory temp file + `fsync` + atomic rename preserving POSIX file modes & `umask` | Protects `auth.json`, session JSONL, and external config from truncation |
| **Standalone bundle & Windows** | ESM/CJS ambiguity breaks standalone bundle; Windows absolute globs fail after cwd removal | Self-contained Node 22 ESM bundle verified in CI; fixes Windows absolute globs, session migration `basename`, canonical `getStepAuthPath`, and cross-root session dir detection | Bundle runs cleanly outside the source tree |
| **Production security** | Older transitive versions trigger advisories | Patched MCP SDK, `cross-spawn`, `minimatch`, `ws`, `node-forge`, `hono`, `@hono/node-server`, and `protobufjs 7.6.6` | **0 vulnerabilities (including low)** across workspace and standalone sandbox lock |

---

## Measured performance benchmarks

All results below were measured **same-machine on 2026-12-08** (Windows 11 x64 · Intel Core i5-12400F · 15.8 GB RAM · Node.js v22.19.0 · pnpm 9.15.9 · commit `2efc6a9` / upstream `e1f1f19`), with output parity assertions passing for every benchmark. See [Performance verification & benchmarks](docs/performance.md) for raw samples and reproduction commands.

<p align="center">
  <img src="docs/assets/performance-benchmark.svg" alt="Step Code Custom 0.1.9 same-machine measured performance benchmarks" width="1000">
</p>

| Benchmark | Upstream baseline | Step Code Custom | Measured impact & parity |
| --- | ---: | ---: | --- |
| **Streaming tool-call parser (135 KB / 997 deltas, 2s stream)** | 1,888.8 ms (997 parses) | **159.0 ms** (84 parses) | **-91.6% CPU (11.9× faster)**; final args identical |
| **Streaming tool-call parser (300 KB / 1,995 deltas, 4s stream)** | 9,169.4 ms (1,995 parses) | **746.8 ms** (167 parses) | **-91.9% CPU (12.3× faster)**; prevents UI/CPU stalls on large writes |
| **Model catalog warm startup (800 ms simulated network, 5 runs)** | 862.7 ms (blocking) | **20.3 ms** (5/5 fast hits) | **-842.4 ms saved (42.5× faster)**; async background refresh, models identical |
| **`find_files` metadata `stat` (3,000 files)** | 3,000 peak inflight (20.1 ms) | **32** peak inflight (24.1 ms) | **-98.9% peak concurrency**; ~4 ms diff on local NVMe, 3,000 sorted entries identical |
| **Real `--version` startup (5-run median)** | Official `0.1.9` `step.exe`: 923.8 ms | Node standalone bundle: **656.9 ms** | Bundle **28.9% faster** on this host *(note: official is a 131 MB Bun binary)* |
| **Real RPC `get_state` startup (2 warmup + 5 runs)** | Unbundled `apps/cli`: 3,210.2 ms | Node standalone bundle: **1,177.4 ms** | Bundle **2.73× faster** with much tighter tail latency |

---

## Terminal at a glance

<p align="center">
  <img src="docs/assets/terminal-demo.svg" alt="Step Code Custom 0.1.9 real terminal output reference" width="1000">
</p>

Built from real `0.1.9` standalone bundle `--version`, `config check`, and `--help` output (the full 162-line `--help` matches the official `0.1.9` binary verbatim). Run `pnpm step --help` from a source checkout for the complete reference.

---

## Core capabilities

- **Complete coding loop** — inspect code, edit files, execute commands/tests in an interactive TUI, or drive automation via `step -p`, `--mode json`, `--mode rpc`, and `--sdk-stdio`.
- **Native compaction with evidence retention (0.1.9)** — defaults to native summary compaction (`contextProjection = "off"`, CLM opt-in) with UTF-8 byte estimation, verbatim user message retention, deterministic evidence ledgers, anti-repetition framing, and per-model ratio triggers.
- **Tool safety and loop guard (0.1.9)** — refuses unfinished streamed tool arguments (`argumentsError`) instead of writing truncated files, fails explicitly on output-limit truncation without usable output, and stops repeated identical tool-call batches.
- **Configuration schemas and validation (0.1.9)** — ships built-in JSON Schemas for `config.toml` and `models.json` via `step config schema`, `step config init`, and `step config check`.
- **Credential-free web search fallback (0.1.9)** — resolves canonical `~/.stepcode/auth.json` first and falls back automatically to free search providers when unauthenticated or quota-exhausted (`[search] provider = "auto"`).
- **Subagent routing, background lifecycle, and queueing** — route subagents per task with explicit `model` and short labels, query models via the `models` tool, manage session processes with `/ps`, `/subagents`, `/cron`, `/goal`, `/ultracode`, and honor Step server-side request queueing.
- **Cache-stable runtime context** — keeps Git branch, dirty counts, and date refreshes out of the cached system prompt, injecting changes as hidden runtime context.
- **Extension & migration ecosystem** — MCP servers, Agent Skills (expanding up to five leading `/skill:` commands), plugins, StepPage publishing, and Claude Code / Codex MCP import.

---

## Architecture & isolation

<p align="center">
  <img src="docs/assets/project-architecture.svg" alt="Step Code Custom layered architecture and isolated customization layer" width="1000">
</p>

The upstream runtime keeps its strict unidirectional layering (`apps/cli → packages/coding-agent → packages/agent-core → packages/providers` plus shared `tui`, `config`, `contracts`, `telemetry`, and `lark-adapter`), while `packages/custom` encapsulates local policy behind browser-safe and Node-only entrypoints guarded in CI by `check:layer-direction`, `check:browser-smoke`, and `check:workspace-registry`. See the [customization guide](docs/customization.md).

---

## Installation & running

Source installation requires **Git**, **Node.js >= 22.19.0**, and **pnpm 9.15.9**:

```bash
git clone https://github.com/soulwo/Step-Code-custom.git
cd Step-Code-custom
corepack enable
pnpm install --ignore-scripts
pnpm run build:offline
```

> `build:offline` uses the model data committed in the repository for reproducible builds. Use `pnpm run build` only when you want to fetch fresh model data online.

### Choosing an entrypoint

| Use case | Command | Notes |
| --- | --- | --- |
| **Source checkout development** | `pnpm step` / `pnpm step --help` | Runs TypeScript source via `tsx` |
| **Standalone self-contained bundle (recommended)** | `node packages/coding-agent/dist/bundle/step.js` | Fastest Node startup (~1.18s RPC); can be copied outside the repo |
| **Installed CLI on PATH** | `step` | Only when linked onto `PATH`; does not automatically target a source checkout |

### Sign in to the Step provider

The default entrypoint exposes one built-in provider — **Step (StepFun)** — across four region/billing profiles:

| Profile | Credential | Billing |
| --- | --- | --- |
| Step Plan (CN, [platform.stepfun.com](https://platform.stepfun.com/step-plan)) | Browser OAuth with auto-refresh | Mini / Plus / Pro / Max subscription |
| Step Plan Oversea ([platform.stepfun.ai](https://platform.stepfun.ai/step-plan)) | Browser OAuth with auto-refresh | Mini / Plus / Pro / Max subscription |
| Step Platform (CN) | API key from [platform.stepfun.com/interface-key](https://platform.stepfun.com/interface-key) | Pay per request |
| Step Platform Oversea | API key from [platform.stepfun.ai/interface-key](https://platform.stepfun.ai/interface-key) | Pay per request |

Run `/login` or `step login`, or supply `STEP_API_KEY` / `--api-key`. Credentials are atomically stored in `~/.stepcode/auth.json`; inspect with `/status` or `step login status --json`, clear with `/logout`.

### Quick commands & shortcuts

```bash
step                                             # Interactive TUI
step -p "Inspect the architecture and tests."    # Headless prompt and exit
step -p "ultracode: Review API changes & tests"  # Multi-agent workflow (/ultraloop alias)
step -c                                          # Continue most recent session
step -r                                          # Browse and resume history
step config check                                # Validate config.toml & models.json
step config schema config                        # Print editor JSON Schema
```

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| `Enter` | Send (or queue while streaming) | `Shift+Enter` / `Ctrl+J` | Insert newline |
| `@` | Reference project files | `!command` | Run shell command into context |
| `Shift+Tab` | Cycle Ask / Approve / Full Access | `Ctrl+O` / `Esc` | Toggle tool output / abort |

---

## Custom configuration & reversibility

Point `STEPCODE_CUSTOM_CONFIG` at a JSON file to tune any custom parameter (omitted keys use defaults; invalid values fail fast on startup):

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

- **Revert immediately to upstream runtime policy**: set `streamingParseIntervalMs: 0` and `modelCatalogTtlMs: 0` without rebuilding.
- **Adaptive context & search settings** (`~/.stepcode/config.toml`):

```toml
[compaction]
contextProjection = "off"   # Native summary compaction default; opt into "clm-v1" as needed
triggerRatio = 0.90         # 0.50 .. 0.95

[compaction.modelTriggerRatios]
"step/step-5-preview" = 0.85

[search]
provider = "auto"           # auto | step | exa | firecrawl | parallel | tavily | tinyfish | off
```

See the [customization guide](docs/customization.md), [adaptive context management](docs/context-management.md), and [Step configuration files](docs/step-configuration.md).

---

## Upstream sync, verification & security

- **Remotes**: `origin` tracks `stepfun-ai/Step-Code`; `custom` pushes to `soulwo/Step-Code-custom`. See the [upstream synchronization guide](docs/upstream-sync.md) for conflict hotspots and rollback branches.
- **Latest verified state (rechecked 2026-12-14)**:
  - Downstream version **`0.1.9`** synced to public upstream `origin/main` `e1f1f19` (0 commits behind public `main`). Note: official binary `0.2.0` (published 2026-12-12) includes features not yet pushed to public `main` (e.g., offline session import); this repository keeps `0.1.9` honestly until those commits reach public upstream.
  - Cloud CI green across the entire monorepo: `coding-agent` **5,909**, `apps/cli` **769**, `agent-core` **593**, `providers` **532**, `lark-adapter` **43**, `scripts` **37**, `telemetry` **15**, `config` **12**, `custom` **6**, `contracts` **5**, `tui` passed, standalone bundle smoke passed, Ubuntu 24.04 Linux sandbox isolation assertions all `true`.
  - Upgraded `protobufjs` to `7.6.6` (`52665d5`, 2026-12-14): workspace production audit (including `low`) and standalone sandbox lock audit report **0 vulnerabilities**, and cloud `npm audit` is green.
  - See [verification evidence](docs/verification.md) ([中文](docs/verification.zh-CN.md)) and [0.1.9 synchronization](docs/release-0.1.9.md) for full run links and uncovered boundaries.

---

## Documentation index

- [Documentation index](docs/README.md) ([中文总目录](docs/README.zh-CN.md)) · [Customization guide](docs/customization.md) ([中文](docs/customization.zh-CN.md)) · [Customization package contract](packages/custom/README.md)
- [Performance benchmarks](docs/performance.md) ([中文](docs/performance.zh-CN.md)) · [Verification evidence](docs/verification.md) ([中文](docs/verification.zh-CN.md)) · [0.1.9 sync](docs/release-0.1.9.md) · [0.1.7 sync](docs/release-0.1.7.md)
- [Adaptive context management](docs/context-management.md) · [Step configuration](docs/step-configuration.md) · [Upstream sync](docs/upstream-sync.md)
- [Troubleshooting](docs/troubleshooting.md) · [Development](docs/development.md) · [Testing](docs/testing.md) · [Contribution](contribute.md) · [Security](SECURITY.md)

## License

Released under the MIT license; see [LICENSE](LICENSE).
