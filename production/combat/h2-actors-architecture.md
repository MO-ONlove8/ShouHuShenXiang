# H2 敌人与水宠运行时

2026-12-07 · 原型实现合同，范围仅 g1 的 marcher / tide_film / runner / thrower / bulwark / tempest 和两级水宠。

`core/actors.mjs` 是纯 ESM `ActorSystem`，数值读取 `data/actor_combat.json`；敌 HP 和扣墙/伤敌统一由调用方账本拥有。ActorSystem 拥有位置、敌自主动作钟、阶段、唯一攻击周期、宠 HP/寿命/归属及独立旧弹，复用 `core/projectiles.mjs` 的纯函数 `pursuit`。无浏览器、网络、随机或 session 新接口依赖。

## 接口

- `new ActorSystem({config})`；`spawnEnemy(target,type,now)`；`summonPet({sourceId,sourceX,level,attack,now})`。
- `advanceTo(now,{targets,controlState})` 只推进位置/自主钟，不消费阶段边界或攻击；调用方须按 `nextEventTime` 切时间，并在状态/位移变化后废弃预测重算。
- `predictPositions(to,{targets,controlState})` 克隆预测，返回 `{id,position}` 数组，不写账本。目标数组或 Map；ID 读 `originalId` 后备 `id`，目标另含 `lifeSegmentId/birthOrder/position/alive`。
- `nextEventTime(now,{targets,controlState})` 返回下一严格未来边界，或需要当前阶段处理时返回 now；无事件返回 Infinity。
- `collectEvents(now,{targets,controlState,phase})`：`expire` 为 S0 寿命/旧宠弹到期，`boundary` 为 S1 Boss 切段，`pet-start` 为 S3 最后宠新起手，`pet` 为 S4 仅结已有宠攻击，`claim` 为 S6 释放/认领。S7 必须先循环 `enemy-settle` 逐个结旧动作，逐击应用伤害/首零/结果锁，返回空数组才 drained；然后仅在未结果锁时调用 `enemy-start` 批量新起手。`enemy` 仅为 `enemy-settle` 别名，默认不再混入新起手。
- `validateEvent(event,{targets})` 供逐击前复查旧目标仍有效；`damagePet({id,damage,now})` 立即更新首零/尾段；`onEnemyDeath(id)` 结束未发动作；`onSuperconduct(id,now)` 应在当击伤害读取旧防护并结算后调用。
- `enemyModifiers(id,now)` 读取当前防护倍率。`applyDisplacement({id,vector,duration,now})` 的 vector 是完整位移预算；冻结不暂停外部强制位移。每实体仅一活动窗口，新合法非零位移从当前点替换旧剩余预算，不叠速度、不排队；瞬时位移也替换旧窗口。沿原方向仅花费到首个合法边界的初始线段，保持速度、同比截短窗口；无正可走距离返回 false 且不替换旧合法位移，不在边界制造无位移硬直。`snapshot()` / `ActorSystem.restore(snapshot,{config})` 保存全部钟/序号/实体/旧弹。
- 读取接口：`getEnemy(id)` / `getPet(id)` 返回副本或 null；`activePetForSource(sourceId)` 返回有效自身宠副本或 null；`activePets()` 返回全部有效宠副本；`positions()` 返回敌位置副本数组。调用方不得通过内部 Map 写状态。
- `motionRevision` 在起手/前摇结完或取消、转火、风暴切段、认领/释放、宠最终失效/首零、死亡、合法位移及观察到控制参数改变时递增；纯读取不递增。纳入 snapshot/restore。runtime 在每阶段 collect 前后（包含逐击 damagePet）比较，发生变化即作废旧接触预测票；瞬时位移还须立即把 Actor 新位置同步到账本，不能扫掠瞬移两端之间的虚构路径。

`controlState` 可为 Map、以 ID 为键的对象或 `(id)=>state`，每项 `{freezeUntil,slow}`，slow 为 0..1 的减速比例。冻结动作钟暂停、减速仅影响移动；调用方须在状态施加/到期点切段。敌位置同步到输入 target.position，预测只使用克隆。

事件以 `attackOrder,eventOrder` 稳定排序。每次 `enemy-settle` 只消费一个最早旧 windup、风暴到点远程发射或旧在途弹抵达。落空/取消返回 `enemy-settle-progress` 无伤进度事件；空数组只代表已 drained。调用方须在再次采集前应用此次伤害；前击杀宠后，后续旧投掷前摇也必须取消，不能抢先生成弹体。墙先破时调用方立即停止，不提前消耗后续旧动作或CD。

`wall-damage` 可带 `projectile:true`；`wall-projectile` / `pet-projectile` 是出弹记录（ActorSystem 已持有飞行实体，不再另建第二份）；抵达分别产生 `wall-damage` / `pet-hit`。`pet-attack` 带召唤攻击快照原始水伤及目标生命段。调用方逐击验证并扣宠血，不能将一次返回批次预扣成总和。

## 关键参数与边界

风暴取当前 Boss 稿的 45 / 4.5 秒 / 1 秒前摇；投掷取当前基础怪稿射墙≤35u。壁垒防护6/开放4使用战斗外部钟，超导当击伤后才提前开放。风暴阶段用冻结可暂停的自主钟，远程1.5/2/2.5各出一次，阶段内超距仅取消该发。

宠初次可合法接敌即开始完整0.25秒前摇，起点周期2秒；攻墙/攻宠共享各敌周期。S6 稳定认领，普通敌近墙/出生序，宠最近/出生序，4名额；尾段宠仍有效。旧宠不因 source 离场或合并转移，新 source 有独立名额。

运动在调度器当前线性段内积分；相对接近边界以相对速度求根。旧宠弹复用连续朝向原宠当前位置的纯追逐解，不预瞄未来截点；重算只追原ID，不修改目标、速度、2秒硬上限。其飞行不依赖发射敌存活，恰到期先由 S0 销毁。调用方须限制内部积分步，并在追逐方向/外部状态改变时重算，不能把渲染帧当战斗步长。

## 验证

`node --test tests/five-gods-v2/actors.test.mjs` 实跑35/35通过，0失败/跳过；`node --check prototypes/five-gods-v2/core/actors.mjs` 语法检查通过。最初23项中的35u停点及动态4u接触边界先红后绿；追加投掷8u越界即时取消、瞬时位移替旧两项也先在未修版本见红，再修正。侧移原宠的旧弹用例先证明预瞄会提前命中，再改为共享纯追逐；临界到达只允许浮点下一可表示时刻，不空转或扩大攻击/引敌半径。

实际 seed11 actor 快照曾在 t21.958847162856166 出现ULP反复接近4u边界，最小回归先红再绿。已解析接触使用目标实际同时刻端点规范化；原快照179步推进至30秒。另三项边界无位移假硬直回归，以及S7同刻杀宠后新起手/旧投掷误发/墙首破后续动作预消费三项均先红，再修正为合法线段窗口及逐动作采集。

此合同与受控测试不代表五波自然试玩、平衡、触控、性能、SDK或正式引擎通过。
