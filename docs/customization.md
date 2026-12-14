# Customization guide

**English** · [简体中文](customization.zh-CN.md)

Step Code Custom keeps local policy in `packages/custom`. Upstream modules retain 100% of their existing workflows and call this package through thin adapters. This keeps upstream merges clean, avoids duplicating core logic, and gives every tuning knob a single reversible configuration entry point.

![Step Code Custom architecture](assets/project-architecture.svg)

## Zero feature stripping & full reversibility

Every downstream modification follows three strict rules:

1. **No upstream features removed**: All CLI commands, flags (162-line `--help` verified identical to official `0.1.9`), built-in tools, protocol dialects, Plan/Subagent/Goal/Cron workflows, MCP, and Skills remain intact.
2. **Final-output parity**: Intermediate optimizations (such as throttled streaming JSON preview or bounded `stat` concurrency) never alter final parsed tool arguments, sorted file lists, or visible model catalogs.
3. **One-file reversibility**: Point `STEPCODE_CUSTOM_CONFIG` at a JSON file with `streamingParseIntervalMs: 0` and `modelCatalogTtlMs: 0` to restore upstream eager parsing and blocking catalog refresh immediately—without rebuilding or editing code.

```json
{
  "streamingParseIntervalMs": 0,
  "modelCatalogTtlMs": 0
}
```

## Package boundaries

| Entry point | Runtime | Responsibilities |
| --- | --- | --- |
| `@step-harness/custom` | Browser-safe | Configuration, bounded concurrency, streaming-parse scheduling, model-catalog freshness |
| `@step-harness/custom/node` | Node.js only | Atomic file writes (mode/umask preserving), selective warning filtering, JSON configuration loading |

Do not import `@step-harness/custom/node` from browser-facing code. `pnpm run check:browser-smoke` enforces this boundary in CI.

## Upstream adapter inventory

Across 1,355 source files in the monorepo, custom runtime logic touches only targeted call sites:

| Layer | Files | Purpose |
| --- | --- | --- |
| CLI host | `apps/cli/src/main.ts`, `apps/cli/src/bun/stepcode.ts` | Async entrypoint wrapper (eliminates Node 22 bundle syntax conflict), startup `loadCustomConfig()`, selective warning filter |
| Providers | `packages/providers/src/api/{anthropic-messages,openai-completions,openai-responses-shared}.ts` | Intermediate delta parse throttling; final blocks delegate verbatim to upstream `parseFinalToolArguments` |
| State durability | `auth-storage.ts`, `session-manager.ts`, `stepcode-config.ts`, `sdk.ts` | Temp-file + `fsync` + atomic rename preserving POSIX modes/umask; creation-time root check in `usesDefaultSessionDir()` |
| I/O & Windows fixes | `tool-profile.ts`, `step/session.ts`, `search-web-tool.ts`, `config/migrations.ts`, `tui/terminal-image.ts` | Bounded `find_files` (32) and session-scan (8) pools; Windows absolute glob separator fix; canonical `getStepAuthPath(env)`; Windows basename & image path fixes |
| Model catalog TTL | `model-runtime.ts`, `features/step-provider/index.ts`, `coding-agent/src/main.ts` | Persist `checkedAt` on real catalog refresh, retain last good cache on failure, instant warm startup with background refresh |
| Packaging | `scripts/build-coding-agent-bundle.mjs`, `step/version.ts`, `package.json` | Self-contained Node 22 ESM bundle (Lark ESM entry, Lodash Node builtin shim, copied assets), `0.1.9` version identity, `contracts`/`custom` build wiring |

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
| `findStatConcurrency` | `32` | Maximum concurrent metadata reads used by `find_files`. Must be a positive integer. |
| `sessionScanConcurrency` | `8` | Maximum concurrent project-directory session scans. Must be a positive integer. |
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
