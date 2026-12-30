<!-- PROTOTYPE - NOT FOR PRODUCTION -->
# 五神守城 · M1 浏览器原型

**M1 试玩修正**　[召唤后满位、全场无合法合成对时免费开 1 格](../../design/quick-specs/m1-auto-slot-2026-12-15.md)，最多 14 格。

**2026-12-15 · M1 五波试玩**　[离线打开](../../prototypes/five-gods-v2/dist/五波守城-M1试玩.html) · [操作录屏](../../production/qa/m1-2026-12-15/offline/M1-试玩录屏.mp4) · [测试结果与待验项](../../production/qa/qa-signoff-m1-2026-12-15.md)。首关 252 敌，全清预算 31 召、10 份翻卡。每份一次模拟广告解锁无限刷新和双选。结算柜台或货架共领 1 件。20 件均可收藏，7 件已接入战斗。培养仅供本局试算，真人手感待验。

### 从第一局试到下一局

1. 用本机 Chrome 或 Edge 打开[五波守城-M1试玩.html](dist/五波守城-M1试玩.html)。选偏好神，开战先召三次，同神同阶可合并。选卡与暂停都冻结战斗。
2. 神像点亮后点开。免费选一张，或点「看广告」再点「模拟看完」。这份可以锁 0–2 张反复刷新，勾一张或两张一起确认。选一张要再次确认，暂缓再开保留本份。可换项用完会提示。下份恢复免费单选。
3. 打完或城墙失守都会见到商贩，暂停后主动弃局没有商店。柜台三选一免费，货架可看全部 20 件。模拟看完后可改选货架中未持有的一件。两种方式共用同一名额，满 2 主动或 4 被动时可取消，或选同类旧件替换。
4. 想马上试效果，可拿「神威爆发」「神罚卷轴」之一，或挑「攻击石」「迅捷羽」「流时砂」「聚宝囊」「余韵石」。标「待接入」的另 13 件本版只收藏，也占同类名额。三件都只收藏时，模拟广告可直接从货架选已实装项。
5. 返回首页开新局。主动道具拖到战场或点选后点战场使用，拖出取消，瞄准期间战斗继续。被动自动生效，暂停查看本局列表。道具按开局快照生效。

商店使用本机时钟，以北京时间 06:00 换日。原局快照不变。未领可返回首页点「继续上次商店」，多份按结算顺序处理。模拟延迟到账约 3.5 秒。用同一浏览器和同一文件路径保留本地库存与待领记录，禁用本地存储、清浏览器数据或移动文件可能丢失记录。战斗仅支持暂离恢复，关页后战斗结束。自然败局显示资源试算，不计入账号。

### 暴击试玩

- 默认直接开战，每位神灵暴击率 3%。在开战前进入「设置与培养试算」，可让五神各培养 20 或 100 次，开局分别为 4% 或 8%。试算也会增加攻击力，仅对本局生效。账号余额、奖励与换季未接入。
- 点击神像翻卡，场上有神灵时有机会抽到「会心」。确认后全队增加 7 个百分点，最高 15%。暂停查看五神概率及 ×1.75。战斗中「暴」标记显示该次实际扣血量。已发攻击和已出生水宠保留旧概率。
- `data/battle_config.json` 的 training 保存每次试算成本、攻击步长、裸攻差距分子与分母、可选试算档。`data/player_combat.json` 的 critical 使用基点表示概率，100 基点为 1 个百分点。依次为初始值、培养步长、培养上限、会心加成、最终上限和伤害倍率。牌池与权重在 cards.json 及 run_config.json。
- 单局快照 v2 保留每神次数、召唤、技能选友和翻卡的随机状态。暴击由种子与命中身份决定。后台恢复沿用本局快照，不导入旧节奏版快照。旧版仍可[独立打开](dist/五波守城-节奏试玩.html)。

本次验证用 `node --test tests/five-gods-v2/*.test.mjs`。重打包时用 Node 24，构建工具 esbuild 0.21.4 可用后运行 `node prototypes/five-gods-v2/pack-offline.cjs`。玩家只需打开现成 HTML。历史记录如下。

