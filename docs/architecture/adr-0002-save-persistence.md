# ADR-0002 · 存档与数据持久化

## Status

Proposed

2026-12-19 · 账号服务与同平台换机方案延期。此提案不作为首发依赖，首发按 [M4 本机存档规格](../../design/quick-specs/m4-local-2026-12-19.md) 验收。

## Date

2026-12-16

## Last Verified

2026-12-16 · 对照需求 v0.161、Creator 3.8.8 项目和本地测试。尚无正式账号服务或双机验收证据。

## Decision Makers

项目负责人决定是否采纳。技术总监、引擎程序员、系统策划和经济设计师参与论证与核对。

## Summary

同平台换机要找回成长，断网重试不能重扣体力或重复发奖。建议用一个游戏服务和一个支持事务的关系数据库管理局外数据，每笔变更同时记录结果，客户端只缓存已确认的进度，战斗仅在原进程有效时续接。

**先验证一条路径**　手机 A 开局扣 5 → 首通 → 领箱后丢失响应 → 手机 B 登录同平台账号 → 自动找回收据，看到已领箱和正确余额。随后在 A 重送原请求，余额不变。详见[数据合同、故障处理与验收表](save-persistence.md)。

## Engine Compatibility

| Field | Value |
| --- | --- |
| **Engine** | Cocos Creator 3.8.8 + TypeScript，微信与抖音小游戏 |
| **Domain** | Core / Networking |
| **Layer** | Foundation |
| **Knowledge Risk** | HIGH，宿主生命周期、缓存可靠性与身份兑换须分端验 |
| **References Consulted** | [版本](../engine-reference/cocos/VERSION.md)、[版本变化](../engine-reference/cocos/breaking-changes.md)、[旧接口](../engine-reference/cocos/deprecated-apis.md)、[工程实践](../engine-reference/cocos/current-best-practices.md)、[3.8 本地存储](https://docs.cocos.com/creator/3.8/manual/zh/advanced-topics/data-storage.html) |
| **Post-Cutoff APIs Used** | None。复用工程已有的 `sys.localStorage` 字符串读写。未依赖新增引擎接口或宿主后台执行保证 |
| **Verification Required** | 两端各验真实身份、同账号双机、写满和清缓存、前后台与进程终止、断网查单和迟到回执 |

## ADR Dependencies

| Field | Value |
| --- | --- |
| **Depends On** | [ADR-0001](adr-0001-cocos-creator.md) · Accepted，仅约束客户端 |
| **Enables** | None。为蓝图 A 生命周期、C 回放与 D 权益提供接口，未替这些方案作决定 |
| **Blocks** | None。仓库没有挂该编号的阻塞故事。B1 正式接入前须确定写入方式 |
| **Ordering Note** | M3 已启动设计。保留 M2 的真机、登录、服务与广告缺口，B1 先验免费路径，B3 和 B5 分别扩展每日权益和换季 |

## Context

### Problem Statement

[当前试玩](../../src/creator/assets/LocalGame.ts)在一台设备上把成长和商店合写。[成长模型](../../src/creator/assets/Progress.ts)用两个布尔值表示首关通关与领箱，依赖本机时间和流水号。两台设备同时读取同一份旧档时，无法靠比较本机时间判断一笔奖励是否已经到账。

### Constraints

- D105 要求同平台、同应用、同账号恢复局外数据。微信、抖音分别建档，未结束战斗不随设备迁移。
- D46、D49、D52、D54–56 区分短后台、请求超时、断线、进程结束和主动放弃。D336 分开记录通关和领箱。
- D360 保留无广告玩法。试玩和内部模拟记录不能成为正式资产依据。

### Requirements

覆盖[技术蓝图](architecture.md#technical-requirements-baseline)的 TR-save-001、TR-growth-001。开局、结算、领取可重复查询，跨设备写冲突可解释，跨版本迁移可撤回，旧季尾局不改写零点成绩。

## Decision

建议选用**单一服务端事务库**。同一账号的短事务排队提交，不同账号可并行。保存当前状态、不可变业务收据和资源变动明细。首版无需分布式锁、独立消息队列或全量事件回放建档。部署商和服务语言留待测试环境选型。

### Architecture Diagram

```text
首页 / 战斗结果 ─→ 客户端协调器 ─→ 微信或抖音登录适配 ─→ 游戏服务
                      │                              │
              ┌───────┴────────┐            身份校验 / 规则核验
         本机只读副本      有效局内存                  │
          可丢弃          不跨进程           账号事务 → 状态 + 流水 + 收据
```

### Key Interfaces

| 逻辑接口 | 保证 |
| --- | --- |
| `openSession / readRevision` | 读同一时点的账号状态、有效局摘要、门禁与待查事务，返回服务器时间和修订号 |
| `start / settle / abandon` | 一笔成功开局扣 5。每局只允许一个终态。结算按开局版本核验 |
| `claim / train / favor` | 单领与批领共享箱状态。扣款与培养同步。变动只影响后续开局 |
| `openOffer / resolveOffer / checkReward` | 固定队首柜台，同份只领一件，核验绑定原尝试 |
| `getReceipt` | 通过原请求号找结果。历史收据只证明该笔，最新进度另读 |

### Implementation Guidelines

- 服务端必须从会话解析账号，只收动作和证据。禁止用客户端整档、余额、时间或广告回调直接改账。
- 必须区分请求去重和业务去重。先查同号历史，再检查写权限和版本。跨设备禁止按最大值合并或最后写入覆盖。
- 正式开局和资产写入须联网。离线时显示状态暂不可用，后台自动核验。现有本机试玩仍可独立使用。
- [详细合同](save-persistence.md)中的写权限期限、后台窗口、迁移和运行方式均为建议。采纳前不登记为已生效规则。

## Alternatives Considered

| 备选 | 优点 | 代价与未选原因 |
| --- | --- | --- |
| 本地整档定期云同步 | 首次开发量低，离线可改档 | 两机各花一次同一笔余额时，覆盖会丢进度，合并会多发。无法可靠执行 D105 和 D336 |
| 所有操作只追加事件，读取时完整回放 | 便于逐步审计 | 历史规则、回放和快照维护成本高。当前状态加交易凭据已能支持首版查账，战斗重放仅用于核验单局 |

## Consequences

### Positive

换机、重试和维护恢复共用一套对账流程。客户端缓存清空后仍能找回已生效结果。

### Negative

正式玩法依赖账号服务。需承担数据库备份、旧版规则保留、故障处置和上线监测成本。

## Risks

- 误判断线会损失有效局。单次通信超时先查状态，后台期限用双端试验校准。
- 规则不一致会算错旧局。缺失旧规则时冻结相关操作并留证，禁止套用当前表。
- 批量领箱和跨季重建可能长时间占锁。事务前准备候选结果，提交时重新比对版本和归属。

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
| --- | --- | --- |
| [five-gods-v2.md](../../design/gdd/five-gods-v2.md) §38–41 | 同刻胜败只认一次，失效局无新增收益，激励扩位每局最多成功一次 | 一局一终态，核验终局及扩位凭据，按局号去重 |
| [critical-cards-and-daily-shop.md](../../design/gdd/critical-cards-and-daily-shop.md) §1–3、C03–C11 | 成长快照、选卡恢复、商店顺序与跨日权益 | 冻结开局参数，保留原份、原尝试、固定柜台及兑现日 |

## Performance Implications

- CPU 与内存。战斗按本机逻辑推进，服务端重放在账号写锁外执行。只在状态边界更新缓存，禁止每帧序列化。
- 启动与网络。首页先取当前摘要，通关记录分页。按登录、开局、结算、批领分别记录字节数、P95 延迟、锁等待和失败率。真机另测缓存写入帧耗时，暂不承诺实测值。

## Migration Plan

保留 T2 和 M2 原始数据，正式档用独立命名空间。分阶段切换账号读写、开局和结算、成长、每日与赛季。每个测试环境只允许一个资产写入源，禁止双写本地与云端后再合并。

## Validation Criteria

[验收矩阵](save-persistence.md#验收矩阵)须在对应批次留下证据。发现跨账号串档、重复扣发、旧局改变切季成绩或损坏档被空档覆盖，停止该批放量并对账。

## Related

[项目计划](../../production/roadmap.md) · [需求 v0.161](../../design/requirements.md) · [全产品交互](../../design/ux/full-product-flow.md) · [T2 存档样例](../../production/technical/t2-2026-12-15/save/README.md) · [M2.10](../../production/technical/m210-2026-12-16/README.md)
