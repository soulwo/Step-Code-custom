# Verification evidence

**English** · [简体中文](verification.zh-CN.md)

This page records the verified downstream state as of **2026-12-26** (local full-tree verification after merging public upstream `ed1d6c0` and applying pure-uplift & security updates). Live cloud CI and `npm audit` status after pushing appear on the repository's GitHub Actions page and README badges.

## Current baseline & dual-source alignment

- **Downstream release**: `0.1.9` (`package.json` `"version"` and `STEPCODE_FALLBACK_VERSION` both `0.1.9`; source CLI, `apps/cli/dist/main.js`, and standalone `dist/bundle/step.js` all output `0.1.9`)
- **Public upstream source baseline**: `origin/main` = `ed1d6c0` (`Merge pull request #404 from stepfun-ai/chore/opensource-main-promotion-20261222`, +32 commits over `e1f1f19`, **0 commits behind public `origin/main`**; public `origin/main` source manifest still declares `0.1.0`)
- **Key downstream commits**:
  - `750a168`: `chore(sync): merge origin/main ed1d6c0 and patch prod advisories`
  - `91d07f9`: `perf(custom): optimize streaming schedule, zero-fallback concurrency, and standalone bundle`
- **Rollback branch preserved**: `backup/pre-sync-audit-20261226` (pointing to pre-sync `9a35e63`)
- **Official binary channel check (2026-12-26)**:
  - `https://static-openapi.stepfun.com/stepcode/latest.json` published **`0.3.0`** on `2026-12-22T08:49:44.721Z`.
  - Windows x64 archive `step-0.3.0-windows-x64.zip` matched SHA256 `f69a519361b94e8e326d75d6761030e96efcb6147ca434707f1c0eb9c9919fa`, and `step.exe --version` returned `0.3.0` with CLI flags matching `ed1d6c0` (`--mode acp`, `--toolsearch-mode`, `--tui-mode`, `--approve/-a`, `--update-check`).
  - File-level diff confirms `0.3.0` still carries items not yet pushed to public `origin/main` (including `docs/session-import.md`, 15 documentation differences under `docs/`, and internal GitLab repository address metadata in its packaged `package.json`). Therefore, this repository honestly retains `0.1.9` rather than inflating the version label until public source parity exists.

## Security remediation & cloud history

- **Historical cloud baseline (2026-12-14)**: Main CI `49198764447` / `49198047658` and `npm audit` `49198058597` passed at `e1f1f19`.
- **Scheduled audit failures (2026-12-16 to 2026-12-25)**: Cloud `npm audit` failed continuously from Run `49707647775` (2026-12-16) through Run `51804823059` (2026-12-25) due to newly disclosed upstream dependency advisories.
- **2026-12-26 remediation (all 4 advisories resolved to 0 vulnerabilities)**:
  - `axios`: `1.20.0 → 1.23.0` override (`GHSA-6746-99mh-37fc` High, `GHSA-26pv-57r2-4g6r` Moderate)
  - `semver`: `7.8.0 → 7.8.6` (`GHSA-rfgr-cjwv-66j6` Moderate)
  - `hono`: `4.13.23 → 4.13.28` override (`GHSA-fchq-xxfc-3c5m` Low)
  - Covered newly merged `@google/genai@2.32.0` and `@agentclientprotocol/sdk@1.4.0` dependency trees.

## Upstream & custom behavior verified (`ed1d6c0` + M2)

- **Merged upstream features**: Dual-role ACP mode (`--mode acp`, `[acp_agents]`, `docs/acp.md`), deferred tool loading (`ToolSearch`, `--toolsearch-mode`, `LocalToolSearch`/`DeferredToolCall`), `apply_patch` & `edit-match` (replacing `find_tools`), interactive `/undo` (`docs/prompt-undo.md`), `createStepSessionListCache`, `step login`/`logout` & `step_plan_oversea`, StepPage plugin & shared MCP connection pool, and strengthened source/boundary guards (`check:node-mode-selector`, `check:public-boundary`, `check:no-observability`, sharded `test.sh`).
- **M2 pure-uplift & reversibility**:
  - Single-sample config/timestamp reads in `parseStreamingWithSchedule` plus skipping repeated post-init empty deltas (`intervalMs > 0` and `final = false`; first call, `final = true`, and `intervalMs = 0` always parse).
  - Unified `=0` fallback semantics across `streamingParseIntervalMs`, `modelCatalogTtlMs`, `findStatConcurrency`, and `sessionScanConcurrency` (with zero-allocation `0`/`1`-item fast paths in `mapWithConcurrency`).
  - Wired `createStepSessionListCache` directory scanning through `sessionScanConcurrency`.
  - Fixed Windows `npm_execpath` cross-entrypoint `ENOENT` in `scripts/build-coding-agent-bundle.mjs`, retained esbuild plugins without `__dirname` redeclaration conflicts, and pruned non-runtime `examples/**/node_modules` (`dist/bundle` reduced from `688 files / 20.435 MiB` to `256 files / 17.475 MiB`).

