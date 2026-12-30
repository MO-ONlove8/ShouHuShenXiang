// Keep earlier evidence reproducible with M2_DELIVERY=m26 or m27.
const version=process.env.M2_DELIVERY||'m502';
const wechatOnly=['m504wx','m506wx'].includes(version);
const date={m5ice:'2026-12-30',m5arc:'2026-12-30',m5mist:'2026-12-30',m5crest:'2026-12-30',m5frost:'2026-12-30',m5tide:'2026-12-30',m5trio:'2026-12-30',m5reel:'2026-12-30',m5pocket:'2026-12-30',m506wx:'2026-12-20',m504wx:'2026-12-20',m502:'2026-12-20',m414:'2026-12-19',m412:'2026-12-19',m411:'2026-12-19',m410:'2026-12-19',m409:'2026-12-19',m408:'2026-12-19',m406:'2026-12-19',m404:'2026-12-19',m402:'2026-12-19','m4-home-boss':'2026-12-19',m401:'2026-12-19',m35:'2026-12-18',m34:'2026-12-16',m33:'2026-12-16',m32:'2026-12-16',m31:'2026-12-16',m3:'2026-12-16',m26:'2026-12-15',m27:'2026-12-16',m28:'2026-12-16',m29:'2026-12-16',m210:'2026-12-16'}[version];
if(!date)throw Error('Unknown M2 delivery');
const folder=version+'-'+date;
const directory=require('node:path').resolve(__dirname,'../../production/technical',folder);
const demo='守护神像-'+version.toUpperCase()+'首关试玩.html';
const campaign=/^m[345]/.test(version);
const titles={
 m5ice:'冰锥穿透试玩版',
 m5arc:'紫雷连锁试玩版',
 m5mist:'紫电冰凰试玩版',
 m5crest:'风刃潮汐试玩版',
 m5frost:'五神图鉴试玩版',
 m5tide:'潮汐聚风试玩版',
 m5trio:'五神赐福试玩版',
 m5reel:'五神战技试玩版',
 m5pocket:'暮色石庭试玩版',
 m506wx:'微信候选本地体验',
 m504wx:'微信启动页试玩',
 m502:'M5复访测试版',
 m414:'M4辅助功能版',m412:'M4换季修正版',m411:'M4密集战斗版',m410:'M4流畅战斗版',m409:'M4战斗优化版',m408:'M4性能优化版',m406:'M4加载重试版',m404:'M4纯本地版',m402:'M4本机试玩',
 'm4-home-boss':'M4首页首领',m401:'M4存档恢复',m35:'M3游移者侧身跳',m34:'M3游移者横跳',
 m33:'M3步态与跳跃',m32:'M3正面行军',m31:'M3怪物与首遇教学',m3:'M3五境试玩'
};
const compact=wechatOnly||['m502','m408','m409','m410','m411','m412','m414'].includes(version);
const mobile=require('node:path').resolve(__dirname,'../../production/technical/m408-2026-12-19/mobile');
module.exports={wechatOnly,compact,mobile,folder,directory,campaign,localOnly:version==='m5ice'||version==='m5arc'||version==='m5mist'||version==='m5crest'||version==='m5frost'||version==='m5tide'||version==='m5trio'||version==='m5reel'||version==='m5pocket'||version==='m404'||version==='m406'||compact,demo:campaign?'守护神像-'+titles[version]+'.html':demo,version,split:campaign||Number(version.slice(2))>=8};
