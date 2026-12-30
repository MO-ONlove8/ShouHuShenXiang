# 五境敌人动作与头像 · M3 补充

2026-12-16　[资产登记](../asset-manifest.md) · [离线动作查看](../../../production/technical/m31-2026-12-16/18种怪物动作图鉴.html) · [透明底预览](../../../production/art/m3-cast-2026-12-16/sheet.png)

## 交付规格

沿用 12 月 14 日已确认的基础、元素、精英及首领四组 V2 图鉴和 M2 战场比例。源图保留在本项目，逐张路径、SHA-256、取样框、排除区、翻转、有效轮廓和格内放置位置记录在[来源清单](../../../production/art/m3-cast-2026-12-16/manifest.json)。生成品保存在 [Creator 资源](../../../src/creator/assets/resources)，使用 256 色透明 PNG。每格四边隔离 2 像素，角色锚在躯干下方，阴影由战场绘制。头像以中心为锚。

| 资产 | 文件 | 逻辑框与锚点 | 图集像素 | 格宽高 | 有效帧 |
| --- | --- | --- | --- | --- | ---: |
| ASSET-009 | castField.png | 88×64，44/59 | 1896×1392 | 158×116 | 140 |
| ASSET-010 | castLeaders.png | 174×124，87/114 | 1855×1140 | 265×190 | 36 |
| ASSET-011 | castGuide.png | 72×72，36/36 | 888×592 | 148×148 | 24 |
| ASSET-012 | sfx/foe_*.mp3 | 32 kHz 单声道 | 44,010 字节 | 0.18–0.324 秒 | 18 条 |

- [基础及元素取样](../../../tools/m3/frames-field.cjs)、[精英取样](../../../tools/m3/frames-elite.cjs)、[首领取样](../../../tools/m3/frames-boss.cjs)按原稿定姿。相同姿势共用格子，动作帧数包含两套换色状态。原稿缺少连续中间画的角色使用已有姿态组织短循环。
- [生成器](../../../tools/m3/cast.cjs)按轮廓去背景，删除墙体、标注和纸底，保留身体内浅色。变相者的火相按原稿局部配色生成完整移动和出手。熔霜使用原稿熔甲、中间态与霜甲，移动和攻击的霜甲沿用熔甲姿势转换。两者的两套动作共用相位内索引。
- [运行映射](../../../src/creator/assets/EnemyFrames.ts)只管理新增 18 种，老 6 种沿用已交付战斗动画。24 个头像共享原图集帧引用，仅释放一次。战役表的旧 skin 字段兼容原规则版本，新角色按物种选择图集。
- [音效生成器](../../../tools/m3/cast-audio.cjs)按击墙、疗援实际治疗、潮雷发射触发。保留已有 4 声道预算及组内间隔。图鉴可逐个试听，不触发战斗结算。
- [战场排布检查](../../../production/technical/m31-2026-12-16/qa/fixture-cast-field.png)和[首领排布检查](../../../production/technical/m31-2026-12-16/qa/fixture-cast-leaders.png)使用单独的测试队形。验收点包括无临格串图、脚底和阴影贴合、额甲无背景洞、出手方向连续、读数不挡脸。透明度检查见 [alpha.json](../../../production/art/m3-cast-2026-12-16/alpha.json)。

## 复现

在仓库根目录按顺序运行。重新生成基础 UI 或音库后也需执行以下步骤。使用项目现有 Node 24、Sharp、FFmpeg 和 Creator 3.8.8。

```powershell
node tools/m3/cast.cjs
node tools/m3/cast-audio.cjs --write
node tools/m3/gallery.cjs
node --test tests/m3/cast.test.mjs
```

更新图集后需完整导出。小游戏将三张图放在 foes 包，声音与原音库同放 arena 包。首页加载不依赖这三张贴图。
