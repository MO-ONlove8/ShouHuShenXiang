export const homeWords={
    sidebar:'侧边栏',sidebarTitle:'侧边栏奖励',sidebarReward:(amount:number)=>'体力 +'+amount,
    sidebarStep:'打开首页侧边栏',sidebarReturn:'点游戏图标回来领取',sidebarGo:'去侧边栏',
    sidebarReset:(hour:number)=>'每天早上 '+hour+' 点刷新',sidebarTake:(amount:number)=>'领取 '+amount+' 体力',
    sidebarOpening:'正在打开侧边栏…',sidebarFailed:'打开失败，请重试',sidebarReady:'已从侧边栏进入',
    sidebarFull:'先消耗体力，再回来领',sidebarClaimed:'今日已领取',sidebarBlocked:'存档异常，暂不能领取',
    preparing:'正在准备战场…',retryArena:'战场加载失败，未扣体力。点上方按钮重试',
    claimToTrain:'回战斗页，点关号领首通宝箱',earnToTrain:'挑战关卡赚取培养资源',
    stage:(n:number)=>'第 '+n+' 关',fight:'开 战',replay:'重 打',tab:'战斗',growth:'五神培养',records:'通关记录',
    prev:'‹',nextStage:'›',prevPage:'上一页',nextPage:'下一页',page:(n:number,total:number)=>n+' / '+total,
    unopened:(n:number)=>'有 '+n+' 个首通宝箱待领 · 点击关号旁的记录',
    noRecords:'暂无通关记录',allClaimed:'宝箱已全部领取',take:'领取',pending:'正在核验…',unavailable:'暂时无法操作，请稍后再试',
    handover:'新赛季维护中',opens:(hour:number)=>'预计北京时间 '+String(hour).padStart(2,'0')+':00 开放',
    carried:(n:number)=>'继承至第 '+n+' 关 · 开放后可领取宝箱',reset:'新赛季从第 1 关开始',
    recovery:'维护期间体力照常恢复',online:'账号存档',offline:'本机存档',
    ready:'首通宝箱',claim:'领取宝箱',claimed:'已领取',later:'继续上次商店',first:'首通后可领',empty:'尚未通关',
    energy:'补充体力',energyFull:'体力空间不足',cancel:'取消',back:'返回',close:'关闭',claimAll:'全部领取',
    energyAd:(n:number)=>'看视频广告 · 体力 +'+n, energyHint:(minutes:number,limit:number)=>'每 '+minutes+' 分钟恢复 1 点，自然恢复至 '+limit+' 点',
    energyInfo:'体力恢复',energyReady:'已达到自然恢复上限',entryCost:(n:number)=>'每次开战消耗 '+n+' 点体力',
    energyTest:(n:number)=>'模拟广告 · 体力 +'+n,done:'模拟看完',fail:'模拟播放失败',
    videoLoading:'正在准备广告',videoWait:'等待广告结果，可先返回',
    videoFailed:'广告暂时不可用，体力未增加',videoCancel:'未完整观看，体力未增加',
    energyAdded:(n:number)=>'已补充 '+n+' 点体力',
    today:'今日道具',none:'战斗结算后可在每日商店领取',
    before:'首通奖励待领',recordHint:'首次通关后可领一次',after:'已领取首通奖励',training:'培养',trained:'培养成功',
    preferred:'已偏好',favor:'设偏好',resources:'培养资源',cost:(n:number)=>'培养一次消耗 '+n,
    deityTitle:'神灵详情',attack:'攻击力',critical:'暴击率',unknown:'—',
    inspectHint:(hint:string)=>'点头像看技能 · '+hint,
    skillTypes:['普攻','小技','核心技能'],skillHint:'普攻和小技自动释放，核心技能翻牌解锁',
    interval:(n:string)=>'间隔 '+n+' 秒',cooldown:(n:string)=>'冷却 '+n+' 秒',
    strength:(n:number,next:number)=>'攻击  '+n+' → '+next,full:'暴击已满，攻击可升',crit:(a:string,b:string)=>'暴击 '+a+'→'+b,
    rules:'最高攻击不能超过最低的 4/3',next:'偏好与培养在下一局生效',wait:'待恢复',details:'培养说明',
    gained:'已领取',book:(n:number)=>'培养资源 +'+n, missing:'体力不足',ad:'本地模拟广告',trainHelp:'攻击与暴击按开战时的数值计算',
    shopCount:(n:number)=>' · '+n, nextPoint:(time:string)=>'下一点体力  '+time,valid:'每日 06:00 刷新',
    bonus:'首通奖励请在通关记录中领取',prefNext:(god:string)=>'下一局偏好 · '+god,
    invalid:'原存档无法读取，当前仅临时试玩', storage:'本机保存失败，请勿关闭页面'
};

