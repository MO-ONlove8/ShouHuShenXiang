// PROTOTYPE - NOT FOR PRODUCTION
// D342. This module keeps only the temporary selection and focus target. The
// worker owns the counter, inventory, ad state and atomic replacement.
import {merchantArt} from './merchant.mjs';
import {itemIcon} from './item-icons.mjs';

// Localized shop strings alongside the H3 strings, keyed independently so the
// shop can be rendered in its own review fixture. Item text comes from data.
const messages = {
  title:'每日商店', limit:'本次限领 1 件', owned:'已持有', pending:'待接入',
  active:'主动', passive:'被动', counter:'柜台', free:'免费三选一', shelf:'全部货架',
  locked:'仅查看', unlocked:'已解锁自选', ad:'看广告 · 货架自选 1 件',
  older:'当前为较早一局的商店。', more:'还有 {n} 份待处理，可从首页继续。',
  carry:'昨日广告已跨日，本份只保留货架自选。', checking:'正在核验，暂不可领取。可滑到底部返回首页，保留本份。',
  collection:'这三件暂时只能收藏。想试战斗效果，可从货架自选未标「待接入」的道具。',
  playing:'广告处理中，请稍候。', cooldown:'冷却 {n} 秒',
  preview:'预览', viewOnly:'货架仅供查看，可先选柜台商品，或解锁货架自选。',
  already:'今日已持有，同名道具不能重复领取。', next:'下局生效，北京时间 06:00 清空。',
  inactive:'本版仅可收藏，战斗效果待接入。', claim:'确认领取', close:'收起', cancel:'取消',
  replace:'确认替换', full:'{kind}已满，请选择要换下的道具', old:'换下 {item}', choose:'选择旧件',
  skip:'放弃本次领取', skipTitle:'确定放弃这份奖励？', skipNote:'放弃后将无法再次领取。返回首页可保留机会至今日商店更新。',
  skipYes:'确认放弃', skipped:'本份奖励已放弃', expired:'每日商店已更新', expiredNote:'新的一天已开始，完成下一局后再来。',
  received:'已领取 · {item}', done:'本份已结束'
};
const tr=(key,values={})=>messages[key].replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rowFor=(shop,id)=>shop.items.find(row=>row.id===id);
const owns=(shop,row)=>shop.inventory[row.kind].includes(row.id);
const full=(shop,row)=>shop.inventory[row.kind].length>=shop.limits[row.kind];
const count=(shop,kind)=>tr(kind)+' '+shop.inventory[kind].length+'/'+shop.limits[kind];
const current=state=>state.frame?.shop?.offer?.id===state.market?.offerId?state.market:null;

export function shopKey(state) {
  const s=state.frame?.shop;
  if(!s)return '';
  return JSON.stringify([s.day,s.closed,s.received,s.offer,s.inventory,s.pending,s.older,current(state)]);
}

function button(action,label,tone='plain',extra=''){
  return `<button type="button" class="market-button market-${tone}" data-key="shop-${action}" data-action="shop-${action}" ${extra}>${esc(label)}</button>`;
}
function badge(shop,row){
  return [owns(shop,row)?tr('owned'):'', !row.implemented?tr('pending'):''].filter(Boolean).map(label=>`<span class="item-badge">${esc(label)}</span>`).join('');
}
function product(shop,row,source,pick){
  const chosen=pick?.source===source && pick.itemId===row.id;
  const key='shop-'+source+'-'+row.id;
  return `<button type="button" class="shop-product" data-action="shop-item" data-source="${source}"
    data-item-id="${esc(row.id)}" data-key="${esc(key)}" aria-pressed="${chosen}" aria-expanded="${chosen}">
    ${itemIcon(row.id)}
    <strong>${esc(row.name)}</strong>${source==='counter'?`<span>${tr(row.kind)}</span>`:''}
    ${badge(shop,row)}
    ${chosen&&!owns(shop,row)&&!shop.offer.attempt&&(source==='counter'||shop.offer.unlocked)?'<span class="item-check" aria-hidden="true">✓</span>':''}
  </button>`;
}