**旧版第1步／H4：**原main/client/native Worker三局正常随机自然打完五波，菜单暂停恢复与重开通过；另三局独立账本27项通过。见[完整单局报告](../../production/qa/playtests/playtest-2026-12-08-h4-automated.md)及[QA签字](../../production/qa/qa-signoff-h4-natural-2026-12-08.md)。自动已查范围通过并附观察项，真人体验待反馈，H4整体NOT ASSESSED。产品源码与下述round6构建保持。

用户随后表示暂无修改诉求并允许继续，现已推进[正式首发范围核对](../../design/launch-scope.md)；不补写完整真人逐项通过，也不据此改原型规则。

**历史第六轮合并保护：**成功广告／分享扩位后，本局召唤提高可配倾向，临近满场优先补现1阶或低阶材料链；原偏好保底优先，不能保证所有高阶阵容永不卡位。规则见[扩位合并快规](../../design/quick-specs/v2-expansion-merge-2026-12-08.md)，447逻辑／22界面／11真实Worker通过，见[执行与验证](../../production/workflow-runs/2026-12-08-v2-expansion-merge.md)及[round6摘要](evidence/feedback-round6/feedback-summary.json)。旧版验证命令（请勿覆盖历史证据） `node prototypes/five-gods-v2/verify_expansion_merge.mjs`，独立输出round6并保护7份历史摘要；8766刷新后新开一局使用新配置，H4仍待。

**第四／五轮卡文（保留）：**22卡按[简短收益快规](../../design/quick-specs/v2-card-copy-2026-12-08.md)只保核心效果／本次变化，火龙仅“沿途每敌300%攻击力”、风刃“数量+1，伤害-25%”，范围只写“范围扩大”；实际效果不变。历史428逻辑／7HUD见[当轮记录](../../production/workflow-runs/2026-12-08-v2-card-copy.md)、[round4摘要](evidence/feedback-round4/feedback-summary.json)和[round5摘要](evidence/feedback-round5/summary.json)。旧验证入口留作历史，勿重跑覆盖旧摘要。

第三轮历史：H0–H3可操作原型的界面与攻击轻修整、顶部透明悬浮及提示精简继续保留，见[HUD差分](../../design/ux/h3-polish-round3.md)、[当轮QA](../../production/qa/2026-12-08-v2-feedback-round3.md)与[摘要](evidence/feedback-round3/feedback-summary.json)：当时428逻辑、22界面、11真实Worker全过，UX／美术当轮已查范围APPROVED。第二轮1.15选卡倍率和每局共一次成功激励扩位保持，当前运行结果以上方第六轮为准。2026-12-08。

验证问题：D320 的事件顺序、准备比例、逻辑几何与原敌结算账，能否在无界面受控输入下确定地运行，并在暂停存取后保持结果？依据为[本轮快规](../../design/quick-specs/v2-h0-components-2026-12-07.md)和[战斗执行合同](../../design/combat-execution-rules.md)。本目录是独立组件原型，正式引擎仍未选定。

## 运行

在项目根目录，使用 Node 24：

```powershell
node prototypes/five-gods-v2/server.mjs
```

