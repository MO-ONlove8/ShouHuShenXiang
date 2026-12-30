# H2 调度与代码审查记录

2026-12-07。适用原生 studio-team-combat 的整合/验证阶段，并读取原生及上游 studio-code-review；PORTING覆盖上游逐文件审批。输入代码combat/session、现行D320与快规FOUND；AGENTS/WORKFLOW/规则FOUND；根CLAUDE.md ABSENT，项目原生AGENTS与PORTING为实际标准；正式引擎/ADR/story ABSENT。实际配置解析guided、engine与所有specialists unset。

## 责任与迁移

RunSession继续唯一拥有原敌HP/奖励/钱包、波控制、成长、随机和timeline；Combat driver只经受限方法申请命中、位置更新、旧弹账和事件。runtime组合Elements/Actors/Field/Book/Abilities，没有UI依赖或循环import；session不导入runtime。相同配置的可信JSON存档先恢复session，再注入已恢复driver；不承诺任意外部存档校验。

每次真实事件先推进到事件刻，按当前分段敌路径推进field及actors，再执行该S层。S3统一先发布所有单位动作；S4末段/材料接触/命中固定顺序，零距链是父局部有限子事件。S6认领先释放后竞争。S7旧弹/已发起动作按attackOrder逐条取收据，每条先复验与结HP/结果，排空后新起手；墙破立即锁定且唯一发布。实际Actor事件后请求S8，最后旧墙弹结算能够在该刻判胜。

预测纯读至下一已有事件、状态到期、准备、Actor边界或内部网格，票含motionVersion；轨迹改变拒旧票并重算。合法正常端点在新epoch只用当刻零长截面重算，绝不补扫旧区间；Book仍保联动[born,end)资格。0.05秒上限是外注工程精度，外部advance切片不改变网格。

## 只读代码审查

- ADR Compliance：NO ADRS FOUND。代码头及引用未发现ADR；目录非Git，未推断提交历史。无正式story，story AC/Testability矩阵N/A；快规及回归有注入边界可独立复现。
- Architecture：MINOR ISSUES。依赖方向、单一资源/HP/RNG账和UI分离成立；driver接口较宽，后续生产化可拆分调度与只读查询接口，不能直接导入原型作正式游戏。
- SOLID：ISSUES FOUND（建议）。Runtime通过具体组件组合，扩敌/新能力仍需显式改分派；这是当前有限g1原型，不宣称框架可任意扩展。没有单例全局状态。
- Standards：配置外注与依赖注入可核；公开API合同在README及本目录。部分public薄包装未逐方法doc comment，session handler及plan超过40行/复杂分支，接口为具体ES类而非生产接口；列为原型可维护性建议，不用格式整改代替边界行为验证。
- Game-specific：固定内部网格、真实接触及JSON同构测试；核心无Node/DOM/网络/Math.random依赖。热路径存在数组/structuredClone分配，实例/ID账保存整局历史；没有profiler/帧时预算，性能NOT ASSESSED，不给无数据的裕量结论。持久化仅可信同构建。
- Positive observations：权威状态没有复制到UI；反应计划与原子HP提交再后置状态明确；旧实例保存原源快照，有限资格按原ID，测试可查到真实收据与事件时间。

Engine validation: NOT ASSESSED — no engine configured (`engine.name` unset in `project.yaml`)。

代码审查总体 Verdict：NOT ASSESSED，原因是引擎审查未配置；已执行无界面架构检查与回归不等于引擎批准。实际行为必改由QA回归跟踪，在[本批QA](../qa/2026-12-07-v2-h2-combat-runtime.md)关闭后才形成H2实现结论；无正式story收口、提交或发布步骤。
