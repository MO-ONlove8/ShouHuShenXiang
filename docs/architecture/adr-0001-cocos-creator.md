# ADR-0001 · 正式客户端采用 Cocos Creator 3.8.8 与 TypeScript

## Status

Accepted

## Date

2026-12-15

## Last Verified

2026-12-15 · 对照本机工具链、官方 3.8 手册和 T1 诊断导出。未作正式内容真机验收。

## Decision Makers

项目负责人确认采用 T1 推荐的 Cocos Creator 方案。引擎程序员已复核。技术总监于 2026-12-15 按负责人本轮决定登记，仅覆盖正式客户端引擎版本与脚本语言。

## Summary

为微信和抖音小游戏首关确定统一的客户端制作工具与语言。采用 Cocos Creator 3.8.8 与 TypeScript，便于以现有双端导出、规则表及回放验证移植结果。

## Engine Compatibility

| Field | Value |
| --- | --- |
| **Engine** | Cocos Creator 3.8.8 |
| **Domain** | Core / Scripting |
| **Layer** | Foundation |
| **Knowledge Risk** | HIGH |
| **References Consulted** | [引擎版本](../engine-reference/cocos/VERSION.md)、[版本变化](../engine-reference/cocos/breaking-changes.md)、[旧接口](../engine-reference/cocos/deprecated-apis.md)、[脚本指南](https://docs.cocos.com/creator/3.8/manual/zh/scripting/index.html)、[本机安装与版本核查](../../production/technical/t1-2026-12-15/engine-options.md) |
| **Post-Cutoff APIs Used** | None · 该决定仅确定工具链，未指定新增接口 |
| **Verification Required** | 双端正式内容冷构建、启动、整数精度、复制与恢复、资源完整性、实际包分析及真机帧时 |

## ADR Dependencies

| Field | Value |
| --- | --- |
| **Depends On** | None |
| **Enables** | None |
| **Blocks** | None |
| **Ordering Note** | 首份引擎决策。待评审的后续设计见[技术蓝图](architecture.md#required-adrs) |

## Context

### Problem Statement

M1 的浏览器首关已能验证玩法。正式首关需要两端可重建的客户端、竖屏触控、角色与特效资源管线，以及可与旧记录核对的战斗结果。

### Constraints

首发面向微信、抖音小游戏。项目已有 JavaScript 规则、七份配置及回放。小型诊断样例仅覆盖导出和部分交互，未覆盖正式首关。

### Requirements

一个客户端技术栈服务两个目标。保留行为对照依据，在正式资源及宿主接入后分别验证构建、运行与恢复。

## Decision

正式游戏客户端锁定 **Cocos Creator 3.8.8**，项目自有客户端脚本采用 **TypeScript**。适用范围不含服务端技术栈、测试工具或历史原型。运行时模块、第三方库、广告核验和正式存档方案另行评估。

### Architecture Diagram

```text
TypeScript 客户端 → Creator 3.8.8 → wechatgame
                                ↘ bytedance-mini-game
```

### Key Interfaces

构建目标按官方[微信小游戏](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html)与[抖音小游戏](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-bytedance-mini-game.html)流程分别导出。实际构建任务名与目录见[双端构建记录](../../production/technical/t1-2026-12-15/build/README.md)。此决定不重命名任何玩法接口。

### Implementation Guidelines

工具链版本以 [project.yaml](../../project.yaml) 为准。导出时记录实际编辑器、构建选项及内容版本。升级前先用副本验证两端，再决定是否迁移。M2 正式工程与浏览器、诊断样例分离。

## Alternatives Considered

- **Unity / C#**　适合需要成熟 3D 工具链的方案。当前项目尚无同条件双端实测，现有规则迁移到 C# 需要更多改写及回归。
- **LayaAir 3.x**　同样提供小游戏发布途径。暂无本项目的匹配编辑器、场景和导出记录。如当前引擎出现可重复阻断，按相同设备和负载复验备选。

## Consequences

- 可复用当前编辑器与两端诊断基线。保留 M1 配置和指令作行为对照，减少跨语言改写。
- 仍需重做浏览器渲染、输入、持久化及宿主服务适配。采用 TypeScript 无法自动补齐设备缺少的运行时能力。

## Risks

- T1 六份样例导出均有内置 `primitives.fbx` 与 `default_skybox.hdr` 导入失败。按场景依赖核查缺类、缺图和资源回退。若涉及必需资源，先修复再扩大导入。
- [隔离回放](../../production/technical/t1-2026-12-15/reuse/README.md)暴露大整数语法、克隆函数及跨上下文对象检查风险。先测模板和宿主，再决定是否需要等价适配。

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
| --- | --- | --- |
| [五神战斗](../../design/gdd/five-gods-v2.md) | 五神、六类首关敌人与合并、命中、恢复需要稳定行为 | 提供统一客户端编译环境，使用历史指令检验差异。逻辑时序另见蓝图 |
| [暴击、翻卡及商店](../../design/gdd/critical-cards-and-daily-shop.md) | 双端要表达同一份翻卡、领取及恢复规则 | 统一脚本语言与发布工具，便于两端复用规则和验收样本。平台回执另验 |

## Performance Implications

- CPU 与内存按同一首关负载分端采样。现阶段无真机达标结论。
- [关闭未用 Spine 后的诊断样例](../../production/technical/t1-2026-12-15/build/no-spine.md)原始目录合计分别为微信 2,719,449 B、抖音 2,691,940 B。正式内容、模块保留与工具计量决定实际下载体积，启动时长另测。
- 该决定不分配帧时预算，不绑定云服务供应商。

## Migration Plan

保持浏览器 M1 可运行。先迁移纯逻辑和配置并比较指令与终局，再接触控、资源和平台适配。未被确认的服务端及迁移策略仍是提案。

## Validation Criteria

1. 按锁定版本从干净目录生成两个正式目标。分别检查入口、场景与资源，使用各端工具验证首屏、包体和启动。
2. 免费风 11 与双选雷 37 各自直接及第 120 秒恢复回放。核对终局和自动开格次数，定位差异到首个事件。
3. 两端手机分别验证非零冷却切后台、首次进入战场、拖放取消、翻卡、有效结算、云档与重开。未核实的账号权限和真实广告单独保留未验。

## Related

[项目计划](../../production/roadmap.md) · [T1 候选报告](../../production/technical/t1-2026-12-15/README.md) · [架构登记表](../registry/architecture.yaml)

T1 旧草案使用过候选编号 ADR-0001。正式编号在此仅覆盖编辑器与客户端语言。旧稿其他部分保留作设计讨论与验证依据。
