// zh-CN result screen strings. Item names and effects use daily_items.
export const shopWords={
    win:'守护成功',loss:'城墙失守',market:'每日商店',previous:'上局商店',
    stats:(time:string,wave:number,kills:number,summons:number)=>
        time+'   ·   第 '+wave+' 波   ·   击败 '+kills+'   ·   召唤 '+summons,
    stock:(a:number,am:number,p:number,pm:number)=>'主动 '+a+'/'+am+'    ·    被动 '+p+'/'+pm,
    free:'柜台免费三选一',limit:'本次限领 1 件',reset:'每日 06:00 重置',
    carried:'跨日自选，不补旧柜台',active:'主动',passive:'被动',shelf:'货架',
    locked:'仅查看',open:'可自选',owned:'已持有',picked:'✓',
    browse:'点柜台或货架查看效果',later:'返回首页',skip:'放弃本份',
    ad:'看广告 · 货架自选 1 件',unlocked:'已解锁货架自选',take:'确认收下',chooseCounter:'请从柜台选择',
    trial:'仅收藏',usable:'下局生效',cooldown:(n:number)=>'冷却 '+n+' 秒',
    wait:'核验中',waitHint:'正在核验，可先回首页，稍后继续。',
    loading:'正在准备广告',cancelled:'未完整观看，可免费领取或重试',
    skipTitle:'放弃这份奖励？',skipHint:'放弃后不能找回这份奖励。\n想留到稍后再选，请返回首页。',
    confirmSkip:'确认放弃',back:'再看看',cancel:'取消',
    replace:'选择替换',confirmReplace:'确认替换',chooseOld:'选一件同类旧道具替换',
    full:(name:string)=>name+'已满',to:(a:string,b:string)=>a+'  →  '+b,
    adTitle:'模拟广告',adHint:'看完后，可从全部未持有道具中自选。\n柜台与货架本次共可领取 1 件。',
    done:'模拟看完',fail:'模拟播放失败',unknown:'模拟延迟核验',
    failed:'播放失败，仍可免费领取或重试',expired:'本份商店已过期',
    skipped:'已放弃本份奖励',claimed:'已收下',pending:'回首页可继续下一份商店',
    retained:'每日道具将在北京时间 06:00 清空',error:'本次操作未完成，请重新选择',
    cleared:'每日道具已于北京时间 06:00 清空',maintenance:'维护至 06:00，届时道具清空',expires:'6点清空',
    collectHint:'此道具当前仅供收藏，暂无战斗效果。'
};
