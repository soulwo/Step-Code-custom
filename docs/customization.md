# Customization guide

**English** · [简体中文](customization.zh-CN.md)

Step Code Custom keeps local policy in `packages/custom`. Upstream modules retain 100% of their existing workflows and call this package through thin adapters. This keeps upstream merges clean, avoids duplicating core logic, and gives every tuning knob a single reversible configuration entry point.

![Step Code Custom architecture](assets/project-architecture.svg)

## Zero feature stripping & full reversibility

Every downstream modification follows three strict rules:

1. **No upstream features removed**: All CLI commands, flags (163-line `--help` verified against upstream `ed1d6c0`, including `--mode acp` and `--toolsearch-mode`), built-in tools (`apply_patch`, `edit-match`, etc.), protocol dialects, Plan/Subagent/Goal/Cron workflows, MCP, and Skills remain intact.
2. **Final-output parity**: Intermediate optimizations (such as throttled streaming JSON preview, bounded `stat` / session directory concurrency, or `createStepSessionListCache` scans) never alter final parsed tool arguments, sorted file lists, or visible model catalogs.
3. **Unified `=0` reversibility**: Point `STEPCODE_CUSTOM_CONFIG` at a JSON file with `streamingParseIntervalMs: 0`, `modelCatalogTtlMs: 0`, `findStatConcurrency: 0`, and `sessionScanConcurrency: 0` to restore upstream eager parsing, blocking catalog refresh, and unbounded `Promise.all` scans immediately—without rebuilding or editing code.

```json
{
  "streamingParseIntervalMs": 0,
  "modelCatalogTtlMs": 0,
  "findStatConcurrency": 0,
  "sessionScanConcurrency": 0
}
```

## Package boundaries

| Entry point | Runtime | Responsibilities |
| --- | --- | --- |
| `@step-harness/custom` | Browser-safe | Configuration, bounded concurrency (with `0` unbounded fallback & `0`/`1`-item fast paths), single-sample streaming-parse scheduling, model-catalog freshness |
| `@step-harness/custom/node` | Node.js only | Atomic file writes (mode/umask preserving), selective warning filtering, JSON configuration loading |

Do not import `@step-harness/custom/node` from browser-facing code. `pnpm run check:browser-smoke` enforces this boundary in CI.

## Upstream adapter inventory

Across `2,015` tracked repository files (`1,712` code files: `894` non-test source + `818` test files; `1,643` TypeScript files), `@step-harness/custom` is referenced by `18` external files (`10` runtime source files, `1` test file, and `7` package/workspace configs), paired with `9` targeted upstream fix/build integration files (`19` runtime/build integration files total; `packages/agent-core` core loop untouched):

| Layer | Files | Purpose |
| --- | --- | --- |
| CLI host | `apps/cli/src/main.ts`, `apps/cli/src/bun/stepcode.ts` | Async entrypoint wrapper (preserving `acpModeFactory` and Node 22 bundle compatibility), startup `loadCustomConfig()`, selective warning filter |
| Providers | `packages/providers/src/api/{anthropic-messages,openai-completions,openai-responses-shared}.ts` | Single-sample intermediate delta parse throttling (skipping repeated post-init empty deltas); final blocks delegate verbatim to upstream `parseFinalToolArguments` |
| State durability | `auth-storage.ts`, `session-manager.ts`, `stepcode-config.ts`, `sdk.ts` | Temp-file + `fsync` + atomic rename preserving POSIX modes/umask; creation-time root check in `usesDefaultSessionDir()` |
| I/O & Windows fixes | `tool-profile.ts`, `step/session.ts`, `search-web-tool.ts`, `config/migrations.ts`, `tui/terminal-image.ts` | Bounded `find_files` (32) and session-scan (8) pools (including `createStepSessionListCache`, `=0` unbounded fallback); Windows absolute glob separator fix; canonical `getStepAuthPath(env)`; Windows basename & image path fixes |
| Model catalog TTL | `model-runtime.ts`, `features/step-provider/index.ts`, `coding-agent/src/main.ts` | Persist `checkedAt` on real catalog refresh (with `withProductDefaultFirst` order preserved), retain last good cache on failure, instant warm startup with background refresh |
| Packaging & QA | `scripts/build-coding-agent-bundle.mjs`, `step/version.ts`, `package.json`, `scripts/{bench-custom,check-docs-and-svgs}.mjs` | Self-contained Node 22 ESM bundle (Windows `npm` fallback, preserved plugins without `__dirname` clash, pruned `examples/**/node_modules`), `0.1.9` version identity, `contracts`/`custom` build wiring, benchmark & docs/SVG guards |

## Configuration file

Create a JSON file outside the repository when it contains machine-specific settings, then point `STEPCODE_CUSTOM_CONFIG` at it. The CLI and Bun entrypoints load this file during startup.

Bash:

```bash
export STEPCODE_CUSTOM_CONFIG="$HOME/.stepcode/custom.json"
step
```

Windows PowerShell:

```powershell
$env:STEPCODE_CUSTOM_CONFIG = "$HOME\.stepcode\custom.json"
step
```

Example `custom.json` (showing built-in defaults):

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

Unset `STEPCODE_CUSTOM_CONFIG` to use built-in defaults. Missing keys fall back to defaults. Invalid values fail startup explicitly instead of being silently ignored.

## Defaults and behavior

| Key | Default | Behavior |
| --- | ---: | --- |
| `streamingParseIntervalMs` | `24` | Minimum milliseconds between intermediate parses of one streaming tool call. `0` restores eager intermediate parsing. |
| `streamingParseMinChars` | `128` | Minimum new characters before another intermediate parse. Must be a positive integer. |
| `findStatConcurrency` | `32` | Maximum concurrent metadata reads used by `find_files`. Non-negative integer (`0` restores unbounded `Promise.all`). |
| `sessionScanConcurrency` | `8` | Maximum concurrent project-directory scans used by `listStepSessionRoot` and `createStepSessionListCache`. Non-negative integer (`0` restores unbounded `Promise.all`). |
| `modelCatalogTtlMs` | `300000` | Fresh-cache lifetime in milliseconds (5 minutes). `0` forces a blocking startup catalog refresh. |
| `suppressedWarningPatterns` | `["SQLite"]` | Warning text fragments filtered by the CLI. Other warnings pass through. |

Final streaming tool-call blocks are always validated completely via upstream `parseFinalToolArguments`, regardless of the intermediate scheduling settings.

## Programmatic configuration

Embedding hosts can configure the same primitives in code:

```ts
import { configureCustom } from "@step-harness/custom";

configureCustom({
  streamingParseIntervalMs: 24,
  findStatConcurrency: 32,
  sessionScanConcurrency: 8,
  modelCatalogTtlMs: 300000,
});
```

Programmatic configuration replaces the active configuration with the supplied values plus defaults for omitted keys.

## Adding another customization

1. Put reusable local policy or utilities in `packages/custom`.
2. Keep browser-safe and Node-only exports separate.
3. Add or extend a small call-site adapter in the owning upstream module.
4. Add focused tests in `packages/custom/test` and the affected consumer package.
5. Run the following from the repository root:

```bash
pnpm run build:offline
pnpm run check
```

See the [package contract](../packages/custom/README.md) for the public entry points, [performance benchmarks](performance.md) for measured impact, and the [upstream synchronization guide](upstream-sync.md) for merge procedure.
