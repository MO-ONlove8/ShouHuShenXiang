# 项目需求与设计文档导航

**2026-12-19 · M4**　[首发本机存档](quick-specs/m4-local-2026-12-19.md) · [需求 v0.165](requirements.md)。微信与抖音各自保存，云存档和换机恢复延期。

**M1 试玩修正**　[召唤后满位、全场无合法合成对时免费开 1 格](quick-specs/m1-auto-slot-2026-12-15.md)，最多 14 格。

**2026-12-15 · M1 五波试玩**　[离线打开](../prototypes/five-gods-v2/dist/五波守城-M1试玩.html) · [操作录屏](../production/qa/m1-2026-12-15/offline/M1-试玩录屏.mp4) · [测试结果与待验项](../production/qa/qa-signoff-m1-2026-12-15.md)。首关 252 敌，全清预算 31 召、10 份翻卡。每份一次模拟广告解锁无限刷新和双选。结算柜台或货架共领 1 件。20 件均可收藏，7 件已接入战斗。培养仅供本局试算，真人手感待验。

**2026-12-14 · [需求 v0.152](gdd/critical-cards-and-daily-shop.md)（M1 已接入首关）**　新版[五神暴击、翻卡与每日商店](gdd/critical-cards-and-daily-shop.md)及[交互规格](ux/full-product-flow.md)替换旧转盘、两次选卡广告和仅攻击培养。

**2026-12-14 · 需求 v0.151（首关已接入）**　本轮[五波调参表](quick-specs/slower-battle-more-enemies-2026-12-14.md)与[新旧对照](balance/balance-check-battle-pace-2026-12-14.md)汇总攻速、怪量与召唤次数。各专题的历史试验结果沿用原版本。

更新：2026-12-15 · 本页是全项目查找入口；产品主文档是[《五神守护玩法需求文档》](requirements.md)。

需求采用**一份主文档＋多份专题文档**。主文档记录产品要求、历次决定和 D／FR／AC 编号；专题文档承载具体规则、公式、交互与验收。整个正式产品的需求与实现准备尚未全部完成；五波原型由 H0–H4 继续到 M1，已验证结算选品和再开一局，完整真人验收待做；正式产品整体尚未通过。

## 先看哪份

