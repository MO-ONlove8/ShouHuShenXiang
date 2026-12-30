// zh-CN copy for the battle panels. Card names come from the localized catalogue.
export const panelText = {
    summonHint:'点右侧按钮召唤神灵',targetHint:'选择同神同阶的目标',
    mergeHint:'依次点同神同阶可合成',choiceHint:'点底部神像选强化',
    shelfTitle:(name:string)=>name+'词条',team:'全队',shelfHelp:'点头像切换  ·  点其他位置关闭',
    title:'神像赐福', choose:'点卡选择，再点取消', lockHint:'刷新保留锁定卡',
    deity:{wind:'风神',thunder:'雷神',water:'水神',fire:'火神',ice:'冰神',team:'全队'} as Record<string,string>,
    technique:'绝技', chosen:'已选',
    enhanced:'强化',deferOffer:'暂缓选择',
    short:'可用强化不足三张', expired:'已失效的卡片已移除', unavailable:'暂无可选强化',
    selected:(n:number,limit:number)=>`已选 ${n} / ${limit}`,
    locked:(n:number)=>`已锁 ${n} / 2`,
    lock:'锁定',unlock:'解锁',full:'已满',defer:'暂缓',confirm:'确认选择',
    upgrade:'看一次广告 · 本次双选＋无限刷新',refresh:'刷新未锁定卡片',
    unlockFirst:'请先解锁一张卡',noOther:'暂时没有其他可换的卡',
    pickOne:'选择 1 张强化，点已选卡可取消',videoLoading:'正在准备广告',checking:'等待广告结果',
    checkHint:'暂未收到完整观看结果。\n可暂缓并继续战斗，稍后再打开本次翻卡。',
    videoFailed:'广告暂时不可用，可免费选 1 张',videoCancelled:'未完整观看，可免费选 1 张',
    simulation:'模拟广告',done:'模拟看完',fail:'模拟播放失败',cancel:'取消',
    adBody:'本次翻卡最多选两张，可无限刷新。\n锁定的卡片会在刷新时保留。',
    expand:'扩充阵位',capacity:(n:number,gain:number)=>`模拟看完广告，阵位 ${n} → ${n+gain}\n每局可通过广告扩充一次`,
    fullRoster:'已满',expandShort:'扩位',watch:'看广告扩位',
    expandHint:(n:number,gain:number)=>`看完视频广告，阵位 ${n} → ${n+gain}\n每局可通过广告扩充一次`,
    expandWait:'还没收到完整观看结果。\n返回战斗将放弃这次扩位。',
    expandBlocked:'暂时无法扩位，请返回战斗。',
    single:'只选这一张？',singleHint:'本次还可以再选一张。\n确认后将结束本次翻卡。',one:'只选一张',more:'再看看',
    pause:'战斗暂停',audio:'游戏声音',quiet:'减弱动效',large:'放大文字',contrast:'辅助配色',
    bag:'本局道具',bagHint:'按开战时的持有清单生效',collection:'仅收藏',active:'主动',passive:'被动',
    viewBag:(count:number)=>'查看本局道具 · '+count,
    gods:['风','雷','水','火','冰'],critical:(times:number)=>`暴击率    ·    暴击伤害 ×${times}`,
    on:'开',off:'关',restart:'重新开始',again:'再来一局',resume:'继续战斗',leave:'退出本局',home:'返回准备',
    warn:'退出不退体力，不结算本局奖励。',restartWarn:'将沿用当前偏好，本局进度将丢失。',
    quitTitle:'要退出本局吗？',restartTitle:'要重新开始吗？',stay:'返回暂停',
    victory:'守护成功',defeat:'城墙失守',wave:(n:number,total:number)=>`第 ${n} / ${total} 波`,
    kills:'消灭怪物',summons:'召唤次数',wall:'剩余城防',time:'坚守时长',
};
export interface Offer {
    id:string; name:string; kind:string; unit_type:string; level:number;
    stats:Record<string,number>|null;
}

