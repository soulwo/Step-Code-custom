# Step Code 0.1.9 synchronization

> **Historical baseline note (历史基线说明)**: This page preserves the `0.1.9` initial synchronization snapshot (when public `origin/main` was at `e1f1f19`). Public upstream has since advanced to `ed1d6c0` (2026-12-22) and is fully merged into this downstream repository while keeping version `0.1.9` honestly aligned; see [Verification evidence](verification.md) and [CHANGELOG](../CHANGELOG.md) for current `2026-12-26` evidence.

This page maps the official 0.1.9 release (and upstream `main` through `e1f1f19`, covering changes shipped after 0.1.7 including 0.1.8 and 0.1.9) to the downstream source and its verification.

## Official release evidence

- Official manifest: <https://static-openapi.stepfun.com/stepcode/0.1.9/manifest.json> (`generatedAt: 2026-12-02T12:16:14.834Z`; prior 0.1.8 manifest generated `2026-11-20T06:38:42.190Z`)
- Official Windows x64 archive SHA256: `22ab37640a09279f90e562da180fc245d893b51c5735f2f3799d1b460943d543`
- The downloaded archive matched that checksum, and its `step.exe --version` returned `0.1.9`.
- The official binary's complete `--help` output (162 lines) matched the downstream standalone bundle output line-for-line.

## Major upstream changes synchronized (`372f1f6..e1f1f19`, 56 commits)

| Area | Upstream behavior and verification |
| --- | --- |
| Compaction defaults, retention, and evidence ledger | Native summary compaction is now the default (`contextProjection = "off"`, CLM opt-in); prompt estimation counts UTF-8 bytes; overflow detection covers unnamed gateway errors; compaction retains verbatim user messages, deterministic evidence ledgers, and anti-repetition framing with `triggerRatio = 0.9` default restored. Covered by the compaction test suites. |
| Tool-argument safety and loop guard | Unfinished streamed tool arguments fail closed with `argumentsError` instead of executing truncated writes; output-limit truncation without usable output fails explicitly; repeated identical tool-call batches are noticed and stopped. Providers continue using custom intermediate throttling while delegating final parsing to `parseFinalToolArguments`. |
| Web search fallback | `[search] provider = "auto"` (and `STEPCODE_SEARCH_PROVIDER`) walks Step search when a credential resolves and falls back to credential-free providers otherwise. Downstream retains canonical `~/.stepcode/auth.json` lookup (`getStepAuthPath`) and host-isolated scenario tests. |
| Configuration schemas and validation | Ships generated JSON Schemas for `config.toml` and `models.json` (`step config schema`, `step config init`) and `step config check`, enforced in `pnpm run check:config-schema`. Verified on the relocated standalone bundle. |
| Subagent routing, labels, and execution traces | Subagent calls accept explicit `model` routes (blank treated as inherited) and optional short labels; added the `models` tool, `AgentSession.submit`, session execution tracing, and child-session call linkage. |
| Step model queueing and attribution | Queues Step model requests when the server asks to wait (`createStepModelQueueFactory`), reads `max_output_tokens`, sends client product identity in provider `User-Agent`, and sends first-party `x-session-id`. |
| Runtime date context and child-process isolation | Refreshes dates through runtime context without rewriting legacy cached prompts (`runtimeDateContext: true`), expands up to five leading `/skill:` commands, and starts child processes without inheriting Electron Node mode (`check:node-mode-selector`). |
| Production dependency security | Upgraded `@modelcontextprotocol/sdk` (`1.32.2`), `cross-spawn` (`7.1.2`), `minimatch` (`11.0.10`), `ws` (`8.23.1`), `node-forge` (`1.4.4`), `hono` (`4.13.23`), and `@hono/node-server` (`2.1.11`), reducing workspace production vulnerabilities from 18 to 0. |

## Version and documentation updates

- The root `package.json` version and `STEPCODE_FALLBACK_VERSION` are both `0.1.9`; source CLI, `apps/cli/dist/main.js`, and the standalone bundle all print `0.1.9`.
- English and Chinese README badges, feature highlights, and terminal descriptions are updated to `0.1.9`.
- `docs/assets/terminal-demo.svg` is updated to `0.1.9` with the real `step config check` and `step config schema` entries.
- `CHANGELOG.md` and [Verification evidence](verification.md) record the full cloud test totals and boundaries.

## Review boundary

This page records that the official 0.1.9 binary was checksum-verified and executed, the CLI contract matched verbatim, all 56 upstream commits through `e1f1f19` were merged with custom primitives preserved, production vulnerabilities were patched to zero, and the downstream tree passed full local and cloud CI checks independently.
