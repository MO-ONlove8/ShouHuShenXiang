# 五神第二版：独立专家评审记录

## Review — 2026-12-05 — Verdict: NEEDS REVISION

Review mode: solo · Workflow: minimal · 用户额外要求的独立领域评审

Scope signal: L（多系统整合的粗略信号，非工期估算）

Specialists: game-designer `/root/combat_design_review`；systems-designer `/root/combat_systems_review`；ai-programmer `/root/combat_ai_qa_review`；qa-lead `/root/combat_qa_review`。

Blocking items: 3（实现前） | Recommended: 3（带入下一阶段）

Prior verdict resolved: First review

**设计推进结论：可保留用户暂定的五神普攻/核心主表，继续卡池与融合设计。** 四位专家未提出必须先推翻数值的设计否决。**实现规格结论：NEEDS REVISION；实战平衡、手感、可读性与性能：NOT ASSESSED。** 不把静态算术当玩法验收，不据此开始开发。

本记录执行studio-design-review Phases 1–4，并按用户要求补充独立领域专家；不是full模式，未调用创意总监作senior签核。原生/上游流程、PORTING、WORKFLOW、design-docs均已读取，配置实际解析为solo/guided/minimal。目标是[五神GDD](../five-gods-v2.md)，最新输入为[需求v0.70](../../requirements.md) D172–174及D154–171。评审期间主代理同步了旧稿接受标签；专家按转交的同一最新用户决定审查，未把旧“待选”文字当新决策。

### 完整性、依赖与数值一致性

- minimal无强制GDD章节；自愿GDD的五标准节均PRESENT：Overview、Detailed Rules（Detailed Design别名）、Edge Cases、Dependencies、Acceptance Criteria。独立Player Fantasy/Formulas/Tuning Knobs标题未设，属本阶段建议，不构成阻断；普攻公式/变量/例见系统起测表。
- 完整GDD已分节读取。CLAUDE.md不存在，以本项目AGENTS/WORKFLOW/PORTING为项目上下文；不为缺Claude专用文件新增门槛。
- 实体注册表各类均为空，无现有注册值可比较；对照需求、brief与依赖文档作跨文档核对。全稿检索`主1A|100%|0.35|0.20|80%|140|160|240|17秒|22秒|完整.*CD|一次正常雷|5名|人数`（小数点按字面匹配），命中45行，核对正文和表格，不只看Summary。旧版参数仅作历史，不要求新版恢复旧值。
- 下列上游文档均存在，链接有效：requirements、game-brief、skills-and-counters、combat-parameters、combat-validation-plan、ux/hud-v2。下游AI/碰撞/状态事件/卡池/融合为待细化工作，不冒称已有完整GDD或正式引擎架构。关联引用未指向缺失文件。
- 静态条件复算：A10时单敌每秒原始额度风/水6.667、雷8.333、火5.333、冰5.882；满足三敌覆盖风11.333、雷14.167、水9.333、火16，冰仍5.882。50u静态水球0.5秒；100u火龙2.5秒、冰4秒；宠第5/16秒归零分别第8/17秒退出。均不含实际反应/抗性/抢杀损失。

### 实现前必须补（3组）

1. **[AI/QA/系统] 命中与统一事件合同。** 普攻追随移动目标/拦截/碰撞形状与边缘、同距排序、同刻死亡/命中/附着到期/实体退出、免疫失败资格消费、龙卷传播时点和冻结牵引优先。已定的火目标提前失效不爆、雷击杀前敌后可续链、二级HP0宠继续作战不再作为问题。
2. **[AI/策划/QA] 水宠动作与归属。** 精确出生/近身/移动、非Boss内寻敌与换敌、攻击前摇及落空、同敌多宠认领/释放、对墙已发攻击与对宠远程弹体的失效处理。保留17秒硬寿命/22秒CD、旧宠独立、新单位登场施放，不私加全场宠帽。
3. **[系统/策划/QA] 卡牌与新版融合交接。** 各增益分别作用普攻/核心/宠物/产物的边界；新实体的材料资格、接触窗口、仅未结算参与效果的交接、历史命中与元素资格继承、原实体结束及同材料竞争。旧三槽模型不能表达沿途无帽火冰、持续龙卷和水宠未来攻击；先设计新材料合同再定融合倍率。

这些缺口对相应实现构成阻断，允许继续讨论当前阶段的卡池/融合选项；本轮没有声称已经解决。

### 带入下一阶段的建议（3项）

