# 守护神像

竖屏五神守城游戏。召唤神灵，合成同神同阶的角色，在战斗中选择强化，守住城墙和神像。

## 紫雷连锁

雷神普攻从手边发出，电头碰到敌人后跟随目标。每隔 0.25 秒结算一次命中，上一段电弧在跳转后短暂保留。基础攻击间隔、每段伤害、双链分头索敌和 3 / 5 / 7 个目标上限保持原设定。冰凤凰已恢复到风刃潮汐版的 16 帧造型。

本仓库使用项目自制的电弧和声音，包括 2.47 秒凤鸣。构建工具也支持在本地替换电弧图集、雷电首跳声和凤鸣。运行时只读取已打包的资源。

## 风刃潮汐

风神小技「疾风横扫」挥出扇形风刃，接触目标后散开。水宠首击在身后升起浪墙，近处的浪花从脚边卷过。冰凤凰使用新制作的短呼和长鸣，冰球和火龙沿用原声。

[美术与音效制作说明](production/art/crest-2026-12-30/README.md)

## 五神图鉴

在培养列表点头像，可以查看神灵的定位、攻击力、暴击率和三类技能。水神的增益改用阵位左上角的小水滴提示。冰锥普攻初始只能命中一人。确认选择「冰锥穿透」后，每枚新冰锥沿直线最多再打后方一人，造成首击基础伤害的 75%。「双冰锥」只增加发射数量。冰凤凰、冰球和火龙各自播放独立声音。

[冰锥穿透规则](design/quick-specs/ice-line-2026-12-30.md) · [培养页神灵详情](design/ux/training-details.md)

## 潮汐聚风

火龙与冰凤凰从顶部或两侧飞出画面，尾焰和羽翼持续到完全离屏。雷神集中雷击、风神突风弹和水神队友增益各有独立的施放反馈。水宠首次有效爪击触发一圈水元素附着，龙卷扩大吸附范围，在原有伤害圈外慢慢聚拢敌人。

[技能规则与验收](design/quick-specs/tide-flight-2026-12-30.md) · [战斗参数和重放](docs/architecture/tide-sketch.md)

## 五神赐福

本次更新加入风卷、水宠破浪和爪击、冰凤凰、冰晶球与霜环。翻牌从金色法阵展开，确认后所选牌飞向阵位。多发普攻分头索敌，只有一个目标时保留原普攻威力。首次学习一级核心技能后，优先出手的神灵只需准备 0.6 秒。

[多发普攻与技能首发](design/quick-specs/split-attack-2026-12-30.md) · [翻牌操作](design/ux/blessing-reel.md)

## 五神战技

五神从手掌或杖尖发射，双弹分路，冰弹贯穿后继续飞行。战斗使用项目样片的绘制代码和分轨素材，按真实目标、技能和命中播放。三连天雷逐击发声，火龙分出场和首击两个阶段。

[攻击与命中设计](design/quick-specs/reel-combat-2026-12-30.md) · [音效设计](design/audio/audio-reel-combat.md) · [改版前的暮色石庭](https://github.com/MO-ONlove8/ShouHuShenXiang/tree/073ec9533156b06c5220ee28b5875d29aad95074)

## 暮色石庭

这一版以正面小神将和两排七列的战阵为中心，统一了启动、大厅、培养、选卡、图鉴、结算和商店的界面。战斗采用原创配乐与独立音效。开局有五个阵位，召唤时有机会扩位。战斗和存档规则保持不变。

[改版前的原版工程](https://github.com/MO-ONlove8/ShouHuShenXiang/tree/ed05c85d6ba327b6939a65ddce7168941d376b38) · [界面设计说明](design/ux/pocket-court.md) · [设计需求](design/requirements.md)

![启动、大厅、培养、战斗、选卡和商店](production/ui/pocket-court-2026-12-30/暮色石庭-试玩截图.png)

## 工程入口

使用 Cocos Creator 3.8.8 打开 [src/creator](src/creator)，载入 [Battle.scene](src/creator/assets/Battle.scene) 预览。场景、脚本、图片、音效和 .meta 文件一起纳入版本控制。

| 目录 | 内容 |
| --- | --- |
| [design](design) | 玩法需求、数值、角色、技能、界面及音频设计 |
| [production/art](production/art) | 五神、怪物、首领的设计说明与原画，场景及动作素材 |
| [production/ui](production/ui) | 界面稿、图标与组件素材 |
| [src](src) | Creator 客户端、关卡与服务端源码 |
| [data](data) | 战斗、成长、奖励和每日道具配置 |
| [prototypes/five-gods-v2](prototypes/five-gods-v2) | 战斗逻辑源模块与前期验证原型 |
| [tools](tools) 与 [tests](tests) | 自有的构建工具、素材处理脚本和回归测试 |

## 本地验证

在 Windows 上使用 Node.js 24。将环境变量 CREATOR_388 设为对应版本的 CocosCreator.exe 完整路径。在仓库根目录用 PowerShell 运行以下命令。

```powershell
node --test --test-concurrency=2 tests/t2/*.test.mjs tests/m2/*.test.mjs tests/m3/*.test.mjs tests/m4/*.test.mjs tests/m5/*.test.mjs
$env:M2_DELIVERY = 'm5ice'
node tools/m2/build.mjs web-mobile
node tools/m2/offline.cjs
node tools/m2/offline.cjs --check
```

公开仓库保留项目自身的源码、设计和素材。依赖包、平台密钥、申请材料、竞品参考和本地构建产物均不随仓库分发。历史设计文档中的本机验收链接可能无法在仓库中打开。

## 重新生成素材

游戏工程内已包含生成好的运行时资源。制作素材时可从首个提交恢复改版前的图集底图，并用当前版本的原画重新生成。以下命令只在工作副本内恢复五个底图文件，不切换分支。素材工具使用 Playwright、Edge、sharp 0.35.5、Python、NumPy 和 FFmpeg。

```powershell
$before = 'production/ui/pocket-court-2026-12-30/before'
New-Item -ItemType Directory -Force -Path $before | Out-Null
git archive --format=tar --output="$before/base.tar" ed05c85d6ba327b6939a65ddce7168941d376b38 src/creator/assets/resources/title.jpg src/creator/assets/resources/home.jpg src/creator/assets/resources/valley.jpg src/creator/assets/resources/play_ui.png src/creator/assets/resources/play_ui.json
tar -xf "$before/base.tar" -C $before --strip-components=2
node tools/m5/pocket-art.cjs --check
python tools/m5/pocket-sound.py --check
python tools/m5/reel-audio.py --check
node tools/m5/reel-strokes.cjs --check
node tools/m5/reel-special.cjs --check
node tools/m5/reel-cards.cjs --check
node tools/m5/trio-vfx.cjs --check
node tools/m5/tide-vfx.cjs --check
node tools/m5/surge-vfx.cjs --check
```

运行时包使用本地账户，不包含平台登录凭据。离线试玩文件由构建命令生成到 production/technical/m5ice-2026-12-30。通过素材检查后，如需实际写回图集与音频，可在对应脚本中使用 --write 选项。