打开[本机操作原型](http://127.0.0.1:8766/)，选偏好后开始。正常45币/5位/3000墙，点击右侧图标召唤；同神同阶可点击两者或拖拽合并。神像发亮后点击选卡，不锁也可刷新，暂缓保留当前份；首份现在需要7次原敌最终击杀。满场且容量不足14、本局激励扩位未用时，点神像右侧“扩位”，广告／分享二选一成功通常增加2位，13位只加1位至14；每局共一次成功，用后入口消失，失败／取消不加位也不耗额度。同局恢复保留已用额度，新局才重置；成功召唤后20%自然增位保持独立。暂停中可设置文字125%、减动态和辅助色；键盘Tab/方向/Enter/Space、S召唤/U选卡/Esc返回，标准Gamepad映射见操作说明。权益按钮明确为本地模拟，尚未接广告/分享。

当前统一验证：`node prototypes/five-gods-v2/verify_feedback_round3.mjs`。另启并关闭自己的8767服务，输出evidence/feedback-round3；检查全部逻辑、既有界面、扩位与新HUD／22卡回归、普通／密集攻击截图和真实Worker恢复烟测，并核对H2／H3／round1／round2旧证据及round2全部core／data源字节保持。需已有本机Playwright/Chromium，可用H3_CHROMIUM_PATH和FEEDBACK_VERIFY_PORT。verify_feedback_round2.mjs、verify_feedback.mjs、verify_h3.mjs只对应历史构建，勿用它们覆盖历史摘要。

H0的[摘要](evidence/h0-summary.json)、[TAP](evidence/test-output.tap)、[重放](evidence/controlled-replays.json)，[H1摘要](evidence/h1-summary.json)、[H1 TAP](evidence/h1-test-output.tap)、[H1动态重放](evidence/h1-controlled-replays.json)，以及[H2摘要](evidence/h2-summary.json)、[H2 TAP](evidence/h2-test-output.tap)、[正常资源运行](evidence/h2-natural-runs.json)保留历史构建，不由H3覆盖。旧verify/verify_h1/verify_h2脚本会重建各自输出，勿把重跑后的结果冒称当时指纹；只跑当前逻辑测试用`node --test tests/five-gods-v2/*.test.mjs`。

H0当时实际103项全过；本轮含全部H0回归的H1验证为 **183 tests / 183 pass / 0 fail / 0 skipped**。新增80项为RNG5/阵容24/选卡30/波控制4/钱包2/单局集成14/取证加载失败1。测试耗时仅作执行信息，没有性能门槛或性能通过结论。测试失败时摘要明确标failed，并作废对应旧重放产物。

## 组件边界

| 文件 | 已实现 | 调用方仍负责 |
| --- | --- | --- |
| [rules.mjs](core/rules.mjs) | JSON校验/深冻结、召唤费用、XP曲线、合并基础攻击、原始投放身份和供给报告 | 随机召唤、阵位/合并事务、实际接波、选卡与培养 |
| [timeline.mjs](core/timeline.mjs) | 精确事件时刻、round/S0–S8、稳定键、局部子批、ID消费、暂停/恢复、结果锁 | 实际技能/敌动作、有限跳数、轨迹改变后的预测失效、S8合法队列判定 |
| [readiness.mjs](core/readiness.mjs) | 首次完整准备、只存一次ready、立即重启、频率/合并保比例、水减R、自动层排序 | 合法选敌、核心是否学习、源单位未发动作取消及水宠例外 |
| [geometry.mjs](core/geometry.mjs) | 闭边界圆、近墙排序、生命段锁、线性相对运动横截接触、静态冰余程探针 | 真实追踪弹、分段轨迹、战场裁剪/预测、冰后敌伤害与名额生命周期 |
| [ledger.mjs](core/ledger.mjs) | 合法命中/HP/元素尝试分账、按原ID有限资格、P0/正伤护幕/P11、首倒复起、唯一金币XP、墙破立即锁败、旧墙弹守卫 | 完整反应/附着/控制、攻击合法性、状态清理、Boss/治疗/宠行为及账号奖励 |

`core/*.mjs`不引用 Node、DOM、网络或随机。`verify.mjs`和`tests/`是 Node 取证适配层。不得从正式游戏源代码导入此原型作为生产实现。

## 数据与接口

[battle_config.json](data/battle_config.json)的 `schema_version=1`；采用g1、培养0、每日道具空基线，仅记录本轮需要的六类原敌、首攻/弹速、投放与经济参数，不能视为完整战斗配置。五波时间已含既定缩放，不再乘1.25。

D326经验门槛为`E(k)=ceil(xp_threshold_multiplier*k*(k+xp_curve_offset))`，当前倍率1.15、偏移5，首份7XP，202XP共10份。倍率为正数且至多两位小数，代码用整数百分比精确上取整；字段省略默认1仅供原显式夹具，不是跨构建存档兼容承诺。HUD、经验账、供给报告读取同一公式。D327的`frame.roster.expansionUsed`从唯一成功回执历史派生，UI不持有第二计数。

- `spawnPlan(config, runId)`仅预登记202个原ID与相对波时刻，不提前生成活敌或发奖。横坐标按该批内部次序等分100u，Boss在同刻普通怪之后登记。
- 几何目标统一使用 `originalId/lifeSegmentId/birthOrder/position:{x,y}`，合法需要 `alive/attackable/inBattlefield=true`。扫掠的技能和敌路径须对应同一个线性时间区间，返回`t∈[0,1]`。
- 事件格式为 `{id,time,round,stage,order,type,payload}`，`order`是数值数组。S4前缀用 `FINAL_SEGMENT/CONTACT/HIT`。父局部子事件只可在同步handler内发出，保持父时刻/round/层，S4还须保持父分段前缀，后代在下个独立事件前耗尽，不能回扫接触或末段。
- `pause()`只停战斗；`resume()`不推进时间，调用方明确给新的 `runUntil`。快照在handler返回后取，恢复时重新注入handler；所有state/payload均须JSON数据。冷却保存时间/余量锚点，避免逐帧相减漂移，显示进度不能代替`remaining===0`判定。
- `CombatLedger`构造时外注计划、墙血、初币、XP参数与护幕倍率。`registerAttack`登记实例策略；同锥/穿行用 `damageOncePerOriginal=true`，三雷/两段束允许后段伤害而默认保每原ID一次元素尝试。不同正常攻击应各建实例，不能用默认一次策略限制整名神像。
- `hit`接受原始伤额和**调用方已算好的预幕伤额**，本组件不复算抗性/反应。`elementAttempted`只表示消耗资格，`elementAllowed`再区分附着免疫，`postStateEligible`表示伤后仍存活；这些字段不是实际完成挂元素/冻结的证据。P0的预幕伤必须仍为0。
- `tryVictory`只接受S8及明确 `hasPendingCombatEvents=false`；调用方须核实当前合法战斗队列，并把ledger的结果原子传给timeline锁。活敌/待起/未投原敌及合法可伤墙旧弹均阻胜；宠弹单独不阻胜。旧弹合法性、到期和未结近战取消由相应动作层提供。H0历史重放使用总pendingCount保守示例；H1的session现已过滤未来宠弹等无害事件，包含实际排入未来宠弹的胜利回归。
- ledger快照仅支持**可信同构建存取**，不是任意外部存档校验器；没有账号持久化/断线或SDK能力。

原敌状态迁移为 `planned → alive → dead`，配置独立复起夹具时为 `alive → pending_revive → alive(新生命段) → dead`。首倒无奖、旧锁失效、原ID命中/元素账不清；终死一次发原奖励。结果锁定后不再变更。

## 实测发现与限制

真实g1数据核算为142行军/42潮膜/6疾跑/10投掷/两Boss，共202原敌，掉落5780、含初币5825；本轮202XP为10份选卡（旧H0–round1为11份）。S30=5325、S31=5810；最后活敌死亡前最多5800，无法用预算上界证明第31召参战。

202敌重放采用固定0/50/100/150/200起波时刻，并在各投放刻**注入致死事件**，只证明计划身份、稳定队列与奖账。它没有真实战斗或接波逻辑。另一个重放把ready→横截接触→生命段锁→入队伤害→终死串起来；其几何探针也不代表风普攻已实现。复起/护幕/P11是独立夹具，不是g1自然出现内容。

H0结束时完整元素、技能/两联动、水宠、敌AI、自然五波、FIFO/HUD、浏览器截图、真触控、平台SDK及性能均未验证，当时H1–H4尚未完成。H0逐项限制见[历史QA报告](../../production/qa/2026-12-07-v2-h0-components.md)；当前H1进展如下，整体36BC仍未通过。

## H1新增单局状态层

上面为H0原验证边界。H1现已接入真实波控制、随机召唤/合并与FIFO**状态**，完整玩家战斗/界面仍待H2–H4；[本轮快规](../../design/quick-specs/v2-h1-run-state-2026-12-07.md)与[H1 QA报告](../../production/qa/2026-12-07-v2-h1-run-state.md)说明实际覆盖。

| 新文件 | API与责任 |
| --- | --- |
| [rng.mjs](core/rng.mjs) | `SeededRng({seed})`、`next/snapshot/restore`；Mulberry32，seed可为0，只有session保存一份随机状态 |
| [roster.mjs](core/roster.mjs) | `Roster`、`summon/merge/bodyReadiness/snapshot/restore`；随机神种/空位、T7K8、成功后20%扩位、合法合并与目标准备继承；钱包由ledger权威保存 |
| [choices.mjs](core/choices.mjs) | `ChoiceQueue`、`syncEarned/open/defer/toggleSelect/toggleLock/refresh/grantEntitlement/confirm`；成长按神种共享，不执行技能；候选首次开时生成，后份延后 |
| [waves.mjs](core/waves.mjs) | `WaveDirector.start/markSpawned/consider`；由真实起点生成下一波批次与50秒边界，所有已开波活敌/待起清空才可提前 |
| [session.mjs](core/session.mjs) | `RunSession`接线上述组件与H0队列/ledger；逐笔金币事务、S2玩家命令、S8接波/胜利、暂停/存取/结果后独立重开 |

`run_config.json` schema1的`summon`为`god_order/preferred_weight/other_weight/pity_miss_limit/capacity_growth_probability`，当前30/17.5/T7/20%分别来自既定召唤合同。`choice_weights`是以cardId为键的全22项正权重，当前全1属于本轮经济专家核过的**工作室原型起测选择**；合法不同卡等权不等于神种等权，不套召唤偏好。`curtain_damage_factor=.5`沿既有护幕合同，g1无护幕但ledger构造需要该外注输入。

`cards.json` schema1列12张normal与五神各两个core阶段；每条有`id/unit_type/kind/level/name/requires`，根给`max_candidates/max_selections/allowed_lock_counts/sources`。雷7依赖雷5，核心2依赖本神核心1；状态记录类型共享，不复制到单个神像。权重从run配置注入，卡目录本身没有概率默认。

session典型调用为`new RunSession({config,runConfig,cards,seed,preference,runId})`、`advanceTo(战斗秒)`；`command({id,op:'summon'|'merge'|'openChoices',...})`在当前战斗秒按S2处理。合并参数为`sourceSlot/targetSlot`，槽从0起；非法命令不存请求、不推进随机/计数/费用。内部先对独立草稿验证，成功才提交钱包/阵容/随机；相同成功命令ID不重播。

选卡打开自动以`pauseReason='choices'`冻结战斗；`choiceAction`的op为`select/lock/refresh/entitlement/confirm/defer`。本地权益必须携带本runId、当前choiceId和receiptId；同一receipt跨份去重，未知/迟到回调不能转授后份。已获double必须选足2，真实不足时可暂缓，不能自动吞掉第二名额。defer/confirm后仅恢复当前冻结刻，不离线补跑；下一份不自动弹。`pause('background')/resume()`只验证本地状态合同，没有平台后台接入。

结果后的`restart({runId:新ID,seed,preference?})`返回独立新局，重置45币/5位/准备/经验/候选/费用/保底/墙血；不循环发放账号首通培养或日转盘。快照包含完整队列游标、各组件、唯一RNG和暂停原因，支持可信同构建JSON往返，仍不是外部存档验证/反作弊方案。

`enqueueResolvedHit/enqueueProjectile/enqueueMelee`是测试的显式受控接线口，不是玩家作弊入口，也不会自动制造伤害。命中输入必须已算好原伤/预幕伤、实例与原敌身份；入队前拒绝非法策略/P0矛盾/未知近战来源。近战在落伤时复查原敌生命段，已发墙弹独立保留；未来宠弹确实入队也不阻胜。H1当时用这些口注入受控伤害；H2正常运行改由下述真实能力/动作驱动。

H1历史动态全清夹具起波0/18.75/41.25/71.25/108.75，最后153.75；这是每批出生后立刻注入致死的调度下限，**不是自然通关时长**。初始三召花45后总掉落5780、202击杀/XP，当时11机会（本轮相同供给为10机会）；50秒不清夹具则保残敌在0/50/100开前三波。此处保留H1验证边界，不作为当前自然五波验收。

## H2 真实无界面战斗

[H2快规](../../design/quick-specs/v2-h2-combat-runtime-2026-12-07.md)定义本批边界；[执行记录](../../production/workflow-runs/2026-12-07-v2-h2-combat-runtime.md)和[QA记录](../../production/qa/2026-12-07-v2-h2-combat-runtime.md)列实际检查及限制。这里新增的战斗由真实伤害与动作驱动，H1历史致死夹具保持单独标注。

| 新文件 | API与责任 |
| --- | --- |
| [elements.mjs](core/elements.mjs) | `ElementState.planHit/commit/advanceTo/stateFor`；伤前抗性/反应计划、伤后存活状态、到期、冻结保护与生命段 |
| [projectiles.mjs](core/projectiles.mjs) | `ProjectileField`及纯追逐helper；原目标、完整横截扫掠、冰余程、真实接触票和正常端点 |
| [synergies.mjs](core/synergies.mjs) | `SynergyBook`；龙卷/龙、天雷/凤凰真实接触，有限成功、原ID与已结段历史 |
| [actors.mjs](core/actors.mjs) | `ActorSystem`；g1六敌、Boss自主/外部钟、宠/认领/尾段、旧弹、位移与运动版本 |
| [abilities.mjs](core/abilities.mjs) | `AbilitySystem`；五神普攻/小技/两级核心、12卡、全局自动层与不可追改施放快照 |
| [combat.mjs](core/combat.mjs) | `BattleRuntime`；接现有session、真实时刻预测/作废、S0–S8分层、合法命中事务与整局恢复 |

`new BattleRuntime({config,runConfig,cards,playerConfig,actorConfig,runtimeConfig,seed,preference,runId})`，`advanceTo(t)`、`command(...)`、`choiceAction(...)`使用H1同合同；`save()`返回含combat的完整session存档，必须由`BattleRuntime.restore(saved)`恢复；不要用裸`RunSession.restore`后继续带combat队列。`restart({runId,seed,preference?})`在结算后返回一套新战斗，重新完整准备且无旧实例。`session.pause/resume`保本地暂停语义。

参数schema均为1：[player_combat](data/player_combat.json)提供五神/状态/12卡/联动数值；[actor_combat](data/actor_combat.json)提供六敌/宠/场界与AI参数；[runtime_config](data/runtime_config.json)提供0.05秒内部运动积分上限、两排七列的逻辑发起x与无界面墙线投影。敌HP/奖励/抗性仍以battle_config为权威。它们是本批所需的原型参数，不是完整24敌或正式引擎配置。

外部调用切片不改变内部网格；真实接触时刻和动作/状态到期仍分段处理。内部敌/宠方向按当前线性段重算，不宣称整个战斗的解析解。旧预测遇轨迹变化作废，正常闭端点可重新按当前几何结伤，联动仍严格原结束开区间；S7旧攻击每条先结HP/结果，再处理下一条，全部排空后才新起手。

正常资源运行取固定seed及公开自动操作策略：只花已有金币、同神同阶合并、只选实际出现的候选、无额外双选/刷新。它是自动输入的实际运行证据，可以自然战败；不代表玩家试玩、胜率、3–5分钟时长或平衡通过。受控全卡/固定高HP/冻结等夹具单列为测试，玩家界面没有这些入口。

Engine validation: NOT ASSESSED — no engine configured。H2当时无界面覆盖不等于后续界面或H4验收；当前H3范围见下节，真实设备/平台/性能及36BC仍没有整体通过声明。

H2历史`verify_h2.mjs`最终摘要passed，363测试全部通过。正常资源seed11/73均真实走到第五波，分别199.865/208.869秒自然战败、88/128击杀，未给免费钱/卡或注入伤害。结果不证明平衡、自然通关或胜率；H3现已接操作界面，完整五波玩家验收仍属H4。

## H3 操作界面与证据

[H3规格](../../design/ux/h3-battle.md)、[适配边界](../../production/ui/h3/adapter-architecture.md)、[实现说明](../../production/ui/h3/implementation-notes.md)、[本批QA](../../production/qa/2026-12-07-v2-h3-operation-ui.md)。`adapter/`中的单个Worker持有H2全部权威状态；`ui/`只显示投影并发命令，没有第二份钱包/HP/RNG，也没有玩家赠币/卡/固定阵容/调seed入口。两排七列、源目标身份核对、FIFO/锁选/本地权益、模态隔离、胜败摘要和重新准备已接通。

360×800、390×844、430×932的真实战场投影占比分别60%/62.09%/65.67%，最小触点44×44。360×640只验证操作可达，不满足60%基准。短后台保存仅限同页同构建内存，返回等待继续；刷新或进程被杀不保战斗，只保界面设置。

H3历史正常资源浏览器证据包含当时首份实际6击杀选卡、锁选/刷新/双选/暂缓保持和确认不连弹；另有空阵自然败及独立重开。本轮门槛为7XP，须用round2证据验证。受控技能/6宠/13敌/两联动和单敌胜利画面另存`evidence/h3/controlled-*`，其高资源/全卡/准备和摆位是明确夹具，不能当自然可达或g1通关。后台烟测使用synthetic生命周期；真实手机/物理手柄/抖音微信宿主、真人试玩、性能和整体平衡仍未评估。H3代码审查的正式引擎维度仍NOT ASSESSED。