1. **[策划/系统] 冰的选择价值。** 雷单体原始额度比冰高约41.7%，但火单体低于冰，不能断言火雷全面压制冰。分别比较无水/有水、单Boss/群怪，说明冰卡何时值得优先选；不据此偷偷加冻、穿透或伤害。
2. **[策划/系统/QA] 密集收益与旧宠累积。** 火/天雷/火冰核心按实际命中人数线性增长，低副伤仍有正常元素资格；聚拢/挂水/冻结及连续合并旧新宠可能联动。22秒CD约束同单位重召，不是全场宠帽；须未来记录伤害、元素资格、反应和控制分别的实际结果。
3. **[策划/AI/QA] 慢弹与观看。** 目标先死会损失整发/余链，雷短段仍可能很快。未来记录发起/命中/失效、逐跳结果及无操作观看时段，用真实辨识任务检验“看得清”，不以飞行较慢宣称体验通过。

### 本轮已修正文档问题

- 主需求新增D172–174、FR-213～215、AC-210～212；GDD/brief/普攻稿及关联当前摘要同步为已暂定采用，不重复问用户。
- 清理水宠局部稿“已有场上水神首次学习是否即放待定”的残留：沿D124完整22秒准备；D160仅给已学的新召/合并新单位登场例外。
- 按QA建议为AC-210增加3名以上邻居、风无源、火4/8敌及元素资格/状态反例；GDD原AC3/4进一步区分文档/试玩记录完整性与玩法通过，只是将既有验收目的写清，无新玩法决定。
- 普通风6u/2邻各0.35A不自动扩批核心龙卷传播参数；去除核心表中把候选扩散0.70A写为已定总上界的歧义。

### 分歧与独立证据

四位专家对“可继续设计、尚未实现就绪/平衡通过”无实质分歧。策划强调冰/选择期待和操作观看；系统强调剩余预算；AI与QA强调可重复的命中/状态断言。没有把这些不同关注点当成改动用户数值的授权。

- [策划评审](../../../production/design/five-gods-v2/reviews/2026-12-05-gameplay-review.md)
- [系统评审](../../../production/design/five-gods-v2/reviews/2026-12-05-systems-review.md)
- [AI评审与9组未来场景](../../../production/design/five-gods-v2/reviews/2026-12-05-ai-qa-review.md)
- [QA评审与7组未来矩阵](../../../production/design/five-gods-v2/reviews/2026-12-05-qa-review.md)

执行范围：只做本地设计文档、静态一致性与算术检查；无游戏/仿真/浏览器操作/截图/性能/新版真人试玩。12-04旧版浏览器证据不能为本版背书。未改代码/config，未提交/推送/发布或同步飞书。

### 接续设计

用户已授权评估合适后进入下一步，因此直接接续studio-design-system Phase4，形成[卡池结构选项](../../../production/design/five-gods-v2/card-pool-structure-proposal.md)及[经济复核](../../../production/design/five-gods-v2/card-pool-economy-review.md)。新卡入池/新路线保持待选，不用本文的设计推进结论替用户选择。

最终静态检查：18份当前文档156个本地链接有效、无编码替代字符；需求616条定义无重复，规范PR/FR/ER/AC引用均有定义。检查的是文档，不是新版玩法测试。

### 内容回执