## Local full verification results (2026-12-26 · Windows 11 x64 · Node `v22.19.0`)

| Check / suite | Command | Result | Key details |
| --- | --- | --- | --- |
| Offline full build | `corepack.cmd pnpm run build:offline` | **PASS** | All workspace packages built; `dist/bundle` built (`256 files / 17.475 MiB`; JS `35 files / 12.366 MiB`) |
| Direct bundle script | `node scripts/build-coding-agent-bundle.mjs` | **PASS** | Runs cleanly on Windows without `npm_execpath` (`0` `ENOENT`) |
| Full static & boundary guards | `corepack.cmd pnpm run check` | **PASS** | Biome (1,516 files), `tsgo --noEmit`, 21+ guards (`check:public-boundary`, `check:node-mode-selector`, `check:config-schema`, `check:browser-smoke`, etc.) |
| Docs & SVG verification | `node scripts/check-docs-and-svgs.mjs` | **PASS** | 46 Markdown files & 6 SVGs verified: inline/reference/autolink targets & anchors, Windows `\` rejection, and comment-safe SVG `&`/`NaN`/`--` checks |
| Workspace prod audit (low & moderate) | `corepack.cmd pnpm audit --prod --audit-level low` | **PASS** | `No known vulnerabilities found` (0 vulnerabilities including `low`) |
| Standalone sandbox lock audit | `npm.cmd --prefix "packages/coding-agent/examples/extensions/sandbox" audit --workspaces=false --audit-level low` | **PASS** | `found 0 vulnerabilities` |
| `@step-harness/custom` unit tests | `corepack.cmd pnpm --filter @step-harness/custom test` | **PASS** | `8 passed \| 1 skipped (9)` (1 skip is POSIX file-mode test on Win32) |
| `step-session-wrapper` unit tests | `corepack.cmd pnpm --filter @step-harness/coding-agent test -- test/step-session-wrapper.test.ts` | **PASS** | `13 passed (13)` (covers `createStepSessionListCache` bounded concurrency) |
| Script test suite | `corepack.cmd pnpm run test:scripts` | **73 pass / 1 env fail / 4 skip** | `check-docs-and-svgs.test.mjs` `7/7` passed (including `--self-test` & live repo scan); single failure is upstream `scripts/release-bundle.test.mjs:467` invoking hardcoded `/bin/sh` on Windows (`null !== 0`) |
| Controlled parity benchmarks | `node scripts/bench-custom.mjs --json` | **PASS** | All `parityVerified: true` (`135 KB` `-89.4%` CPU, `300 KB` `-92.5%` CPU, catalog warm hit `31.68 ms` / `27.5×`, `find_files` peak `32` `-98.9%`, `createStepSessionListCache` warm hit `8.89 ms`) |
| In-repo RPC bundle profile | `corepack.cmd pnpm run profile:rpc --bundle --runs 5 --warmup 2 --isolated-agent-dir --skip-build` | **PASS** | `median = 1555.1 ms` |
| Out-of-repo standalone bundle | `node step.js --version` (10 runs) & `--mode rpc` `get_state` (1+10 runs) | **PASS** | `--version` prints `0.1.9` (`median = 761.17 ms`); RPC `get_state` response `median = 1492.72 ms` |

Local full verification passed on **2026-12-26**; live cloud CI and `npm audit` workflow results after pushing are available directly on the repository's Actions page and README badges.

## Cloud CI & audit snapshot (`ed1d6c0` · Run `51907806509` & `51907852543` @ 2026-12-26)

| Package or scenario | Result |
| --- | --- |
| `scripts` / `custom` / `contracts` / `config` / `telemetry` / `lark-adapter` | 73 (+5 skip) / 9 / 5 / 12 / 15 / 43 passed |
| `pi-tui` / `providers` / `agent-core` / `coding-agent` / `apps/cli` | 1,245 / 643 (+6 skip) / 596 (+1 skip) / 6,900 (+59 skip) / 808 passed |
| Standalone bundle smoke & Linux sandbox smoke (`ubuntu-24.04` / Node 22) | Passed (`allowedWrite=true`, `deniedWrite=true`, `deniedNetwork=true`) |
| Cloud `npm audit` ([run 51907852543](https://github.com/soulwo/Step-Code-custom/actions/runs/51907852543)) | Passed (`No known vulnerabilities found`) |

## Boundaries and CI notes

- Earlier CI run `47886250753` hit a host boundary on `ubuntu-26.04` (`bubblewrap 0.11.1`, `apply-seccomp` exiting `126 Permission denied`); CI remains pinned to `ubuntu-24.04` LTS with `sudo "$(which node)"` (Node 22).
- On Windows hosts with Git Bash, `scripts/release-bundle.test.mjs:467` checks `commandAvailable("bash", "--version")` then executes hardcoded `/bin/sh`, producing `ENOENT` under Win32 `CreateProcess`.
- This snapshot does not claim coverage for a real Bun runtime, macOS sandbox execution, unprivileged Linux sandbox setup across arbitrary distributions, production Step/Lark/remote MCP services, or crash-durability semantics beyond existing tests.