const fmt=(value:number)=>String(Number(value.toFixed(2)));
const pct=(value:number)=>fmt(value*100)+'%';

/** Compact reel face plus the detailed line displayed after a tap. */
export function offerCopy(card:Offer):[string,string,string,string] {
    const s=card.stats;
    if(!s)return [card.name,'',benefit(card),''];
    const detail=benefit(card).replace(/\n/g,' · ');
    if(card.kind==='core'){
        const up=card.level===2, power=pct(s.coefficient);
        switch(card.unit_type){
            case 'wind':return ['持续龙卷',up?'范围扩大':'卷起群敌',`持续${s.duration}秒`,
                up?detail:`每 ${s.tick} 秒造成攻击力 ${power} 的伤害`];
            case 'thunder':return ['天雷三击',`连续${s.count}击`,`每击${power}`,detail];
            case 'water':return ['潮汐灵宠',up?'强化灵宠':'召唤灵宠',`生命${s.hp}`,
                up?`每击${power} · 归零最多再战${s.tail}秒，不超原寿命`:detail];
            case 'fire':case 'ice':return [card.unit_type==='fire'?'火龙穿行':'冰球与凤凰',
                up?'范围扩大':'沿途贯穿',`${power}伤害`,up?detail:`沿途每名敌人受到攻击力 ${power} 的伤害`];
        }
    }
    if(card.id.endsWith('_attack'))return [panelText.deity[card.unit_type]+'强化','攻击力','+'+pct(s.attackMultiplier-1),''];
    switch(card.id){
        case 'team_critical':return ['会心','全队暴击率',`+${fmt(s.criticalBonusBp/100)}个百分点`,''];
        case 'wind_enlarge':return ['风刃扩大','风刃大小','+'+pct(s.scale-1),detail];
        case 'thunder_5':case 'thunder_7':return ['雷增传导','雷链目标',`${s.oldTargets}→${s.targets}敌`,detail];
        case 'fire_speed':return ['火神加速','普攻频率','+'+pct(s.frequency-1),''];
        case 'ice_pierce':return ['冰锥穿透','解锁穿透',`后方 ${s.extra} 人`,detail];
        case 'wind_multi':case 'fire_dual':case 'ice_dual':case 'thunder_dual':{
            const loss=pct(1-(s.multiplier??s.primary/s.basePrimary));
            const unit=card.id==='thunder_dual'?'链':'发';
            return [card.name,'分攻不同敌人',`每${unit}−${loss}`,`多敌时分 ${s.count} ${unit}，各攻一敌 · 单敌保留原普攻`];
        }
        default:return [card.name,'',detail,''];
    }
}