| 要了解的事情 | 入口 | 怎么用 |
| --- | --- | --- |
| 产品要做什么、用户确认了什么 | [需求主文档](requirements.md) | 看顶部当前状态，再按目录查规则和决定；历史决定保留后续替代关系 |
| 快速了解游戏 | [一页简述](game-brief.md) | 快速导读，详细规则仍查主文档和专题 |
| 从当前到上线的步骤顺序 | [进度看板](../production/roadmap.html) · [项目计划](../production/roadmap.md) | 首关对照 → 新版可玩 → 双端真机样例 → 完整首发 → 联调与上线 → 维护 |
| 正式首发保留什么、还有哪些缺口 | [首发清单](launch-scope.md) | 14 个领域逐项列出需求、原型覆盖、待做与决策时点 |
| 整体美术与声音方向 | [美术规范](art/art-bible.md)、[声音规范](audio/sound-bible.md)、[静态方向展示板](../production/art/stage4-2026-12-09/direction-board.html) | 视觉采用五神参考、四组敌人设计及五境背景。已有带声演出预演，正式资产和真机试听待做 |
| 用户提供的关键元素概念探索参考 | [共享会话方法说明与本地图集](../production/art/chatgpt-concept-reference-2026-12-10/README.md) | 记录可见的参考图约束、统一规范、分类生成与选后精修方法；图集仅为概念稿，未逐项采纳 |
| 从图集中选用游戏元素 | [离线关键元素选用目录](../production/ui/art-element-catalog/README.md) | 128个固定编号候选，可按分类、来源和名称筛选，查看原图坐标并导出清单；用户决定具体采用项，不代表资产定稿 |
| 用户已选择的代表样例 | [33项选稿记录与联系表](../production/art/selected-sample-2026-12-11/README.md) | 2026-12-11用户导出，原始JSON按字节归档，全部编号与来源核对通过；后续第6／7步按这些原形设计 |
| 第5步全产品页面与交互 | [UX主规格](ux/full-product-flow.md)、[V3可点击稿](../production/ui/full-product-flow/index.html)、[V4双图与历史弹窗](../production/ui/visual-pair-v2/README.md) | UX v0.4／需求v0.152 含暴击、翻卡与商店。V4图标、通关记录模态、紧凑开战及战斗重排；V3点击稿尚未同步V4，正式可访问性与引擎另评 |
| 双平台与引擎前期验证 | [第3步主报告](../production/technical/platform-feasibility-2026-12-08/README.md)、[边界运行证据](../production/technical/platform-feasibility-2026-12-08/cocos-boundary-runtime-2026-12-09/README.md)、[独立QA终核](../production/technical/platform-feasibility-2026-12-08/cocos-boundary-runtime-2026-12-09/qa-review.md) | 第3步前期范围完成：同源真实双导出、两端有限战斗／输入／模态、合并后后台返回、项目重开、资源失败／重试；真机、真实账号／广告／云端和性能未验，正式引擎未pin |
| 路线第1步实际结果 | [完整单局报告](../production/qa/playtests/playtest-2026-12-08-h4-automated.md)、[QA签字](../production/qa/qa-signoff-h4-natural-2026-12-08.md) | 原生页面三局自然五波、独立账本27项通过；用户暂无修改诉求并允许继续，未补写完整真人逐项验收 |
| 当前扩位后合并保护 | [合并倾向快规](quick-specs/v2-expansion-merge-2026-12-08.md)、[实际执行与验证](../production/workflow-runs/2026-12-08-v2-expansion-merge.md)、[round6摘要](../prototypes/five-gods-v2/evidence/feedback-round6/feedback-summary.json) | D332／需求v0.148；成功激励后持续倾向可配，临界补对／低阶桥接，原T7优先；447逻辑／22界面／11真实Worker通过，不保证永不卡位 |
| 本轮卡文精简 | [简短收益快规](quick-specs/v2-card-copy-2026-12-08.md)、[本次验证](../production/workflow-runs/2026-12-08-v2-card-copy.md) | 22卡只写核心收益／变化；实际效果不变，用户-20%仅例子；D331与需求v0.147 |
| 第三轮三项显示优化 | [第三轮HUD差分](ux/h3-polish-round3.md)、[22卡数值合同](../production/ui/h3-polish-round3/card-content-spec.md) | 界面／攻击轻修整、透明顶部／减字；卡面长说明现按D331精简 |
| 第二轮两项试玩修改 | [第二轮差分快规](quick-specs/v2-feedback-round2-2026-12-08.md) | 选卡阈值稍提高、广告／分享扩位每局共一次；D326–327继续保持 |
| 首轮五项试玩修改 | [首轮差分快规](quick-specs/v2-feedback-round1-2026-12-07.md) | 首轮采用记录；经验频率与重复扩位按第二轮覆盖 |
| 当前五神、技能、卡牌、反应和联动 | [五神战斗总表](five-gods-combat-summary.md) | 从总表进入 [GDD](gdd/five-gods-v2.md) 及各节规范 |
| 这次试玩实际做哪些、分几步 | [五波单局范围](second-playtest-scope.md)、[实现与验证交接](second-playtest-handoff.md) | D292 范围及 H0–H4 顺序；HV 是验收规格，不是自动通过记录 |
| 已做到哪里、下一步是什么 | [会话检查点](../production/session-state/active.md)、[重排依据](../production/workflow-runs/2026-12-14-project-replan.md) | A1、A2 已交付可玩首关，待体验反馈和后续 A3 |
| 前轮短句实际检查 | [当轮执行与验证](../production/workflow-runs/2026-12-08-v2-card-copy.md)、[round4摘要](../prototypes/five-gods-v2/evidence/feedback-round4/feedback-summary.json)、[round5范围维护](../prototypes/five-gods-v2/evidence/feedback-round5/summary.json) | 当时428逻辑／7HUD、范围维护6数值／7HUD；历史证据保留，本轮UI与卡文源码保持 |
| 哪些检查真的运行过 | [本轮反馈QA](../production/qa/2026-12-08-v2-feedback-round3.md)、[新版摘要](../prototypes/five-gods-v2/evidence/feedback-round3/feedback-summary.json)、[第二轮历史QA](../production/qa/2026-12-08-v2-feedback-round2.md)、[H3历史QA](../production/qa/2026-12-07-v2-h3-operation-ui.md) | 428逻辑／22界面／11真实Worker、61张本次图；实际审图范围与未验项另列，旧记录仅支持各自构建 |
| 直接操作本批原型 | [本机预览](http://127.0.0.1:8766/)、[启动与验证说明](../prototypes/five-gods-v2/README.md) | 本地服务运行时可用；选偏好后正常随机开局 |

## 专题文档

### 战斗与关卡

| 专题 | 当前文档 | 覆盖与边界 |
| --- | --- | --- |
| 五神三层能力、12 普攻卡、两联动、水宠 | [五神 GDD](gdd/five-gods-v2.md) | 总表及 GDD 各节链接到详细设计来源；以各节最新采用记录为准 |
| 运动、碰撞、动作顺序、元素资格 | [战斗执行细则](combat-execution-rules.md) | D320 的 G1–G3 合同与 BC；部分内部边界已有 H2 证据，完整 36BC 未全部验收 |
| 基础普通怪 | [六基础怪](basic-enemy-roster.md) | 六种已有起测设计；g1 只用其中实际投放者 |
| 元素普通怪 | [六元素怪](elemental-enemy-roster.md) | 六种已有起测设计；H2 只接 g1 实际名单 |
| 精英 | [六精英](elite-enemy-roster.md) | 已有起测设计；g1 无精英，不能把 H2 当精英运行证明 |
| Boss | [六 Boss](boss-roster.md) | 已有起测设计；g1 为壁垒、风暴两种，其他四种未因 H2 自动实现 |
| 敌人与水宠交战 | [敌对水宠合同](enemy-water-pet-combat.md) | 独立宠伤、归属、动作与旧弹；H2 仅覆盖 g1 实际敌人 |
| 五波名单、批次与投放 | [阶段混编](stage-wave-composition.md) | 按关卡确定真实名单；g1 共 202 个原始敌，不套成熟档供给 |
| 跨关成长与城墙 | [关卡成长与墙](stage-growth-and-wall-proposal.md) | D289–291 等已采规则；当前单局用 g1，跨关成长和墙节点仍需各自运行验证 |
| 参数来源与历史实验 | [战斗参数](combat-parameters.md)、[验证入口](combat-validation-plan.md) | 当前规则按其顶部回链；旧 CP／VP 和旧版截图不作为新版通过证据 |

24 种敌人已有设计，不等于 24 种都已实现。当前 H2 接入的是 g1 的行军、潮膜、疾跑、投掷、壁垒、风暴六种。

### 培养、赛季与每日道具

| 专题 | 当前文档 | 当前状态 |
| --- | --- | --- |
| 培养计入、成本、奖励、差距与生效 | [局外培养](god-training-proposal.md) | D294–299 等已有起测规则；不在当前单局原型接入范围 |
| 换季继承、预算到账、多季回归 | [赛季继承](season-inheritance-proposal.md) | D300–302 已采用；跨版本规则回放与实际账号流程仍待后续 |
| 20 道具、抽取、保留与替换 | [每日道具主稿](daily-statue-buff-proposal.md) | 公开效果与采用过程入口 |
| 道具组合、实例、奖励串行、日清与季切 | [每日道具执行细则](daily-buff-execution-rules.md) | D319 受托执行设计已补齐；未接入 H2 |
| 每日道具起测数值 | [道具参数及采用状态](daily-statue-buff-tuning-proposal.md) | 与主稿及执行稿组合阅读；文件名含 proposal 不等于所有条目仍待确认 |

### 界面与记录

| 专题 | 当前文档／目录 | 当前状态 |
| --- | --- | --- |
| 已确认战斗交互 | [HUD-v2](ux/hud-v2.md) | 随机按钮召唤、合法合并、点击神像开 FIFO、暂缓及暂停规则已定 |
| H3实际界面规格与审查 | [H3规格](ux/h3-battle.md)、[交互模式](ux/interaction-patterns.md)、[原型可访问性](accessibility-requirements.md)、[美术基线](art-bible.md)、[审查目录](../production/ui/h3/) | UX、美术、UI程序员实际参与；原型准则由工作室受托选择，不等于正式产品tier或真实宿主认证 |
| 第三轮界面与攻击修整 | [本轮规格](ux/h3-polish-round3.md)、[制作与审查目录](../production/ui/h3-polish-round3/)、[本轮QA](../production/qa/2026-12-08-v2-feedback-round3.md) | 透明HUD／精简文字／22卡具体值；轻量表现改动，玩法core与JSON保持 |
| 布局参考 | [390 宽线框](../production/ui/battle-v2/wireframe.png)、[360 宽线框](../production/ui/battle-v2/wireframe-360.png)、[局部细节](../production/ui/battle-v2/wireframe-detail.png) | 静态布局参考；不是 H3 可操作构建，也不是最终美术 |
| 原型实现 | [第二版原型说明](../prototypes/five-gods-v2/README.md) | H0–H3已接真实操作界面；正式引擎仍未选择 |
| 名称、公式与参数登记 | [实体登记](registry/entities.yaml) | 查来源与引用，不用登记备注取代完整规则 |
| 工作室执行过程 | [执行记录目录](../production/workflow-runs/) | 查实际角色、输入、改动和检查范围 |
| 测试与玩家反馈 | [QA 目录](../production/qa/) | 每份证据只支持其声明的版本和范围 |

## 尚未完成的事项

这是一份按当前材料整理的后续清单，不是新增玩法要求。主文档 §4 的 OD 编号继续保留追溯，已由后续规则补齐的内容不再重复当作未定项。

| 后续事项 | 已有依据 | 尚缺什么 |
| --- | --- | --- |
| 完整体验与后续试玩 | D292、HV-17～18、[H4本轮自动证据](../production/qa/playtests/playtest-2026-12-08-h4-automated.md) | 原生页面3局自然五波胜／重开，独立另3局两胜一败；用户暂无修改并允许继续。完整真人逐项、真机和长期体验仍待，不以小样本作胜率结论 |
| 难度与性能 | 当前起测参数、H2 QA | 随机可达性、满场失败频率、联动自然触发、培养／敌成长配合、设备档位和性能测量；不能用测试条数或静态预算代替 |
| 正式技术与平台 | [首发本机存档 D364](quick-specs/m4-local-2026-12-19.md)、[双端平台研究](../production/technical/platform-feasibility-2026-12-08/README.md) | 两端分别验证本机重进、后台恢复、存储异常和真机性能。D105 账号云档和换机恢复延期，真实广告暂缓 |
| 生命周期的剩余边界 | 培养／赛季／每日执行稿与主文档 §4 | 批量培养与其他属性的后续扩展、跨版本赛季历史规则、后台恢复时限及平台在途权益／损失补偿；已定多季回归、普通跨06和尾局规则沿当前稿，不重新打开 |
| 全产品文档终审 | 当前主文档和本导航 | 正式视觉／可访问性承诺与平台细则收口后，再做全产品一致性及实现就绪审查；本次只整理入口和状态 |

## 当前规则与历史材料怎么区分

- **设计采用、实现完成、运行验证是三种不同状态。** D／FR／AC 记录规则和验收条件；运行结论须查对应版本的 QA 与证据，不能由“已采用”推导出“已通过”。
- 先看入口顶部的当前状态，再查具体专题的最新采用记录。旧段落中的“待定／未开发”如果已有后续明确规则或实现证据，应按后续记录解释；本次没有逐句改写全部历史。
- 主文档保留历次决定；专题提供细节。若发现真正冲突，按最新明确决定和具体合同核对来源，不能凭文件名、行数或单一摘要自行覆盖。
- [首版内容记录](first-release-content.md)、[早期技能与反制](skills-and-counters.md)、[早期辅助技能](support-skills.md)、[历史线框](../production/ui/battle-v2/archive/)、[需求采集快照](../production/requirements-intake/)及[会话快照](../production/session-state/snapshots/)用于追溯，不直接作为当前实现规格。
- 《初步设想》是最初来源，最新决定保存在项目需求文档。
