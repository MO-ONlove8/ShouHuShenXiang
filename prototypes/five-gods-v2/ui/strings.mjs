// PROTOTYPE - NOT FOR PRODUCTION
import {cardDescription} from './card-details.mjs';
// Chinese source catalogue. Visible text and accessible names are resolved here.
export const GODS = Object.freeze(['wind', 'thunder', 'water', 'fire', 'ice']);
const ZH = Object.freeze({
  beginUpgrade:'看广告 · 本次无限刷新，可选 2 张', refreshUnlocked:'刷新', choiceCounter:'已选 {n}/2 · 本次可无限刷新',
  keepHint:'可锁住 1 或 2 张。换出的卡会取消勾选。', noOther:'当前无其他可换卡', unlockFirst:'请先解锁一张卡',
  expiredCard:'阵容有变，已补入可选的强化。', oneOnly:'仅领取 1 张，本次选卡将结束', oneConfirm:'只领这张', changeMind:'返回选择',
  demoAd:'模拟激励广告', demoHint:'本地演示，不会播放真实广告。', adShop:'看完后可从全部货架自选 1 件，柜台与货架共用本次名额。',
  adCard:'看完后可反复刷新，本次最多领取 2 张。现有候选、锁定与勾选都会保留。', adDone:'模拟看完', adCancel:'取消观看',
  adFail:'模拟失败', adDelay:'模拟延迟到账', adCheck:'正在核验本次广告，可先暂退。', adRetry:'本次未解锁，原选择已保留。',
  dismiss:'关闭，保留本次选择', leaveRun:'放弃本局', leaveCheck:'确认放弃本局？', leaveHint:'放弃后直接返回首页，本局没有奖励或新商店。', stay:'回到暂停页',
  continueShop:'继续上次商店', home:'返回首页', trialReward:'培养资源试算 +{n}（未入账）',
  dayLoadout:'今日持有', dayEmpty:'今日尚未领取', notActive:'效果待接入', bagNote:'每日 06:00 更新（北京时间）', profileWarning:'本机未能读取或保存进度，本次商店可能只在当前页面有效。',
  aim:'点按战场施放 · 再点图标取消', cast:'在战场施放 {name}', castDone:'{name}已施放', casting:'生效 {n} 秒', seconds:'{n} 秒', dailyReady:'就绪',
  itemHint:'主动道具可拖到战场，也可选中后点战场。瞄准时战斗继续。', passiveLine:'本局道具', walletBonus:'聚宝囊已获得 {n} 金币',
  title: '五神守城', prototype: '五波单局 · 战斗原型', loading: '正在唤醒神像…',
  lobbyEyebrow: '五神相伴，守住此城', lobbyTitle: '准备守城', lobbyBody: '选择本局偏好神。召唤时更容易遇见它；每局前两次召唤必为不同神灵。',
  preferenceLegend: '本局偏好', preferenceSelected: '已选择{god}神',
  lobbyTip1: '召唤神灵，守住城墙', lobbyTip2: '同神同阶，合二为一', lobbyTip3: '神像发亮，点击选卡',
  start: '开始守城', startBusy: '正在入城…', startHint: '请先选择一位偏好神', preferenceHint: '本局固定 · 正常随机召唤',
  trainingHint: '本局试算 · 每位神灵培养 {count} 次', trainingLabel: '培养试算', trainingNone: '未培养',
  trainingEach: '各 {count} 次', trainingNote: '仅本局生效，攻击和暴击率都会提高。',
  lobbySettings: '设置与培养试算', lobbySettingsBody: '调整显示效果，或试试不同培养次数对本局战斗的影响。',
  wave: '第 {wave} / {total} 波', waveAria: '第{wave}波，共{total}波', battleTime: '战斗时间 {time}',
  pause: '暂停', pauseAria: '暂停战斗', settings: '设置', settingsAria: '打开界面设置',
  wall: '城墙', wallHp: '城墙生命 {hp}，上限{max}', coinsAria: '余额{coins}金币', summonAria: '随机召唤，消耗{cost}金币',
  summonFull: '阵位已满，先合并同神同阶', summonPoor: '还需{amount}金币', summonReady: '随机神种 · 随机开放空位',
  summonFullExpandable: '阵位已满，可合并或模拟扩位',
  expansionEntry: '扩位 +{gain}', expansionLocal: '本地模拟', expansionAria: '本局一次本地模拟扩位，开放{gain}个阵位',
  expansionEyebrow: '阵位已满', expansionTitle: '开放更多阵位', expansionBody: '当前 {capacity} 位，成功后开放至 {total} 位。战斗已暂停，原有阵容保持。',
  expansionDisclosure: '本地模拟广告，未接入平台', expansionNote: '每局可成功扩位一次。召唤仍需金币。',
  expansionAd: '模拟广告成功', expansionFailed: '模拟失败', expansionCancel: '取消并返回',
  expansionApplied: '已开放{gain}个阵位', expansionCanceled: '已取消，阵位保持不变', expansionFailure: '模拟失败，阵位保持不变',
  formationAria: '神灵阵位，两排七列', slotAria: '第{slot}格，{god}神，{tier}阶', emptyAria: '第{slot}格，开放空位，不可移动到此格', lockedAria: '第{slot}格，尚未开放',
  tier: '{tier}阶', sourceAria: '已选合并源', targetAria: '可合并目标', selectSource: '点击另一位同神同阶，完成合并',
  mergeInvalid: '只可合并同神同阶，空位不能移动', maxTier: '已达最高阶',
  statueAria: '神像，{count}份待选强化，点击打开队首', statueEmptyAria: '神像，暂无待选强化',
  pendingBadge: '{count}', statueCaption: '待选强化', statueRest: '守护神像',
  pendingNotice: '获得待选强化，点击下方神像查看', summonedNotice: '{god}神{tier}阶降临', mergedNotice: '合并成功，{god}神升至{tier}阶',
  autoOpenedNotice: '{message}，已自动开启 1 格',
  choicesEyebrow: '神像赐福', choicesTitle: '选择本局强化', choicesCount: '第{number}份 · 还有{pending}份待处理',
  choicesSingle: '选择 1 张，本局生效',
  choiceEmpty: '暂时没有适用的强化', choiceEmptyBody: '这份机会仍会保留。暂缓后，等阵容变化再来看看。',
  choiceShort: '候选不足三张，按当前合法卡池显示', candidateAria: '{name}，{description}',
  lock: '锁定', unlock: '解锁', lockAria: '锁定{name}', unlockAria: '解锁{name}', selected: '已选', locked: '已锁',
  coreLearn: '学习核心', coreUpgrade: '核心强化', normalUpgrade: '普攻强化', teamUpgrade: '全队强化',
  confirm: '确认强化', defer: '暂缓', choiceApplied: '强化已生效', choiceDeferred: '已暂缓，机会与候选保留',
  pauseEyebrow: '稍作休整', pauseTitle: '战斗已暂停', pauseBody: '神灵与来敌都停在这一刻。准备好后，再继续守城。',
  criticalTitle: '本局暴击率', criticalMultiplier: '暴击伤害 ×{multiplier}', criticalRate: '{rate}%',
  criticalHit: '暴 {amount}', damageTrace: '<0.01', criticalActive: '会心已生效',
  backgroundTitle: '欢迎回来', backgroundBody: '战斗已在离开时暂停，没有补跑离线时间。点击继续回到原来的一刻。',
  resume: '继续守城', help: '操作说明', back: '返回', backPause: '返回暂停',
  settingsTitle: '界面设置', settingsBody: '只调整画面与输入体验，不改变战斗规则。',
  textSize: '文字大小', textNormal: '标准 100%', textLarge: '放大 125%', reducedMotion: '减少动态效果', alternatePalette: '辅助配色', enabled: '开启', disabled: '关闭',
  controlsTitle: '守城指南', controlsTouch: '点击或拖动同神同阶进行合并；只有右侧图标按钮可以召唤。神像有待选份数时，点击它打开强化。',
  controlsKeyboard: 'Tab 切换焦点，方向键移动，Enter / Space 确认。S 召唤，U 查看强化，Esc 取消选择或暂停。',
  controlsGamepad: '手柄方向移动，A 确认，B 返回，Start 暂停；肩键滚动长面板。',
  controlsPause: '选卡与扩位时战斗暂停。每份强化看一次广告可无限刷新，同时可选两张。主动道具拖入战场施放，也可点选后点击战场。',
  resultWin: '此城无恙', resultLoss: '城墙失守', resultWinBody: '本局来敌已清，神灵守住了这一城。', resultLossBody: '这一局到此为止。重整阵容，再守一次。',
  resultTime: '战斗用时', resultKills: '击败来敌', resultWave: '抵达波次', resultSummons: '召唤次数', resultGrowth: '已获强化',
  again: '再来一局', prepareAgain: '重新选择偏好，开启独立新局',
  processing: '处理中…', processingAria: '正在等待战斗响应', errorTitle: '暂时无法继续', errorBody: '战斗已安全停止。请重试加载，不会自动重开或发放奖励。',
  retry: '重新加载', errorDetails: '错误信息', connectionLost: '战斗连接中断，请重新加载',
  unknown: '—', genericRejected: '当前无法执行这项操作', invalidData: '战斗数据尚未就绪',
  portraitHint: '竖屏体验更舒适', screenLabel: '五神守城战斗', canvasLabel: '自动战斗场景，敌人从上方向城墙前进',
  activeGodCount: '场上{count}位神灵', resultLocked: '本局已结束',
  god_wind: '风', god_thunder: '雷', god_water: '水', god_fire: '火', god_ice: '冰',
  god_windFlavor: '风起 · 牵引扩散', god_thunderFlavor: '雷鸣 · 连锁传导', god_waterFlavor: '潮生 · 增益灵宠', god_fireFlavor: '焰燃 · 范围灼击', god_iceFlavor: '霜落 · 减速穿行',
});