function replacement(shop,row,pick){
  const buttons=shop.inventory[row.kind].map(id=>{
    const old=rowFor(shop,id);
    return `<button type="button" data-action="shop-replace" data-key="shop-replace-${esc(id)}"
      data-item-id="${esc(id)}" aria-label="${esc(tr('old',{item:old.name}))}" aria-pressed="${pick.replaceId===id}">
      ${itemIcon(id)}<span>${esc(old.name)}</span>${pick.replaceId===id?' ✓':''}</button>`;
  }).join('');
  return `<p class="replace-label">${esc(tr('full',{kind:tr(row.kind)}))}</p>
    <div class="replace-grid">${buttons}</div>
    <p class="replace-pair" aria-live="polite">${esc(rowFor(shop,pick.replaceId)?.name??tr('choose'))} <b>→</b> ${esc(row.name)}</p>`;
}

function details(shop,row,pick){
  const {offer}=shop;
  const available=!owns(shop,row) && !offer.attempt && (pick.source==='counter'||offer.unlocked);
  const replacing=available && full(shop,row);
  const note=owns(shop,row)?'already':offer.attempt?(offer.attempt.status==='unknown'?'checking':'playing'):!available?'viewOnly':row.implemented?'next':'inactive';
  return `<section class="shop-detail" aria-label="${tr('preview')}" data-shop-detail>
    <h4>${itemIcon(row.id)} ${esc(row.name)} <small>${tr(row.kind)}${row.cooldown_s?' · '+esc(tr('cooldown',{n:row.cooldown_s})):''}</small></h4>
    <p>${esc(row.description)}</p>
    <p class="shop-note">${tr(note)}</p>
    ${replacing?replacement(shop,row,pick):''}
    <div class="detail-buttons">${button('cancel',tr(available?'cancel':'close'))}
    ${available?button('claim',tr(replacing?'replace':'claim'),'primary',replacing&&!pick.replaceId?'disabled':''):''}
    </div>
  </section>`;
}

function finished(shop){
  const row=rowFor(shop,shop.received);
  const title=shop.closed==='expired'?tr('expired'):shop.closed==='skipped'?tr('skipped'):row?tr('received',{item:row.name}):tr('done');
  const note=shop.closed==='expired'?tr('expiredNote'):row?tr(row.implemented?'next':'inactive'):'';
  return `<section class="market market-done" role="status">${row?itemIcon(row.id):''}<h2>${esc(title)}</h2>
    ${note?`<p>${note}</p>`:''}
    ${shop.pending?`<p>${esc(tr('more',{n:shop.pending}))}</p>`:''}</section>`;
}

