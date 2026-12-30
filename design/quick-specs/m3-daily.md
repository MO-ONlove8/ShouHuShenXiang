# M3-B3 · 每日道具战斗接入

2026-12-16 · 依据 [D345、FR-442、464](../requirements.md) 和[每日道具执行规则](../daily-buff-execution-rules.md)。沿用[商店和翻卡](../gdd/critical-cards-and-daily-shop.md)的原份资格。开局读取持有项，单局时钟推进效果，跨日不重置当前局。

## 数据与行为

[补充表](../../data/m3_daily.json) 采用 schema_version 1。items 按原道具 ID 覆盖 [M1 目录](../../prototypes/five-gods-v2/data/daily_items.json)，沿用原名称、描述、主动冷却与 2 主动／4 被动限制，先应用 [M2 定向配置](../../data/m26_targeted.json)。补充表中出现即启用。时间单位秒，距离使用战斗单位，比例用小数。

| 项 | 新字段与执行点 |
| --- | --- |
| A04 / A05 | attack_per_stack 每层攻击加成，合并两侧层数求和。remaining_factor 同时缩短当前天生技能及已学核心的剩余时间。无有效对象不耗冷却 |
| A06 / A07 | duration_s 作用当前生命段。slow、boss_slow 写入原离散减速槽。damage_multiplier 在出手时应用，原在途攻击不变 |
| P03 | damage_multiplier 伤害技能与水宠适用一次，普攻及神罚除外 |
| P06 | interval_s 周期加 slots 个空位，和其他途径共享阵位上限 |
| P07 | elite_coins、minor_boss_coins、final_boss_coins 随原敌最终死亡入账 |
| P09 | wall_fraction 按本关初始墙血生成一次盾，先扣盾再扣墙 |
| P10 | 每 interval_s 生成固定 radius_u 圆区，持续 duration_s，覆盖时取 slow 与离散慢幅的较大值。独立随机流，无目标只保存一次就绪 |
| P11 / P12 | P11 启用原账本首个正伤额外破幕逻辑。healing_multiplier 供敌人疗援在合法受疗量确定后应用，复起独立 |

## 验收

[战斗补丁](../../tools/m3/daily.cjs)结合[施放与地面效果](../../src/m3/daily-runtime.mjs)，保留冻结的 M1 与 M2 对照。[独立测试](../../tests/m3/daily.test.mjs) 执行 `node --test tests/m3/daily.test.mjs` 通过 11 项，覆盖目录、锁定、无效指令、合并继承、时钟、伤害、额外金币、阵位、泥沼、破幕、抑疗倍率及恢复。P12 的实际敌人治疗事件、新敌组合、广告核验、平台操作和画面由集成验收另测。
