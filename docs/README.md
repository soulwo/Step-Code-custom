# Step Code Custom documentation

**English** · [简体中文](README.zh-CN.md)

Use this index for current product and maintenance documentation. Historical research notes remain in the repository for context, but they do not define current behavior.

## Start here

- [Project overview and installation](../README.md) — features, source installation, sign-in, examples, shortcuts, and verification.
- [中文项目说明](../README.zh-CN.md) — 项目特性、安装、使用示例与定制入口。
- [Step configuration files](step-configuration.md) — global and project TOML settings, credentials, permissions, environment variables, and runtime behavior.
- [Adaptive context management](context-management.md) — native summary compaction defaults, UTF-8 byte estimation, ratios, and response headroom.
- [Performance verification & benchmarks](performance.md) — same-machine measured comparisons, raw samples, and reproducible RPC profiling.
- [Verification evidence](verification.md) — latest upstream baseline, real entrypoint/RPC results, cloud test totals, and coverage boundaries.
- [Step Code 0.1.9 synchronization](release-0.1.9.md) — latest official 0.1.9 release evidence and upstream sync mapping.
- [Step Code 0.1.7 synchronization](release-0.1.7.md) — earlier 0.1.7 official release evidence and feature-by-feature mapping.
- [Troubleshooting](troubleshooting.md) — installation, commands, CI, audits, and platform limitations.
- [Command permissions](command-permissions.md) — command matching and approval behavior.

## Customize and maintain

- [Customization guide](customization.md) — package boundaries, configuration defaults, JSON setup, and extension workflow.
- [Customization package contract](../packages/custom/README.md) — public entry points and merge constraints for `packages/custom`.
- [Upstream synchronization](upstream-sync.md) — remote layout, private commits, upstream merges, conflict review, and validation.
- [Development guide](development.md) — source-of-truth rules, coding conventions, ownership, and review practices.
- [Testing guide](testing.md) — selecting and interpreting validation.

## Runtime and workflow reference

- [Goal lifecycle](goal-lifecycle.md) — persistent objective behavior.
- [Plan approval](plan-approval.md) — plan-mode proposal and approval behavior.
- [Plan, loop, cron, and hands-off workflow](plan-loop-cron-workflow-hoh.md) — longer-running workflow semantics.
- [Orchestration lifecycle](orchestration-lifecycle.md) — multi-agent and background execution.
- [ACP support](acp.md) — dual-role Agent Client Protocol v1 server (`--mode acp`) and `[acp_agents]` subagent client.
- [Undoing the latest prompt](prompt-undo.md) — `/undo` conversation and workspace file rollback safety.
- [Completion checks](completion-check.md) — completion verification behavior.
- [Session compaction integrity](compaction-integrity.md) — compaction and session-state integrity.
- [TUI rendering pipeline](tui-rendering-pipeline.md) — terminal rendering behavior.
- [Runtime information](runtime-info.md) — runtime metadata and reporting.
- [Feishu/Lark connection](lark-connection.md) — optional external adapter configuration.
- [Open-source repository status](open-source-status.md) — public-source boundary and `check:public-boundary` scope.

## Project policies

- [Architecture and module instructions](../AGENTS.md) — package responsibilities and dependency boundaries.
- [Contribution guide](../contribute.md) — downstream contribution workflow.
- [Security policy](../SECURITY.md) — security reporting and extension considerations.
- [Third-party provenance](THIRD_PARTY_PROVENANCE.md) — third-party source and provenance notes.