type Skill={name:string;timing:string;lines:[string,string]};
type Details={role:string;skills:Skill[]};

/** Base profiles in the training lobby, before daily items and battle upgrades.
 * Example: deityDetails('ice',engine.data.playerConfig). */
export function deityDetails(god:string,player:any):Details{
    const {body:b,innate:s,core:c}=player.gods[god],first=c.levels[0];
    const pct=(n:number)=>Math.round(100*n)+'%';
    const skill=(name:string,seconds:number,line1:string,line2:string,basic=false):Skill=>{
        const time=Number.isFinite(seconds)?String(seconds):homeWords.unknown;
        const timing=basic?homeWords.interval(time):homeWords.cooldown(time);
        return {name,timing,lines:[line1,line2]};
    };
    switch(god){
        case 'wind':return {role:'击退 · 聚怪',skills:[
            skill('风刃',b.interval_s,'风刃击中带有元素的敌人时，',
                `可将元素扩散给附近 ${b.spread_targets} 名敌人。`,true),
            skill('疾风横扫',s.cooldown_s,'扇出疾风，将目标推离城墙。',
                '受到元素扩散的敌人也会被推开。'),
            skill('持续龙卷',c.cooldown_s,`缓慢吸引最多 ${c.target_limit} 名敌人靠近风眼，`,
                `每 ${c.tick_interval_s} 秒对内圈敌人造成伤害。`)
        ]};
        case 'thunder':return {role:'连锁 · 爆发',skills:[
            skill('连锁闪电',b.interval_s,'闪电击中目标后跳向附近敌人，',
                `最多命中 ${b.chain_targets} 名不同的敌人。`,true),
            skill('集中雷击',s.cooldown_s,`锁定单个敌人，${s.warning_s} 秒后落雷，`,
                `造成攻击力 ${pct(s.coefficient)} 的伤害。`),
            skill('天雷三击',c.cooldown_s,`对同一区域连续落雷 ${c.tick_times_s.length} 次，`,
                `每击造成攻击力 ${pct(first.coefficient)} 的伤害。`)
        ]};
        case 'water':return {role:'增益 · 召唤',skills:[
            skill('水弹',b.interval_s,`命中目标后，溅射附近最多 ${b.splash_targets} 名`,
                `敌人，各受攻击力 ${pct(b.splash_coefficient)} 的伤害。`,true),
            skill('水之祝福',s.cooldown_s,`最多 ${s.targets} 名队友攻击提高 ${pct(s.attack_multiplier-1)}，`,
                `攻速提高 ${pct(s.frequency_multiplier-1)}，技能冷却缩短。`),
            skill('潮汐灵宠',c.cooldown_s,'召唤灵宠迎敌。首次命中时释放',
                '一圈潮汐，给周围敌人附加水元素。')
        ]};
        case 'fire':return {role:'爆炸 · 贯穿',skills:[
            skill('火种',b.interval_s,'火种在命中处爆炸，对范围内敌人',
                `造成攻击力 ${pct(b.coefficient)} 的伤害。`,true),
            skill('穿透火束',s.cooldown_s,`朝目标射出火束，连续攻击 ${s.tick_times_s.length} 次，`,
                '命中直线上的所有敌人。'),
            skill('火龙穿行',c.cooldown_s,'召唤火龙沿直线穿过敌群，',
                `对沿途敌人造成攻击力 ${pct(first.coefficient)} 的伤害。`)
        ]};
        default:{
            const card=player.normal_cards.ice_pierce;
            return {role:'穿透 · 减速',skills:[
                skill('冰锥',b.interval_s,`直线穿透后方 ${b.base_pierce_targets} 人，穿透牌再加 ${card.additional_targets} 人。`,
                    `每次穿透造成首击 ${pct(card.damage_multiplier)} 的伤害。`,true),
                skill('霜环冰爆',s.cooldown_s,'在随机敌人脚下引爆霜环，',
                    `范围内敌人减速 ${pct(s.slow_strength)}，持续 ${s.slow_duration_s} 秒。`),
                skill('冰球与凤凰',c.cooldown_s,'最高星的一位冰神放出冰凤凰，',
                    '其余冰神射出冰球，均可贯穿敌群。')
            ]};
        }
    }
}
