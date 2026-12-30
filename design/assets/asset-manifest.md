# 项目动作资产清单

2026-12-15　[首关选稿与既有编号](../../production/technical/t2-2026-12-15/art/manifest.json)沿用原来的标识。本清单从新增动作开始登记，同一角色的单独投射物和可共用特效分列。

## 首关演出 M2.3

[6 项规格](specs/m23-actors-assets.md)已试装，8 张图集共 256 帧。已在本机 Cocos Web 演出核对，均待目标设备验收。

| ID | 类型 | 资源 | 来源 |
| --- | --- | --- | --- |
| ASSET-001 | 角色 | 投掷者 | [动作](../../tools/m2/actors/thrower.js) |
| ASSET-002 | 投射物 | 石块 | [掌中与飞行共用造型](../../tools/m2/actors/thrower.js) |
| ASSET-003 | 角色 | 金阙战象 | [壁垒](../../tools/m2/actors/bulwark.js) |
| ASSET-004 | 角色 | 水宠 | [水宠](../../tools/m2/actors/waterpet.js) |
| ASSET-005 | 特效 | 拍击水花 | [独立水花](../../tools/m2/actors/waterpet.js) |
| ASSET-006 | 特效 | 城墙受击 | [图集生成](../../tools/m2/actors.cjs) |

## 首关演出 M2.5 · 冰神原图第 11 格

[规格和验收](specs/m25-ice-phoenix.md)沿用既有特效编号，以下登记对应的两套游戏贴图。

| ID | 类型 | 资源 | 来源 |
| --- | --- | --- | --- |
| ASSET-007 | FX-ICE-PHOENIX | 冰凤凰晶翼 | [战斗演示示意](../../production/art/five-gods-style-reference/晶杖冰神角色设计资源包.png) · [飞行动画](../../tools/m2/ice-phoenix.cjs) |
| ASSET-008 | FX-SYNERGY-TI | 携雷翼纹 | [同帧翼尖轨迹](../../tools/m2/ice-phoenix.cjs) |

## 五境怪物与首遇 · M3

[规格、图鉴来源及复现](specs/m31-cast-assets.md) · [动作和音效预览](../../production/technical/m31-2026-12-16/18种怪物动作图鉴.html)

| ID | 类型 | 资源 | 来源 |
| --- | --- | --- | --- |
| ASSET-009 | 角色 | 3 基础、5 元素、6 精英，140 帧 | [普通与精英](../../src/creator/assets/resources/castField.png) |
| ASSET-010 | 角色 | 掠袭、潮雷、攻城、熔霜，36 帧 | [四首领](../../src/creator/assets/resources/castLeaders.png) |
| ASSET-011 | 界面 | 24 类首遇头像 | [头像](../../src/creator/assets/resources/castGuide.png) |
| ASSET-012 | 音效 | 18 条专属音色 | [项目合成配方](../../tools/m3/cast-audio.cjs) |

## M3 正面行进及落脚

[当前规格](specs/m33-stride-assets.md) · [脚步与随机跳跃](../../production/technical/m33-2026-12-16/脚步与随机跳跃.mp4) · [M32 原始规格](specs/m32-front-assets.md)

| ID | 类型 | 资源 | 来源 |
| --- | --- | --- | --- |
| ASSET-013 | 角色 | 首页与战场共用 48 帧 | [三种行进](../../src/creator/assets/resources/frontHome.png) |
| ASSET-014 | 角色 | 普通及精英 256 帧，含火相和[游移者侧身跳](specs/m33-stride-assets.md) | [行进](../../src/creator/assets/resources/frontField.png) |
| ASSET-015 | 角色 | 四首领 80 帧，含霜甲 | [首领](../../src/creator/assets/resources/frontLeaders.png) |
| ASSET-016 | 原稿 | 蓄击者、反冲、疗援正面补绘 | [三张造型](../../production/art/m32-front-2026-12-16/three-front.png) |

## M5-04 · 平台头像

| 编号 | 类别 | 规格 | 成品状态 |
|---|---|---|---|
| ASSET-017 | 平台头像 | [火神与火焰](specs/m504-fire-icon-assets.md) | [微信正式图标](../../production/releases/m504/wechat/守护神像-微信图标.png)，待平台裁切确认，未上传 |
| ASSET-018 | 微信启动画面 | [冷启动](../ux/m5-wechat-title.md) | [原画](../../production/releases/m504/wechat/art/title-master.png)及[运行资源](../../src/creator/assets/resources/title.jpg)，按钮由引擎绘制 |
