# Step Code Custom 中文文档总目录

[English](README.md) · **简体中文**

本目录汇总 Step Code Custom 当前有效的使用、定制、性能实测、验证证据与上游维护文档。仓库内保留的历史研究笔记仅作背景参考，不代表当前运行时行为。

## 核心入门与中文指南

- [中文项目首页](../README.zh-CN.md) — 与官方区别、实测性能对比、核心能力、安装运行与自定义配置。
- [English README](../README.md) — 英文项目首页与英文展示图。
- [定制指南（中文）](customization.zh-CN.md)（[English](customization.md)）— 零阉割原则、18 处引用与 19 个接入点清单、`packages/custom` 双入口与一键还原方法。
- [性能验证与实测报告（中文）](performance.zh-CN.md)（[English](performance.md)）— 同机同条件基准原始数据、输出一致性校验与复现命令。
- [验证证据与最新状态（中文）](verification.zh-CN.md)（[English](verification.md)）— 上游源码基线（`ed1d6c0`）、官方二进制发布对照（`0.3.0`）、本地验证与安全审计实据。
- [0.1.9 同步说明](release-0.1.9.md) · [0.1.7 同步说明](release-0.1.7.md) — 历史同步发布核验与逐项功能映射。
- [自适应上下文管理](context-management.md) — 原生摘要压缩默认化、UTF-8 字节估算、比例触发与响应空间保护。
- [Step 配置文件参考](step-configuration.md) — 全局/项目 `config.toml`、`models.json` Schema、权限、`--mode acp` 与运行行为。
- [故障排查](troubleshooting.md) — 安装、构建、CI/审计排查、Windows 限制与本地数据管理。
- [命令权限规则](command-permissions.md) — 命令匹配与审批机制。

## 定制与上游维护

- [定制包契约](../packages/custom/README.md) — `@step-harness/custom` 与 `@step-harness/custom/node` 公开接口约定。
- [上游同步指南](upstream-sync.md) — 双远程配置、合并冲突热点、回退分支规范与验证命令。
- [开发指南](development.md) · [测试指南](testing.md) — 源码事实来源、编码规范与测试策略。

## 运行时与编排参考

- [目标生命周期](goal-lifecycle.md) · [计划审批机制](plan-approval.md) · [长任务与编排工作流](plan-loop-cron-workflow-hoh.md)
- [多代理与后台生命周期](orchestration-lifecycle.md) · [ACP 支持](acp.md) · [提示词撤销（`/undo`）](prompt-undo.md)
- [完成校验](completion-check.md) · [压缩完整性](compaction-integrity.md) · [TUI 渲染管线](tui-rendering-pipeline.md)
- [运行时信息](runtime-info.md) · [飞书 / Lark 适配](lark-connection.md) · [开源边界说明](open-source-status.md)

## 项目规范

- [架构与模块约束](../AGENTS.md) · [下游贡献指南](../contribute.md) · [安全政策](../SECURITY.md) · [第三方来源说明](THIRD_PARTY_PROVENANCE.md)