export function shopMarkup(state){
  const shop=state.frame?.shop;
  if(!shop)return '';
  const {offer,items}=shop;
  if(shop.closed || !offer)return finished(shop);
  const pick=current(state);
  const item=rowFor(shop,pick?.itemId);
  const locked=!offer.unlocked;
  const checking=offer.attempt?.status==='unknown';
  const ad=offer.attempt?`<p role="status" class="market-checking">${tr(checking?'checking':'playing')}</p>`
    :locked?button('ad',tr('ad'),'ad'):'';
  const shelves=['active','passive'].map(kind=>{
    const rows=items.filter(row=>row.kind===kind);
    return `<section class="shop-shelf" data-kind="${kind}">
      <h4>${tr(kind)} <span>${rows.length}</span></h4>
      <div class="shelf-grid">${rows.map(row=>product(shop,row,'shelf',pick)).join('')}</div>
      ${pick?.source==='shelf'&&item?.kind===kind?details(shop,item,pick):''}
    </section>`;
  }).join('');
  const counter=offer.counter.length?`<section class="shop-counter">
    <h3>${tr('counter')} <span>${tr('free')}</span></h3>
    <div class="counter-grid">${offer.counter.map(id=>product(shop,rowFor(shop,id),'counter',pick)).join('')}</div>
    ${offer.counter.every(id=>!rowFor(shop,id).implemented)&&items.some(i=>i.implemented&&!owns(shop,i))?`<p class="shop-note">${tr('collection')}</p>`:''}
    ${pick?.source==='counter'&&item?details(shop,item,pick):''}
  </section>`:'';
  const skip=offer.attempt?'':pick?.skip?
    `<section class="shop-detail" data-shop-detail>
      <h4>${tr('skipTitle')}</h4><p>${tr('skipNote')}</p>
      <div class="detail-buttons">${button('cancel',tr('cancel'))}${button('confirm-skip',tr('skipYes'),'danger')}</div>
    </section>`:button('skip',tr('skip'),'skip');
  return `<section class="market" aria-label="${tr('title')}">
    <header class="shop-merchant"><div aria-hidden="true">${merchantArt()}</div>
      <h2>${tr('title')}</h2></header>
    <div class="market-status"><strong>${tr('limit')}</strong><span>${count(shop,'active')} · ${count(shop,'passive')}</span></div>
    ${shop.older?`<p class="shop-note">${tr('older')}</p>`:''}
    ${offer.carried?`<p class="shop-note">${tr('carry')}</p>`:''}
    ${counter}
    <div class="market-shelves"><h3>${tr('shelf')} <span>${tr(locked?'locked':'unlocked')}</span></h3>
      ${ad}${shelves}</div>
    ${skip}
  </section>`;
}

// H3 replaces the whole result subtree synchronously. Queue focus after its
// own restoration pass. On a tall shelf, bring the selected detail into view.
function reveal(key,detail=false){
  if(typeof requestAnimationFrame!=='function')return;
  requestAnimationFrame(()=>{
    const area=document.querySelector('.market');
    const target=[...(area?.querySelectorAll('[data-key]')??[])].find(b=>b.dataset.key===key);
    if(!target)return;
    target.focus({preventScroll:true});
    const section=detail?area.querySelector('[data-shop-detail]'):null;
    (section??target).scrollIntoView({block:'nearest',inline:'nearest'});
  });
}

export function shopBack(state){
  const pick=current(state);
  if(!pick)return false;
  state.market=null;
  queueMicrotask(()=>reveal(pick.trigger));
  return true;
}

export async function shopAction(name,node,{state,update,perform,client}){
  if(!name.startsWith('shop-'))return false;
  const shop=state.frame?.shop,offer=shop?.offer;
  if(state.busy||!offer||shop.closed)return true;
  const pick=current(state);
  const send=async (op,fields={})=>{
    const result=await perform(()=>client.request('shop',{op,offerId:offer.id,...fields}));
    if(result?.accepted && op!=='beginAd'){
      state.market=null;
      update();
      if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>document.querySelector('.market-done')?.scrollIntoView({block:'nearest'}));
    }
  };
  if(name==='shop-cancel'){
    if(shopBack(state))update();
  }else if(name==='shop-item'||name==='shop-skip'){
    if(name==='shop-skip'&&offer.attempt)return true;
    const {itemId,source,key}=node.dataset;
    state.market={offerId:offer.id,itemId,source,trigger:key,skip:name==='shop-skip'};
    update();
    reveal('shop-cancel',true);
  }else if(!offer.attempt){
    if(name==='shop-replace'&&pick){
      state.market={...pick,replaceId:node.dataset.itemId};
      update();
      reveal(node.dataset.key,true);
    }else if(name==='shop-claim'&&pick?.itemId){
      const row=rowFor(shop,pick.itemId);
      if(row && (pick.source==='counter'||offer.unlocked) && (!full(shop,row)||pick.replaceId)){
        await send('claim',{itemId:row.id,replaceId:pick.replaceId});
      }
    }else if(name==='shop-confirm-skip'&&pick?.skip){
      await send('skip');
    }else if(name==='shop-ad'&&!offer.unlocked){
      await send('beginAd');
    }
  }
  return true;
}
