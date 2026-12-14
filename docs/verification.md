# Verification evidence

**English** · [简体中文](verification.zh-CN.md)

This page records the latest verified downstream state (rechecked **2026-12-14**). It is a dated snapshot, not a replacement for the live CI badges or the checks required for future changes.

## Current baseline

- Downstream release: `0.1.9`
- Upstream merge commit: `95bd2f0` (`Merge remote-tracking branch 'origin/main' (sync 0.1.9)`)
- Security advisory patch commits: `07ca1a8` (18 → 0 vulns) & `52665d5` (`protobufjs` `7.6.5 → 7.6.6`, resolving `GHSA-vr58-973w-rrxh` and `GHSA-85hq-9rm8-3w8q` to 0 vulns including `low`)
- CI runner alignment commit: `6a01931` (`ci: pin Ubuntu 24.04 LTS and Node 22 for sandbox smoke`)
- Public upstream baseline: `e1f1f19` (`fix(coding-agent): refresh dates without rewriting legacy prompts (#393)`, 0 commits behind public `origin/main`)
- Official release manifest note (2026-12-14): official `latest.json` published `0.2.0` on `2026-12-12T02:49:23.991Z` (Windows x64 SHA256 `9e5777f4af7c4e1e83d1e5d6a2b21b69042ebbf8e40ad17abf6d610122b1e333` verified; 162-line `--help` identical), but package diff confirms `0.2.0` includes code/docs not yet pushed to public `stepfun-ai/Step-Code` `main` (e.g., `docs/session-import.md`). Downstream stays honestly at `0.1.9` until public upstream publishes those commits.
- Main CI: [run 47888069509](https://github.com/soulwo/Step-Code-custom/actions/runs/47888069509) & post-patch [run 49198047658](https://github.com/soulwo/Step-Code-custom/actions/runs/49198047658)
- Production dependency audit (2026-12-14): [run 49198058597](https://github.com/soulwo/Step-Code-custom/actions/runs/49198058597) (0 vulnerabilities including `low`)

## Upstream behavior reviewed

- Native summary compaction defaults (`contextProjection = "off"`), UTF-8 byte estimation, verbatim user message retention, deterministic evidence ledgers, anti-repetition framing, and `triggerRatio = 0.9` default.
- Unfinished streamed tool arguments fail closed with `argumentsError`; repeated identical tool batches are noticed and stopped; truncated output without a usable answer terminates explicitly.
- Credential-free web search fallback chain (`[search] provider = "auto"`) with host-isolated scenario coverage.
- Editor JSON Schemas (`config.schema.json`, `models.schema.json`), `step config schema`, `step config check`, and `pnpm run check:config-schema`.
- Subagent per-task model routing (blank treated as inherited), short task labels, `models` tool, `AgentSession.submit`, execution trace recording, and child-session linkage.
- Step server-requested model queueing, `max_output_tokens` parsing, provider `User-Agent` product attribution, and first-party `x-session-id` headers.
- Runtime date refresh without rewriting legacy cached prompts, multi-leading `/skill:` expansion, and Electron Node-mode stripped child process launches (`check:node-mode-selector`).
- Previously verified command outcomes, Plan session facts, background process ownership/cleanup, session-bound schedules, and live Git runtime context remain intact.

## Custom behavior rechecked

- Custom JSON configuration loads through the real CLI and relocated standalone bundle; invalid values still reject startup.
- Successful Step catalog refreshes persist models and `checkedAt`; offline and failed refreshes retain usable state while preserving `userAgent` attribution in `ModelRuntime`.
- Session directories use their creation-time root context rather than matching only final path components.
- `search_web` continues resolving canonical `~/.stepcode/auth.json` (`getStepAuthPath`) alongside upstream's free-provider fallback chain.
- Provider streaming retains custom intermediate parse throttling (`@step-harness/custom`) while delegating finalized tool arguments to upstream `parseFinalToolArguments`.
- Atomic state replacement, bounded find/session I/O, Windows absolute glob handling after startup-directory deletion, and the isolated `packages/custom` dual-entry layer remain connected.
- Standalone bundles retain their ESM entry, module compatibility shims, themes, templates, and self-contained runtime assets.

## Real execution evidence

The final merged and security-patched tree passed:

```bash
pnpm run check
pnpm run build:offline
pnpm audit --prod --audit-level moderate
```

After the 0.1.9 synchronization:

- Source CLI (`pnpm step --version`), `apps/cli/dist/main.js`, and `packages/coding-agent/dist/bundle/step.js` all return `0.1.9`.
- The standalone bundle's complete `--help` output matches the official Windows x64 `0.1.9` binary line-for-line.
- A copy of the standalone bundle relocated outside the source tree passed `--version`, `config schema config`, `config check`, valid/invalid `STEPCODE_CUSTOM_CONFIG`, and real RPC `get_state` (1074.3ms post-patch).
- The standalone Windows process-lifecycle smoke passed again: `WINDOWS_PROCESS_LIFECYCLE {"ownerAStopped":true,"ownerBPreservedThenStopped":true,"registry":"isolated"}`.
- Both workspace production audit (`pnpm audit --prod --audit-level moderate`) and the standalone sandbox example lock audit report `0` vulnerabilities.

## Final cloud test totals (Run `47888069509`)

| Package or scenario | Result |
| --- | --- |
| scripts | 37 passed |
| custom | 6 passed |
| contracts | 5 passed |
| config | 12 passed |
| telemetry | 15 passed |
| lark-adapter | 43 passed |
| tui | Passed |
| providers | 532 passed, 6 skipped |
| agent-core | 593 passed, 1 skipped |
| coding-agent | 5909 passed, 56 skipped |
| apps/cli | 769 passed |
| Standalone bundle smoke | Passed (`METRIC startup_time_ms=4003.1`) |
| Linux sandbox smoke (`ubuntu-24.04` / Node 22) | Passed: `allowedWrite=true`, `deniedWrite=true`, `deniedNetwork=true` |
| Production `npm audit` (`49198058597`, 2026-12-14) | Passed (0 vulnerabilities including `low`) |

## Boundaries and CI notes

- Earlier CI run `47886250753` ran after GitHub shifted `ubuntu-latest` to `ubuntu-26.04` (`bubblewrap 0.11.1`, system Node 24 under `sudo --preserve-env=PATH`), where `@anthropic-ai/sandbox-runtime@0.0.26`'s `apply-seccomp` exited with `126 Permission denied` inside `bwrap`. CI is pinned to `ubuntu-24.04` LTS and explicitly invokes `sudo "$(which node)"` (Node 22) without weakening any sandbox assertion. `ubuntu-26.04` sandbox compatibility remains an open environment boundary.
- This snapshot does not claim coverage for a real Bun runtime, macOS sandbox execution, unprivileged Linux sandbox setup on every distribution, production Step/Lark/remote MCP services, crash-durability semantics beyond existing tests, or performance improvements without a matched baseline.

For future changes, run the focused behavior tests first, then repeat the complete checks. A green historical report does not validate a newer commit.
