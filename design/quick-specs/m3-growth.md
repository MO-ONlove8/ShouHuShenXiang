# M3 B1 与 B5　成长及换季

依据[需求 v0.161](../requirements.md) FR-21–23、336–339、445–448、450、456–457、D300、302、336，[存档合同](../../docs/architecture/save-persistence.md)及[参数登记](../registry/entities.yaml)。适用于纯数据层，不接收客户端自行提供的到账金额。

## 参数

[成长表](../../data/m3_growth.json) 顶层 schema_version 标记结构。所有数量为安全整数。首次配置 initial_energy 为 30 供起测，initial_balance 为 0，去掉旧试玩赠送。每次成功开局扣 entry_cost 5。低于 natural_limit 30 时，每 recovery_ms 360000 毫秒增加一点，达到自然上限不存恢复时间。总上限 energy_limit 50，广告确权后加 ad_energy 10。暂沿用整份可入账才接受的试验条件，限额与溢出策略待定。

base_attack 为 10。training 的 cost 100、attack_step 1、gap_numerator 与 gap_denominator 4/3 定义每次培养和允许的最高最低裸攻比。critical_base_bp、critical_step_bp、critical_limit_bp 为 300、5、800 基点。每次成功培养后的攻击和暴击仅影响后续开局，超差拒绝且零扣款。

calendar 按 from 月份升序指定 versions 键，按目标季查找最后一个已生效版本，保留历史版本。timezone_hours 为东八区，维护至每月首日 maintenance_until_hour 即 06 时。切点取 00 时已生效最高关，按 inherit_breaks 分段和 inherit_percent 逐段累加，统一除 100 后向下取整。缺席逐季继承，只有当前季解锁 1..h 的箱。旧尾局不得改写切点，旧季收益与新季分隔。

| 条件 | 档内结果 |
| --- | --- |
| 首通 | 前 early_through 10 关每箱 first_reward 50，后续每箱 later_reward 340，仅领取时入账 |
| 重打 | recent_stages 10 关内取标准奖 recent_percent 10%，更早取 replay_reward 5 |
| 自然败 | 前两波未全清为零。达标按本局胜奖基数乘原始最终击杀数，除以 enemy_count 252 和 defeat_divisor 4，向下取整至少 1。两种有效败局均有商店 |
| 确认放弃或失效 | 不退体力，不发培养、箱或商店 |

## 接口与验收

通过 new Growth(rules,saved?,now) 重建。沿用 Progress 的 energy、balance、preference、counts、cleared、chest、serial、tick(now)、remaining(now)、spend(now)、topUp(now)、train(god,config?)、snapshot()。新增 passed 最高关、stage 所选关、season 月份、maintenance 布尔、inherited 继承关、pendingCount。select(stage) 与 favor(god) 返回布尔。chestState(stage) 返回 locked、pending 或 claimed。claim(stage) 返回成功与否，claimAll() 返回到账金额，当前季按关号共用领取集合。

start(runId,stage,now) 成功返回包含 runId、stage、season、passed、base、counts、preference 的开局快照，失败返回 null。settle(frame,now) 返回结果文案，按 runId 去重，依据已验证的 result.outcome、kills、defeatReward 大于零的清波资格处理。abandon(runId) 返回布尔。上层事务负责身份、对局合法性、广告核验、商店与重放防重。

- H=21 时，11、12、22 关胜奖基数分别为 5、34、340，K=126 且达标时败奖依次为 1、4、42。
- H=500 跨三季为 260、164、118。先领取第 11 箱 340，再批领 117 箱共 36,880，第二次批领为零。
- 00 时前开局，00:02 结算后不得改变新季进度。维护期间恢复体力，06 时准入。缺历史表或档损坏须拒写并保留原档。
