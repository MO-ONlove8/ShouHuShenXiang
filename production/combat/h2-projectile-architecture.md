# H2 弹体与联动组件记录

2026-12-07。本次为 `studio-team-combat` 中受分配的原型程序员实现阶段，正式引擎未设。依据 [D320 执行合同](../../design/combat-execution-rules.md) G1–G3 与 [五神总表](../../design/five-gods-combat-summary.md)；不新增玩法或第三联动。

## 责任与输入

- [projectiles.mjs](../../prototypes/five-gods-v2/core/projectiles.mjs) 管位置、速度、运动模式、生命段锁、原 ID 命中账、真实接触提交与直线边界。伤害比例、选敌、雷链跳数和事件队列仍归 runtime。
- [synergies.mjs](../../prototypes/five-gods-v2/core/synergies.mjs) 管两类材料的几何、发起攻击快照、出现序、一次成功机会、风卷五原 ID 和传播火历史。它只返回转换记录，不自行结算伤害或创建额外 tick。
- 世界坐标为墙 `y=0`、敌出生侧 `y=100`、宽 `100u`；实际 bounds 与玩家 origin 由调用者传入。速度、宽度、圈半径、持续时间、tick 表、直接名额和火段系数全部外注；不把测试夹具当正式配置。
- 使用纯 ESM、普通 JSON 可保存数据；无 Node API、随机数或外部状态。两组件的 `get` / `instances` / `snapshot` 返回副本。

## ProjectileField 接口

`new ProjectileField({bounds:{minX,maxX,minY,maxY},now=0})`。

| 接口 | 契约 |
| --- | --- |
| `addTracking({id,kind,sourceId,spawnOrder,bornAt,origin,targetId,lifeSegmentId,speed,facing,metadata?})` | 普通追踪；kind 使用风/水/火/冰/雷对应 `wind/water/fire/ice/thunder`。从 origin 真正飞行，无额外寿命或固定射程 |
| `addCrossSection({id,kind,sourceId,spawnOrder,bornAt,origin,direction,fallbackDirection?,speed,halfWidth,maxHits?,hitIds?,metadata?})` | `fire_dragon/ice_ball/phoenix/ice_continuation` 等直线横截，自动计算至 bounds 的 endAt；maxHits 缺省不设人数帽 |
| `predictContacts({from,to,targets})` | 纯预测；from 必须为 field.now。返回按时间→施放序→敌出生序的固定接触票，无状态修改 |
| `advanceTo(time,{targets})` | targets 描述 `[field.now,time]` 线性轨迹。明确缺失/倒地/离场/不可攻击/生命段更换永久结束旧追踪锁；不因免伤、附着免疫或霸体失效 |
| `consumeContact({projectileId,targetId,lifeSegmentId,time,contact?})` | 先推进到 time，runtime 复查票中原目标后提交原 ID 账；不选替补，不结伤。完整 contact 可传预测票，保持真实接触点与入射方向；无票追踪提交必须已有到达记录 |
| `continueIce({projectileId,time,speed,halfWidth})` | 只接受冰首敌本时刻真正命中；同实例切到入射方向直线余程、保原 ID 账、最多新增 1 原 ID；伤害 75% 由 runtime 处理 |
| `retargetTracking({projectileId,targetId,lifeSegmentId,time})` | 只在刚真命中后从真实命中点续链；选最近未中敌、跳数及比例由 runtime 处理。失效结束不能续链 |
| `snapshot()` / `ProjectileField.restore(snapshot)` | 保当前位置、锁与终止状态、命中账、朝向、直线出生与终点 |

targets 为 `{originalId,lifeSegmentId,birthOrder,alive,attackable,inBattlefield,downed?,start:{x,y},end:{x,y}}`。start/end 必须与本次区间一致。runtime 先对长区间预测，找到首票，再将敌轨迹裁到该刻传给 advance；同刻复查/提交后重新预测剩余段。不可把长区间 end 直接当较短推进段 end。

实例公有快照含 `id/kind/sourceId/spawnOrder/bornAt/position/speed/metadata/hitIds/endedAt/endReason/lastContact`。追踪另有 `mode:'tracking',lock:{originalId,lifeSegmentId},facing,lastIncoming,endAt:null`；直线另有 `mode:'cross_section',origin,direction,halfWidth,maxHits,initialHitCount,endAt`。冰续程的 bornAt 改为余程起点，先前命中仍保留在 hitIds/lastContact 中。

直线边界闭命中：即使 advance 在边界标记结束，该刻已排好的正常敌命中仍能提交；未来联动按 `[bornAt,endAt)` 关闭。已命中过的原 ID 即使复起也不再命中。零距离首命中用原逻辑朝向，零长度横截与同坐标不同原 ID 均可成立，负纵投影不回击。

省略 advanceTo 的 targets 只按最后方向外推，供无追踪直线场使用；真实 runtime 有追踪时必须传入目标轨迹。`consumeContact` 是 runtime 内部提交接口，完整票仍须由调用者复查原目标生命段和当前可攻击状态，不能接受任意 UI 构造票。

## 纯追逐解

