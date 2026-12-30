# M2.9 · 双端翻卡激励视频

[需求 D333、D341](../requirements.md) · [翻卡规则](../gdd/critical-cards-and-daily-shop.md) · [平台准备](../../production/technical/t1-2026-12-15/platform/README.md) · [验证记录](../../production/technical/m29-2026-12-16/README.md)

> 版本记录。自 [M2.10](reward-modes-2026-12-16.md) 起，当前配置改用 `data/m210_rewarded.json`。未开通时四个激励入口均隐藏，模拟仅在专用测试页提供。下文保留 M2.9 当时的交付状态。

## 范围

2026 年 12 月 16 日，负责人确认微信、抖音均未开通。按 M2 首个真实接口选翻卡。小游戏分包使用宿主激励视频接口，缺广告位或接口时仅可免费单选。Web 单文件仍可模拟完成、失败和取消。体力、扩位、商店仍为本地模拟，其他入口不得用翻卡广告位代替。

[广告位配置](../../data/m29_rewarded.json)的 wx 和 tt 分别对应微信、抖音，choice 是该端翻卡激励视频广告单元 ID 字符串，空串为未开通。不能填应用编号、口令、密钥或验证码。只在分包时把当前平台的这一项交给游戏。原始导出缺少分包桥，保留免费入口。

## 触发和兑现

1. 有至少两张有效候选，原份未升级且无进行中尝试，玩家点广告后才创建请求。沿用原对局编号、翻卡编号和尝试编号，广告对象只在场景内复用。切后台时尚未展示的加载作废。
2. 完成加载才请求展示。展示成功和关闭事件里的 isEnded 严格为 true 两者都到齐才把客户端结果送至原翻卡。关闭在前时先保存，展示拒绝优先判失败。暂停广告期间游戏声音，返回时恢复原声音偏好。分享兜底不计，连续激励不启用。
3. 仅给原份双选和无限刷新，保留候选、锁与勾选。重复回调不重复入账。明确取消或失败可以按原状态免费单选，也可再试。后台到达的结果等恢复后再处理，不凭前台事件判成功。
4. 进入展示前等 15 秒无加载结果，按加载失败回原份。已请求展示后 90 秒未确认或关闭状态不明，只显示等待，可暂缓继续战斗。原份不能重复发起、确认或刷新。迟到结果只处理原尝试。计时器不会发奖励。未得最终回调时该份可能持续阻塞后续翻卡；若对局结束且原生单例仍有悬案，本场景关闭后续激励入口以防新旧串单。
5. 服务端凭证核验、持久化对账和进程退出后的补发尚未接入。当前可配置链路用于客户端联调，不能作为正式服结算凭证。不得以这套模拟验证签收真机广告。

## 平台依据

微信使用[创建激励视频](https://developers.weixin.qq.com/minigame/dev/api/ad/wx.createRewardedVideoAd.html)和[关闭事件](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.onClose.html)。为禁用分享兜底，项目在微信基础库低于 3.7.7 或无法确认时保留免费路径。

抖音使用[激励视频指南](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/ad/incentive-ads)和[创建接口](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/tt-create-rewarded-video-ad)。遵循单例和前后台事件差异，不用停留时长判断完播。