以下为本次实际评审输入的内容哈希；后续改动须按变化范围再审，不能把NEEDS REVISION当批准。
Reviewed-Content-Hash: design/gdd/five-gods-v2.md 46a78d075cc08a3bde2501fe40176f30b7c6034f
Reviewed-Content-Hash: design/registry/entities.yaml dfeacb02917f751cb1dfd88cf490c7ec3d8d2d0f
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/requirements.md 2778136f8fb252fbb47ffcac12dac38491d474b0
Reviewed-Content-Hash: design/game-brief.md 459fbc65be231241087ec225041c2b2ea3741f5d
Reviewed-Content-Hash: design/skills-and-counters.md 269d273ca3aa73c545358c59b85cb83e07fd8af0
Reviewed-Content-Hash: design/combat-parameters.md 669616e171f2bd0c3017352a7aaac2378308f7ba
Reviewed-Content-Hash: design/combat-validation-plan.md f2fbc49549b889bfdf6816011ed9a6a443d3078c
Reviewed-Content-Hash: design/support-skills.md 7b02b428af345e82b85a9a04db41b026bc6176b7
Reviewed-Content-Hash: design/ux/hud-v2.md cb854a7573c4af24ab8481b1fe8bb05691bd36dc
Reviewed-Content-Hash: production/design/five-gods-v2/basic-attacks-v2.md 8598857bcba8618fabee938cd2376c7e352fd4c5
Reviewed-Content-Hash: production/design/five-gods-v2/basic-attacks-tuning-proposal.md f39472d80d6e08112fcf105480b530a092729038
Reviewed-Content-Hash: production/design/five-gods-v2/wind-thunder-rules-proposal.md 05780a117c18535489dc1503f7fd2e7beecf3563
Reviewed-Content-Hash: production/design/five-gods-v2/wind-thunder-tuning-proposal.md 69f2fd4efaadcf24f5571c085127492978b3ec25
Reviewed-Content-Hash: production/design/five-gods-v2/fire-ice-rules-proposal.md 5b74ad9a95a5f4e6c0b320e0888ab568832eb02c
Reviewed-Content-Hash: production/design/five-gods-v2/fire-ice-tuning-proposal.md 916596479ce4649e224776569bd268585f991fab
Reviewed-Content-Hash: production/design/five-gods-v2/water-pet-rules.md 606ea7dc71e30339595fbca2064deb89ec845fac
Reviewed-Content-Hash: production/design/five-gods-v2/water-pet-behavior-proposal.md d871f712f0a2ce5dcdf7dc8cc19c344eb4975e4f
Reviewed-Content-Hash: production/design/five-gods-v2/water-pet-tuning-proposal.md 7ff4cfcbe82a629101e80a0cb72745e2e34c77aa
Reviewed-Content-Hash: production/design/five-gods-v2/water-pet-ai-review.md fa7b195d93edb9d41dbe6d2af36bb1de5f8ec751
Reviewed-Content-Hash: production/design/five-gods-v2/phoenix-rules.md d4fcbd6d664db76ae5e19e8a05f912e373821be4
Reviewed-Content-Hash: production/design/five-gods-v2/reviews/2026-12-05-gameplay-review.md 095a4d6fecf029dd5b7d38c0385b28c4b7b91c72
Reviewed-Content-Hash: production/design/five-gods-v2/reviews/2026-12-05-systems-review.md 5cbc5e2daebc491c3bce49ba1d9af5240d2add00
Reviewed-Content-Hash: production/design/five-gods-v2/reviews/2026-12-05-ai-qa-review.md 370208a460e7cdde327ec38738f86a1a396ded71
Reviewed-Content-Hash: production/design/five-gods-v2/reviews/2026-12-05-qa-review.md e5876751d6fb9a6359b361d1e89911ff79d578fb
Reviewed-Content-Hash: production/design/five-gods-v2/card-pool-structure-proposal.md 9f3e968784b2f8bf881ad7c007737fef525b9ad5
Reviewed-Content-Hash: production/design/five-gods-v2/card-pool-economy-review.md e6d811fa7fa7f4f41076610fe64ee02fe0aafe20
Reviewed-Content-Hash: production/qa/playtests/playtest-2026-12-04-user.md 7b97fb778fedab77f6ac829d87205f6ede726b67
Reviewed-Content-Hash: prototypes/five-gods/engine.js c4d0adc2a763cd7f61593ae788a19660fc084527
Reviewed-Content-Hash: prototypes/five-gods/config.js c1798388999e7da9e452669b2187e0e8898092c8
Reviewed-Content-Hash: prototypes/five-gods/evidence/manual-browser-check.md 339035c174334dbfb9e85bb342860a583402760f
Reviewed-Content-Hash: prototypes/five-gods/evidence/check-run.yaml 5046d304f91d726e4e84eb4d3d60bf21ae2e2b88
Reviewed-Content-Hash: production/design/five-gods-v2/design-proposal.md 2632ef57810831c0f4b670cd930401b17ad466e9
Reviewed-Content-Hash: production/design/five-gods-v2/system-constraints.md fa124f5c66449920a2fe44304ab77a62f626e253
Reviewed-Content-Hash: production/design/five-gods-v2/readability-notes.md 44d80e8ab540173508e78550a88f371f8db92b43
Reviewed-Content-Hash: project.yaml 7c7224d3ef331cc6b0cfda1ed7c0233d39510681
Reviewed-Content-Hash: tools/codex/WORKFLOW.md 34c50806a56b0efed2b8405b0ad9256512b58d84
Reviewed-Content-Hash: tools/codex/PORTING.md 5776b50c4be948b39e898b718aad9bed225cefcc
Reviewed-Content-Hash: .claude/rules/design-docs.md cf50a18c461f1176f9195bb37a92c0ad78353df7