const CARD_NAMES = Object.freeze({
  team_critical: '会心',
  wind_enlarge: '风刃扩大',
  wind_multi: '多风刃',
  wind_attack: '风神攻击力提升',
  thunder_5: '雷增传导 · 五敌',
  thunder_7: '雷增传导 · 七敌',
  thunder_dual: '双雷电',
  fire_speed: '火普攻加速',
  fire_dual: '双火球',
  fire_attack: '火神攻击力提升',
  ice_pierce: '冰锥穿透',
  ice_attack: '冰神攻击力提升',
  ice_dual: '双冰锥',
  wind_core_1: '学习持续龙卷',
  wind_core_2: '强化持续龙卷',
  thunder_core_1: '学习同区天雷三击',
  thunder_core_2: '强化同区天雷三击',
  water_core_1: '学习潮汐灵宠',
  water_core_2: '强化潮汐灵宠',
  fire_core_1: '学习火龙穿行',
  fire_core_2: '强化火龙穿行',
  ice_core_1: '学习冰球／冰凤凰',
  ice_core_2: '强化冰球／冰凤凰',
});

const REASONS = Object.freeze({
  'daily-no-source':'先召唤一位神灵', 'daily-no-target':'暂无可攻击的敌人', 'daily-not-implemented':'此道具暂未接入战斗',
  'daily-cooldown':'道具正在冷却', 'stale-offer':'这份商店已结束', 'stale-attempt':'该次观看已经处理', 'verification-pending':'正在核验原广告',
  'shelf-locked':'可免费从柜台选择一件', 'already-owned':'今日已持有', 'replacement-required':'请选择要换下的同类道具',
  'insufficient-coins': '余额不足，等待击败来敌后再试', insufficient_coins: '余额不足，等待击败来敌后再试',
  'capacity-full': '阵位已满，请先合法合并', capacity_full: '阵位已满，请先合法合并',
  'result-locked': '本局已结束', result_locked: '本局已结束', paused: '战斗暂停中',
  'not-in-choice': '当前没有打开的强化面板', not_open: '当前没有打开的强化面板',
  no_pending_opportunity: '暂时没有待选强化', already_open: '强化面板已经打开',
  selection_required: '请先选择一张强化', double_selection_required: '本份需要选择两张强化',
  selection_limit: '已达选择数量，请先取消一张', select_limit: '已达选择数量，请先取消一张',
  lock_limit: '最多锁定两张候选', refresh_used: '本份刷新已经使用',
  refresh_not_entitled: '请先获取本地刷新资格', insufficient_candidates: '当前候选不足，仍可暂缓',
  invalid_lock_count: '最多锁定两张候选', lock_count_required: '最多锁定两张候选',
  no_replacement: '当前没有可替换候选', no_refresh_pool: '当前没有可替换候选',
  candidate_invalidation_pending: '候选状态暂不可用，请暂缓后再试',
  duplicate_receipt: '这份本地权益已处理', already_entitled: '本份资格已经获得',
  'stale-generation': '新局已经开始，请重新操作', 'stale-unit': '阵容已变化，请重新选择',
  'not-battle': '请先开始守城', busy: '正在处理上一项操作，请稍候',
  'not-full': '阵位还有空位，可继续正常召唤', 'capacity-max': '阵位已全部开放',
  'expansion-used': '本局扩位机会已使用，请先合并同神同阶',
  'invalid-expansion-state': '当前无法打开扩位模拟', 'stale-expansion': '这份扩位模拟已结束，请重新打开',
  'expansion-active': '请先完成或取消扩位模拟', background: '请回到前台后继续这份操作',
});

export function t(key, values = {}) {
  const text = ZH[key] ?? ZH.genericRejected;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? '—'));
}
export const godName = god => t(`god_${god}`);
export function cardText(card) {
  return {name: CARD_NAMES[card.id] ?? card.name ?? t('unknown'), description: cardDescription(card)};
}
export function rejection(reason) { return REASONS[reason] ?? t('genericRejected'); }
export function numberText(value, digits = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN', {maximumFractionDigits: digits}) : t('unknown');
}
export function timeText(value) {
  if (!Number.isFinite(value)) return t('unknown');
  const seconds = Math.max(0, Math.floor(value));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