导出 `pursuit(position,targetStart,targetEnd,speed,duration,fallback)`，供敌方追原宠弹复用。返回 `{position,contactAfter,incoming}`；contactAfter 是段内实际秒数或 null，不是归一化 t。

设初始相对向量 R、距离 r、敌恒速 v、弹速 s；s>|v| 时，纯追逐到达时间为 `(s*r+dot(R,v))/(s*s-|v|²)`。部分位置采用经典追逐曲线的单调隐式解，朝敌当前点持续转向；不取恒定提前量方向。等速、共线、零初距另行处理。80 次二分只是求值精度，既不定义游戏步长，也不加命中容差。

数值对照：P0=(0,0)、T0=(0,10)、v=(1,.75)、s=4。解析纯追逐 `3.29004329004329s`；独立 RK4 每 `0.00002s` 朝当时目标点积分，接触检测为 `3.29002s`，差 `2.329e-5s`；t=1 位置误差 `1.78e-14u`。恒定预瞄拦截为 `3.202066386983492s`，与本模型不同。几乎共线等速的半和消减导致非有限位置已用新回归见红后修复为有理化计算，无任意 epsilon。

## SynergyBook 接口与顺序

`new SynergyBook({fireTickCoefficient,now=0})`，火段系数来自现行配置 `.35`。

| 接口 | 必要字段与结果 |
| --- | --- |
| `registerVortex(...)` | base 身份/出现序/源/出生/结束/攻击快照，加 `center,radius,directLimit,tickTimes,directIds?,fireAttemptIds?,spreadConsumed?` |
| `registerCarrier(...)` | base，加 `kind:'fire_dragon'|'ice_ball'|'phoenix',origin,direction,fallbackDirection?,speed,halfWidth,hitIds?` |
| `registerThunder(...)` | base，加真实落雷绝对时刻表 `strikeTimes` |
| `findFireContacts({from,to})` | 无修改预测火龙横截与风卷圆的首次真实相交 |
| `resolveFireContacts({from,to})` | 首次接触时刻→较早材料出现序→另一材料出现序逐对提交，返回转换记录；每龙/每卷一次，已火跳过不耗新龙 |
| `probeThunder({thunderId,center,radius,time})` | 只在真实 strikeTimes 创建当刻圆探针；冰球/预兆/尾迹无效；整组三雷共一次、每凰一次，返回转换记录数组 |
| `registerVortexDirectHit({vortexId,targetId})` | `{accepted,fresh?|reason?}`；旧原 ID 名额不退；满 directLimit 拒新 ID |
| `consumeVortexFireAttempt({vortexId,targetId})` | bool；合法零伤或附着免疫也由 runtime 在第一次真实尝试调用并消费 |
| `consumeVortexSpread({vortexId,fireTargetIds=[]})` | bool；无邻仍消费；火传播历史合入 fireAttemptIds，火化取消未用传播 |
| `markVortexTick({vortexId,time})` | bool；runtime 原 tick 票结算后调用；不重跑已结段 |
| `recordCarrierHit({carrierId,targetId})` | bool；保凤凰既有命中账，不追补既往敌减抗 |

火化记录为 `{kind:'fire_vortex',dragonId,vortexId,time,windAttack,fireAttack,damagePerTick}`；damagePerTick 只取 `.35*max(Aw,Af)`。不重置原时钟、名单或余程，不清龙，也不立即赠接触段/尾爆。相等时刻尚未结的原 tick 可改火；已结不改，原结束点不能新点燃且末段票仍在 runtime。

雷凰记录为 `{kind:'thunder_phoenix',thunderId,phoenixId,time,priorHitIds}`。第三次实际落雷恰到 thunder.endAt 的瞬时探针仍有效，但接收凰严格要求 time<phoenix.endAt。天雷地伤由 runtime 继续；凰新命中先原冰伤、仅存活目标再减抗，系数/时长由外部参数处理。本组件不追加雷伤或第二种附着。

get 风卷含 `tickTimes/settledTicks/directIds/fireAttemptIds/spreadConsumed/fire`；carrier 含 `hitIds/success`；thunder 含 `strikeTimes/probedTimes/success`。无匹配的真实落雷不耗成功机会，但同一落雷事件重放不重新匹配后来生成的凰。snapshot/restore 保存所有历史与转换记录。

## 实际验证与范围

`node --test tests/five-gods-v2/projectiles.test.mjs tests/five-gods-v2/synergies.test.mjs` 实跑 **31/31 通过**（弹体 15、联动 16），覆盖追逐数值对照、旧锁永久失效、闭边缘、连续穿越、等速横移、冰余程零重叠/不回击、原 ID 去重、边界正常命中、两联动成功名额/出现序/结束窗/末雷/旧账与 JSON 恢复。近共线消减和无票提前命中两条新增回归均实际见红后修复为绿。

这是逻辑组件与受控数值证据。未运行视觉或音效、未作自然胜利/平衡/人类试玩结论。完整敌动作、技能选择、伤害与元素结果、存活后凤凰减抗、全局 S0–S8 调度仍须 runtime 集成验证；源角色合并不应删除已发实例。
