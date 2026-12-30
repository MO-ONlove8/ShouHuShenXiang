# 守护神像

竖屏五神守城游戏。召唤神灵，合成同神同阶的角色，在战斗中选择强化，守住城墙和神像。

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
$env:M2_DELIVERY = 'm406'
node tools/m2/build.mjs web-mobile
node tools/m2/offline.cjs
node tools/m2/offline.cjs --check
```

公开仓库保留项目自身的源码、设计和素材。依赖包、平台密钥、申请材料、竞品参考和本地构建产物均不随仓库分发。历史设计文档中的本机验收链接可能无法在仓库中打开。