/** Read-only three-column summary. Keep each line within six full-width glyphs. */
export function shelfCopy(card:Offer):[string,string] {
    const s=card.stats;
    const name=card.name;
    const title=card.id.endsWith('_attack')?name.replace('攻击力提升','强化'):
        name.length<=6?name:name.includes('／')?name.replace('／','\n／'):
        name.includes('·')?name.replace('·','\n·'):name.slice(0,4)+'\n'+name.slice(4);
    if(!s)return [title,benefit(card)];
    const up=card.level===2;
    let body:string;
    if(card.kind==='core'){
        const power=pct(s.coefficient);
        switch(card.unit_type){
            case 'wind':body=up?`持续时间\n${s.oldDuration} → ${s.duration} 秒\n范围扩大`:
                `每 ${s.tick} 秒\n造成攻击力\n${power} 的伤害\n持续 ${s.duration} 秒`;break;
            case 'thunder':body=up?`每击伤害\n${pct(s.oldCoefficient)}→${power}\n范围扩大`:
                `连续 ${s.count} 击\n每击造成\n${power} 攻击力\n的伤害`;break;
            case 'water':body=up?`生命 ${s.oldHp}→${s.hp}\n每击 ${power}\n归零最多再战\n${s.tail} 秒\n不超原寿命`:
                `灵宠生命 ${s.hp}\n每击为召唤时\n攻击力的\n${power}`;break;
            default:body=up?`沿途伤害\n${pct(s.oldCoefficient)}→${power}\n范围扩大`:
                `沿途每名敌人\n受到攻击力\n${power} 的伤害`;
        }
    }else if(card.id.endsWith('_attack'))body=`攻击力\n+${pct(s.attackMultiplier-1)}`;
    else switch(card.id){
        case 'team_critical':body=`全队暴击率\n+${fmt(s.criticalBonusBp/100)} 个百分点`;break;
        case 'wind_enlarge':body=`风刃大小\n+${pct(s.scale-1)}\n扩散范围扩大`;break;
        case 'thunder_5':case 'thunder_7':body=`雷链目标数\n${s.oldTargets} → ${s.targets}`;break;
        case 'thunder_dual':body=`${s.count} 链分攻\n不同敌人\n每链伤害\n-${pct(1-s.multiplier)}\n单敌不变`;break;
        case 'fire_speed':body=`普攻频率\n+${pct(s.frequency-1)}`;break;
        case 'ice_pierce':body=`解锁穿透\n再打后方 ${s.extra} 人\n首击伤害的 ${pct(s.multiplier)}`;break;
        default:body=`${s.count} 发分攻\n不同敌人\n单发伤害\n-${pct(1-s.primary/s.basePrimary)}\n单敌不变`;
    }
    return [title,body];
}

/** Values are projected by the battle adapter. Use short lines to fit large text. */
export function benefit(card:Offer):string {
    const s=card.stats, missing='数值暂未载入';
    if(!s)return missing;
    const up=card.level===2;
    if(card.kind==='core'){
        const power=pct(s.coefficient);
        switch(card.unit_type){
            case 'wind':return up
                ?`持续 ${s.oldDuration} → ${s.duration} 秒\n范围扩大`
                :`每 ${s.tick} 秒造成 ${power}\n攻击力伤害，持续 ${s.duration} 秒`;
            case 'thunder':return up
                ?`每击 ${pct(s.oldCoefficient)} → ${power}\n范围扩大`
                :`连续 ${s.count} 击\n每击 ${power} 攻击力`;
            case 'water':return up
                ?`生命${s.oldHp}→${s.hp}，每击${power}\n归零后最多再战${s.tail}秒\n不超过原寿命`
                :`灵宠生命 ${s.hp}\n每击 ${power} 召唤时攻击力`;
            case 'ice':case 'fire':return up
                ?`沿途 ${pct(s.oldCoefficient)} → ${power}\n范围扩大`
                :`沿途每名敌人受到\n${power} 攻击力伤害`;
            default:return missing;
        }
    }
    if(card.id.endsWith('_attack'))return `攻击力 +${pct(s.attackMultiplier-1)}`;
    switch(card.id){
        case 'team_critical':return `全队暴击率\n+${fmt(s.criticalBonusBp/100)} 个百分点`;
        case 'wind_enlarge':return `风刃大小 +${pct(s.scale-1)}\n扩散范围扩大`;
        case 'thunder_5':case 'thunder_7':return `雷链目标 +${s.targets-s.oldTargets}`;
        case 'thunder_dual':return `${s.count} 链各攻一敌\n每链伤害 -${pct(1-s.multiplier)}\n单敌不变`;
        case 'fire_speed':return `普攻频率 +${pct(s.frequency-1)}`;
        case 'ice_pierce':return `冰锥再打直线后方 ${s.extra} 人\n伤害为首击的 ${pct(s.multiplier)}`;
        case 'wind_multi':case 'fire_dual':case 'ice_dual':
            return `${s.count} 发各攻一敌\n单发伤害 -${pct(1-s.primary/s.basePrimary)}\n单敌不变`;
        default:return missing;
    }
}
