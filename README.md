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
  <a href="https://github.com/stepfun-ai/Step-Code"><img src="https://img.shields.io/badge/upstream-Step--Code%20ed1d6c0-6e56cf" alt="Synced with Step-Code"></a>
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

**Step Code Custom** is a privately maintained downstream build synced with [stepfun-ai/Step-Code](https://github.com/stepfun-ai/Step-Code) (public upstream `origin/main` `ed1d6c0` on 2026-12-22, PR #404, **0 commits behind upstream**; downstream release version honestly kept at **`0.1.9`**).

It **removes zero upstream capabilities**: every `step` command, the full 163-line `--help` contract (including `--mode acp` and `--toolsearch-mode`), interactive TUI, headless/JSON/RPC/ACP/SDK stdio modes, `apply_patch`, `/undo`, Plan/Subagent/Goal/Cron workflows, MCP, Skills, and config formats stay intact. On top of upstream, an isolated `packages/custom` package resolves real-world **streaming parser CPU spikes, blocking catalog startup waits, unbounded metadata/session I/O spikes, non-atomic state writes, Windows path & build bugs, and standalone bundle packaging bloat**.

> Maintained independently at [soulwo/Step-Code-custom](https://github.com/soulwo/Step-Code-custom). This is not the upstream project's official release page and does not distribute upstream installers.

---

## What is different from upstream (zero feature stripping)

Across `2,015` tracked repository files (`1,712` code files: `894` non-test source + `818` test files; `1,643` TypeScript files), local policy is isolated inside `packages/custom` (`9` source files split into browser-safe and Node-only entries) referenced by `18` external files (`10` runtime source files, `1` test, `7` configs) plus `9` targeted upstream fix/build integration files (`19` runtime/build integration files total; `packages/agent-core` untouched). Every tuning policy reverts individually to upstream behavior via `=0` settings in `STEPCODE_CUSTOM_CONFIG`.

| Area | Upstream baseline | Step Code Custom enhancement | Output parity / reversibility |
| --- | --- | --- | --- |
| **Isolation** | Policies scattered in runtime modules | Concentrated in `packages/custom` (browser-safe + Node-only split) | Zero features removed; clean upstream merges |
| **Streaming JSON parsing** | Re-parses full accumulated JSON on every delta | Single-sample throttling (`24ms / 128 chars`) + skips repeated post-init empty deltas; finalized blocks run upstream `parseFinalToolArguments` verbatim | **Byte-for-byte identical final args**; set `streamingParseIntervalMs = 0` to revert |
| **Model catalog startup** | Blocks every launch waiting on `{base}/v1/models` | Uses fresh cache immediately (default 5 min TTL) and refreshes asynchronously; preserves last good cache on failure | **Identical visible models**; set `modelCatalogTtlMs = 0` to revert |
| **File & session I/O** | Unbounded `Promise.all` (up to 5,000 `stat`s) & unbounded dir scans (`listStepSessionRoot`, `createStepSessionListCache`) | Bounded worker pools (`findStatConcurrency = 32`, `sessionScanConcurrency = 8`) with zero-allocation `0`/`1`-item fast paths | **Identical sorted list**; set either key to `0` to restore unbounded `Promise.all` |
| **State durability** | Direct overwrite writes | Same-directory temp file + `fsync` + atomic rename preserving POSIX file modes & `umask` | Protects `auth.json`, session JSONL, and external config from truncation |
| **Standalone bundle & Windows** | Windows direct bundle script fails without `npm_execpath`; copies redundant `examples/**/node_modules` | Cross-entrypoint Windows `npm` fallback, ESM bundle plugin retention without `__dirname` clash, prunes `examples/**/node_modules` (`256 files / 17.475 MiB`, `-62.8%` files), fixes Windows globs & `getStepAuthPath` | Bundle runs cleanly outside the source tree |
| **Production security** | Older transitive dependencies trigger advisories | Patched `axios` (`1.23.0`), `semver` (`7.8.6`), `hono` (`4.13.28`), MCP SDK, `cross-spawn`, `minimatch`, `ws`, `node-forge`, `protobufjs` (`7.6.6`) | **0 vulnerabilities (including `low`)** across workspace and standalone sandbox lock |

---

## Measured performance benchmarks

All results below were measured **same-machine on 2026-12-26** (Windows 11 x64 · Intel Core i5-12400F · 15.8 GB RAM · Node.js `v22.19.0` · pnpm `9.15.9` · commit `91d07f9` / upstream `ed1d6c0`) via `node scripts/bench-custom.mjs --json`, with output parity assertions passing (`parityVerified: true`) for every benchmark. See [Performance verification & benchmarks](docs/performance.md) for raw samples and reproduction commands.

<p align="center">
  <img src="docs/assets/performance-benchmark.svg" alt="Step Code Custom 0.1.9 same-machine measured performance benchmarks" width="1000">
</p>

| Benchmark | Upstream baseline (`=0` fallback) | Step Code Custom | Measured impact & parity |
| --- | ---: | ---: | --- |
| **Streaming parser (135 KB / 995 deltas, 2ms paced)** | 1,527.67 ms (995 parses) | **162.23 ms** (65 parses) | **-89.4% CPU (9.4× faster)**; burst `0.49 ms`; final args identical |
| **Streaming parser (300 KB / 1,983 deltas, 2ms paced)** | 8,062.56 ms (1,983 parses) | **608.06 ms** (128 parses) | **-92.5% CPU (13.3× faster)**; burst `0.71 ms`; prevents UI stalls |
| **Model catalog warm startup (800 ms delay, 5 runs)** | 871.47 ms (blocking) | **31.68 ms** (5/5 fast hits) | **-839.79 ms saved (27.5× faster)**; async background refresh |
| **`find_files` metadata `stat` (3,000 files)** | 3,000 peak inflight (21.43 ms) | **32** peak inflight (22.48 ms) | **-98.9% peak concurrency**; 3,000 sorted entries identical |
| **`createStepSessionListCache` (120 dirs / 480 sessions)** | 99.47 ms unbounded cold | **8.89 ms** warm cache hit | **11.3× faster** warm hit (`100.90 ms` bounded cold); entries identical |
| **Standalone bundle footprint (`dist/bundle`)** | 688 files / 20.435 MiB (`e1f1f19` baseline) | **256 files / 17.475 MiB** | **-62.8% files / -14.5% total size** (`examples/` `-84.7%`) |
| **Out-of-repo bundle `--version` & RPC `get_state`** | `e1f1f19` JS `10.204 MiB` (`681.83 ms` RPC) | **761.17 ms** (`--version`) / **1,492.72 ms** (RPC) | `profile:rpc --bundle`: **1,555.1 ms** *(upstream `ed1d6c0` added `@google/genai`, ACP, ToolSearch: JS `12.366 MiB`)* |

---

## Terminal at a glance

<p align="center">
  <img src="docs/assets/terminal-demo.svg" alt="Step Code Custom 0.1.9 real terminal output reference" width="1000">
</p>

Built from real `0.1.9` standalone bundle `--version`, `config check`, and 163-line `--help` output (covering `--mode acp` and `--toolsearch-mode`). Run `pnpm step --help` from a source checkout for the complete reference.

---

## Core capabilities

- **Complete coding loop & ACP dual-role** — inspect code, edit files (`edit_file`, `write_file`, `apply_patch` with `edit-match`), execute commands/tests in an interactive TUI, or integrate via `step -p`, `--mode json`, `--mode rpc`, `--mode acp` (ndjson stdio ACP v1 server + `[acp_agents]` subagent client), and `--sdk-stdio`.
- **Deferred tool loading (`ToolSearch`)** — choose `--toolsearch-mode off|auto|local|native` (`LocalToolSearch` / `DeferredToolCall` or provider-native tool references) to keep large MCP catalogs out of the initial prompt prefix.
- **Interactive prompt & file rollback (`/undo`)** — rewind the latest turn on the active branch (`conversation only` or `conversation and files`) with strict allowlist safety and goal pause protection.
- **Native compaction with evidence retention** — defaults to native summary compaction (`contextProjection = "off"`, CLM opt-in) with UTF-8 byte estimation, verbatim user message retention, deterministic evidence ledgers, anti-repetition framing, and per-model ratio triggers.
- **Tool safety, loop guard & config schemas** — refuses unfinished streamed tool arguments (`argumentsError`), catches repeated identical tool/reasoning loops, validates `config.toml` / `models.json` with built-in JSON Schemas (`step config schema`, `step config check`), and falls back to credential-free `search_web` providers (`[search] provider = "auto"`).
- **Subagent routing, background lifecycle, shared MCP & StepPage** — route subagents per task, query models via `models`, manage `/ps`, `/subagents`, `/cron`, `/goal`, `/ultracode`, share MCP connections across sessions, and publish static sites via StepPage.

---

## Architecture & isolation

<p align="center">
  <img src="docs/assets/project-architecture.svg" alt="Step Code Custom layered architecture and isolated customization layer" width="1000">
</p>

The upstream runtime keeps its strict unidirectional layering (`apps/cli → packages/coding-agent → packages/agent-core → packages/providers` plus shared `tui`, `config`, `contracts`, `telemetry`, and `lark-adapter`), while `packages/custom` encapsulates local policy behind browser-safe and Node-only entrypoints guarded in CI by `check:layer-direction`, `check:browser-smoke`, `check:node-mode-selector`, `check:public-boundary`, and `check:workspace-registry`. See the [customization guide](docs/customization.md).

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
| **Standalone self-contained bundle (recommended)** | `node packages/coding-agent/dist/bundle/step.js` | Self-contained Node 22 ESM bundle (~1.56s RPC); can be copied outside the repo |
| **Installed CLI on PATH** | `step` | Only when linked onto `PATH`; does not automatically target a source checkout |

### Sign in to the Step provider

The default entrypoint exposes one built-in provider — **Step (StepFun)** — across four region/billing profiles:

| Profile | Credential | Billing |
| --- | --- | --- |
| Step Plan (CN, [platform.stepfun.com](https://platform.stepfun.com/step-plan)) | Browser OAuth with auto-refresh | Mini / Plus / Pro / Max subscription |
| Step Plan Oversea ([platform.stepfun.ai](https://platform.stepfun.ai/step-plan)) | Browser OAuth with auto-refresh | Mini / Plus / Pro / Max subscription |
| Step Platform (CN) | API key from [platform.stepfun.com/interface-key](https://platform.stepfun.com/interface-key) | Pay per request |
| Step Platform Oversea | API key from [platform.stepfun.ai/interface-key](https://platform.stepfun.ai/interface-key) | Pay per request |

Run `/login` or `step login`, or supply `STEP_API_KEY` / `--api-key`. Credentials are atomically stored in `~/.stepcode/auth.json`; inspect with `/status` or `step login status --json`, clear with `/logout` or `step logout`.

### Quick commands & shortcuts

```bash
step                                             # Interactive TUI
step -p "Inspect the architecture and tests."    # Headless prompt and exit
step --mode acp                                  # Run as an ACP v1 stdio server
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

- **Unified `=0` rollback to upstream native behavior**: set `streamingParseIntervalMs: 0`, `modelCatalogTtlMs: 0`, `findStatConcurrency: 0`, or `sessionScanConcurrency: 0` individually without rebuilding.
- **Adaptive context, tool search & search settings** (`~/.stepcode/config.toml`):

```toml
[compaction]
contextProjection = "off"   # Native summary compaction default; opt into "clm-v1" as needed
triggerRatio = 0.90         # 0.50 .. 0.95

[compaction.modelTriggerRatios]
"step/step-5-preview" = 0.85

[tools]
tool_search_mode = "off"    # off | auto | local | native

[search]
provider = "auto"           # auto | step | exa | firecrawl | parallel | tavily | tinyfish | off
```

See the [customization guide](docs/customization.md), [adaptive context management](docs/context-management.md), and [Step configuration files](docs/step-configuration.md).

---

## Upstream sync, verification & security

- **Remotes**: `origin` tracks `stepfun-ai/Step-Code`; `custom` pushes to `soulwo/Step-Code-custom`. See the [upstream synchronization guide](docs/upstream-sync.md) for conflict hotspots and rollback branches (`backup/pre-sync-audit-20261226`).
- **Latest verified state (2026-12-26)**:
  - Downstream version **`0.1.9`** (`package.json` & `STEPCODE_FALLBACK_VERSION`) is synced cleanly to public upstream `origin/main` `ed1d6c0` (2026-12-22, PR #404, 0 commits behind public `main`; public `origin/main` still carries `0.1.0`). Official binary `0.3.0` (`2026-12-22T08:49:44.721Z`, Windows x64 SHA256 `f69a519361b94e8e326d75d6761030e96efcb6147ca434707f1c0eb9c9919fa`) still contains un-pushed items (`docs/session-import.md`, 15 doc diffs, internal GitLab repository address metadata), so downstream keeps `0.1.9` honestly until public source parity.
  - **Security advisories resolved (2026-12-26)**: Resolved `axios` (`1.20.0 → 1.23.0`), `semver` (`7.8.0 → 7.8.6`), and `hono` (`4.13.23 → 4.13.28`) after scheduled cloud `npm audit` failed from `2026-12-16` (`49707647775`) through `2026-12-25` (`51804823059`). Both `pnpm audit --prod --audit-level low` (including newly merged `@google/genai@2.32.0` and `@agentclientprotocol/sdk@1.4.0`) and the standalone sandbox lock audit report **0 vulnerabilities**.
  - **Local full verification passed (2026-12-26)**: `build:offline`, direct `node scripts/build-coding-agent-bundle.mjs`, `pnpm run check` (Biome + `tsgo` + 21+ guards), `node scripts/check-docs-and-svgs.mjs` (0 broken links/SVGs), `@step-harness/custom` (`8/8` + 1 Win32 skip), `step-session-wrapper` (`13/13`), controlled `bench-custom.mjs` parity benchmarks, and out-of-repo bundle `--version` / RPC `get_state` all passed. Live post-push cloud CI and `npm audit` results appear on the repository Actions page and badges above.
  - See [verification evidence](docs/verification.md) ([中文](docs/verification.zh-CN.md)) and [0.1.9 synchronization](docs/release-0.1.9.md) for historical cloud run baselines (`49198764447` @ 2026-12-14) and environment boundaries.

---

## Documentation index

- [Documentation index](docs/README.md) ([中文总目录](docs/README.zh-CN.md)) · [Customization guide](docs/customization.md) ([中文](docs/customization.zh-CN.md)) · [Customization package contract](packages/custom/README.md)
- [Performance benchmarks](docs/performance.md) ([中文](docs/performance.zh-CN.md)) · [Verification evidence](docs/verification.md) ([中文](docs/verification.zh-CN.md)) · [0.1.9 sync](docs/release-0.1.9.md) · [0.1.7 sync](docs/release-0.1.7.md)
- [ACP support](docs/acp.md) · [Undoing the latest prompt](docs/prompt-undo.md) · [Adaptive context management](docs/context-management.md) · [Step configuration](docs/step-configuration.md) · [Upstream sync](docs/upstream-sync.md)
- [Troubleshooting](docs/troubleshooting.md) · [Development](docs/development.md) · [Testing](docs/testing.md) · [Contribution](contribute.md) · [Security](SECURITY.md)

## License

Released under the MIT license; see [LICENSE](LICENSE).
