// PROTOTYPE - NOT FOR PRODUCTION
import {shopAction,shopBack} from './shop-view.mjs';
import {BattleClient} from '../adapter/client.mjs';
import {BattleView} from './view.mjs';
import {BattleInput} from './input.mjs';
import {BattleRenderer} from './renderer.mjs';
import {t, godName, rejection} from './strings.mjs';

document.title=t('title');
const storageKey='five-gods-v2-ui-settings';
const defaults={largeText:false,reduceMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,alternatePalette:false};
let saved={};try{saved=JSON.parse(localStorage.getItem(storageKey)||'{}');}catch{}
const settings=Object.fromEntries(Object.keys(defaults).map(key=>[key,typeof saved?.[key]==='boolean'?saved[key]:defaults[key]]));
const state={frame:null,busy:false,ready:false,preference:null,trainingPreview:0,selectedSource:null,screen:null,settingsBack:null,settings,error:null};
const view=new BattleView(document.querySelector('#app'));
view.onDailyDrop=itemId=>{
  state.aim=itemId;
  if(itemId)action('daily-cast');else update();
};
const renderer=new BattleRenderer(view.canvas,()=>state);
let client=null,unsubscribe=null,noticeTimer=null;
const input=new BattleInput({root:view.root,view,getState:()=>state,action,merge,select,drag:(...args)=>view.drag(...args),back});

function update(){
  if(state.selectedSource!==null){const unit=state.frame?.roster?.units?.find(u=>u.slot===state.selectedSource);if(!unit||unit.id!==state.selectedUnitId){state.selectedSource=null;state.selectedUnitId=null;}}
  if(view.update(state))input.reset();
  renderer.invalidate();
}
function notice(message){clearTimeout(noticeTimer);view.toast(message);view.announce(message);noticeTimer=setTimeout(()=>view.toast(''),1800);}
function clearSource(){state.selectedSource=null;state.selectedUnitId=null;view.drag(null);}
async function perform(fn,{success=null,onSuccess=null}={}){
  if(state.busy || !state.ready)return {accepted:false,reason:'busy'};
  state.busy=true;update();
  try{
    const result=await fn();
    if(!result?.accepted){notice(rejection(result?.reason));return result;}
    if(onSuccess)onSuccess(result);
    if(success)view.announce(typeof success==='function'?success(result):success);
    return result;
  }catch(error){state.error=error?.message;state.screen=null;state.frame={...state.frame,phase:'error'};return{accepted:false};}
  finally{state.busy=false;update();}
}
function receive(frame){
  const old=state.frame;
  state.frame=frame;
  state.storageWarning=client?.storageWarning;
  if(frame.phase!=='battle')state.aim=null;
  if(old?.shop?.offer?.id!==frame.shop?.offer?.id)state.market=null;
  if(old && old.generation!==frame.generation){clearSource();input.reset();}
  if(frame.phase==='error'){state.screen=null;state.error=frame.error;}
  if(frame.phase==='result' && old?.phase!=='result'){state.screen=null;clearSource();view.announce(t(frame.result?.outcome==='victory'?'resultWin':'resultLoss'));}
  if(frame.pendingChoices>(old?.pendingChoices??0) && frame.phase==='battle')view.announce(t('pendingNotice'));
  update();
}
async function connect(){
  state.ready=false;state.error=null;state.screen=null;state.frame=null;update();
  try{
    unsubscribe?.();client?.dispose();
    client=new BattleClient();unsubscribe=client.subscribe(receive);
    await client.ready;state.ready=true;
    if(document.hidden)await client.setVisible(false);
  }catch(error){state.error=error?.message;state.frame={phase:'error'};}
  update();
}
function select(slot){
  if(state.busy||view.dialogType||state.frame?.phase!=='battle')return;
  const unit=state.frame.roster.units.find(u=>u.slot===slot);
  if(!unit){clearSource();update();return;}
  if(state.selectedSource===slot){clearSource();update();return;}
  if(state.selectedSource!==null){
    const source=state.frame.roster.units.find(u=>u.slot===state.selectedSource && u.id===state.selectedUnitId);
    if(source){merge(source,slot);return;}
  }
  if(unit.tier>=5){notice(t('maxTier'));return;}
  state.selectedSource=slot;state.selectedUnitId=unit.id;update();
}
async function merge(source,targetSlot){
  if(state.busy||view.dialogType||state.frame?.phase!=='battle')return;
  const target=state.frame.roster.units.find(u=>u.slot===targetSlot),current=state.frame.roster.units.find(u=>u.id===source.id&&u.slot===source.slot);
  if(!current||!target||target.id===source.id||source.god!==target.god||source.tier!==target.tier||source.tier>=5){clearSource();notice(t('mergeInvalid'));update();return;}
  clearSource();
  await perform(()=>client.merge({sourceSlot:source.slot,targetSlot,sourceId:source.id,targetId:target.id}),{success:t('mergedNotice',{god:godName(source.god),tier:source.tier+1})});
}
function saveSettings(){try{localStorage.setItem(storageKey,JSON.stringify(state.settings));}catch{}update();}
async function action(name,node){
  if(state.busy)return;
  if(name.startsWith('shop-'))return shopAction(name,node,{state,update,perform,client,notice});
  if(name==='continue-shop'){
    state.screen=null;state.market=null;
    return perform(()=>client.request('openShop'));
  }
  if(name==='leave'){state.screen='leave';update();return}
  if(name==='leave-back'||name==='single-back'){state.screen=null;update();return}
  if(name==='again'||name==='leave-confirm'){
    state.preference=null;state.market=null;state.screen=null;clearSource();
    return perform(()=>client.request(name==='again'?'home':'abandon'));
  }
  if(name.startsWith('ad-')){
    const outcome=name.slice(3);
    const r=await perform(()=>client.finishAd(outcome));
    if(r?.accepted && ['failed','cancel'].includes(outcome))notice(t('adRetry'));
    return;
  }
  if(name==='daily'){
    if(state.frame?.phase!=='battle')return;
    clearSource();
    state.aim=state.aim===node.dataset.itemId?null:node.dataset.itemId;
    update();if(state.aim)view.dailyHud.drop.focus({preventScroll:true});
    return;
  }
  if(name==='daily-cast'){
    const itemId=state.aim;state.aim=null;
    const item=state.frame?.daily?.active.find(i=>i.id===itemId);
    if(!item || state.frame.phase!=='battle')return;
    const r=await perform(()=>client.request('useDaily',{itemId}));
    if(r?.accepted)notice(t('castDone',{name:item.name}));
    return;
  }
  state.aim=null;
  if(name==='preference'){if(state.busy)return;state.preference=node.dataset.god;update();return;}
  if(name==='start'){
    if(!state.preference||state.busy)return;
    const restart=state.frame?.phase==='result';state.screen=null;clearSource();
    const options={preference:state.preference,trainingPreview:state.trainingPreview};
    await perform(()=>restart?client.restart(options):client.start(options),{onSuccess:()=>{state.trainingPreview=0;}});return;
  }
  if(name==='retry'){await connect();return;}
  if(name==='settings'){state.settingsBack=state.screen??view.dialogType;state.screen='settings';update();return;}
  if(name==='settings-back'){state.screen=state.settingsBack==='lobby'?'lobby':null;state.settingsBack=null;update();return;}
  if(name==='training-preview'){
    const count=Number(node.dataset.count);
    if(state.settingsBack!=='lobby'||state.screen!=='settings'||!state.frame?.trainingPreviews?.includes(count))return;
    state.trainingPreview=count;update();return;
  }
  if(name==='help'){state.screen='help';update();return;}
  if(name==='help-back'){state.screen=null;update();return;}
  if(name==='text-normal'){state.settings.largeText=false;saveSettings();return;}
  if(name==='text-large'){state.settings.largeText=true;saveSettings();return;}
  if(name==='motion-toggle'){state.settings.reduceMotion=!state.settings.reduceMotion;saveSettings();return;}
  if(name==='palette-toggle'){state.settings.alternatePalette=!state.settings.alternatePalette;saveSettings();return;}
  if(state.busy || !state.ready)return;
  if(name==='summon'){
    if(state.frame?.phase!=='battle'||view.dialogType||view.summon.disabled)return;
    await perform(()=>client.summon(),{onSuccess:result=>{
      const unit=result.unit??state.frame?.roster?.units?.find(u=>u.id===result.unitId);
      const message=unit?t('summonedNotice',{god:godName(unit.god),tier:unit.tier}):t('activeGodCount',{count:state.frame?.roster?.units?.length??0});
      if(result.autoOpened===true)notice(t('autoOpenedNotice',{message}));
      else view.announce(message);
    }});return;
  }
  if(name==='statue'){
    if(state.frame?.phase!=='battle'||view.dialogType||view.statue.disabled)return;
    clearSource();await perform(()=>client.openChoices());return;
  }
  if(name==='pause'){
    if(state.frame?.phase!=='battle'||view.dialogType)return;
    clearSource();await perform(()=>client.pause());return;
  }
  if(name==='expansion'){
    if(state.frame?.phase!=='battle'||view.dialogType||view.expandButton.hidden||view.expandButton.disabled)return;
    clearSource();await perform(()=>client.openExpansion());return;
  }
  if(['expansion-ad','expansion-failed','expansion-cancel'].includes(name)){
    if(state.frame?.phase!=='expansion'||view.dialogType!=='expansion')return;
    const kind='ad';
    const outcome=name==='expansion-cancel'?'cancel':name==='expansion-failed'?'failed':'success';
    const result=await perform(()=>client.finishExpansion({kind,outcome}),{success:outcome==='failed'?null:result=>outcome==='success'?t('expansionApplied',{gain:result.gain}):t('expansionCanceled')});
    if(result?.accepted&&outcome==='failed')notice(t('expansionFailure'));return;
  }
  if(name==='resume'){
    if(state.frame?.phase!=='paused'||view.dialogType!=='paused')return;
    state.screen=null;await perform(()=>client.resume());return;
  }
  if(state.frame?.phase!=='choices'||view.dialogType!==(name==='single-confirm'?'single':'choices'))return;
  if(name==='card')await perform(()=>client.choice({op:'select',cardId:node.dataset.cardId}));
  else if(name==='lock')await perform(()=>client.choice({op:'lock',cardId:node.dataset.cardId}));
  else if(name==='defer')await perform(()=>client.choice({op:'defer'}),{success:t('choiceDeferred')});
  else if(name==='confirm'||name==='single-confirm'){
    const c=state.frame.choice;
    if(name==='confirm' && c.doubleEntitled && c.selected.length===1){state.screen='single';update();return;}
    state.screen=null;
    await perform(()=>client.choice({op:'confirm'}),{success:t('choiceApplied')});
  }else if(name==='choice-upgrade'){
    await perform(()=>state.frame.choice.doubleEntitled?client.choice({op:'refresh'}):client.beginChoiceAd());
  }
}
function back(){
  if(state.busy)return;
  if(state.aim){state.aim=null;update();return}
  if(view.dialogType==='ad'){action('ad-cancel');return}
  if(view.dialogType==='single'){action('single-back');return}
  if(view.dialogType==='leave'){action('leave-back');return}
  if(view.dialogType==='result'){if(shopBack(state))update();else action('again');return}
  if(view.dialogType==='choices'){action('defer');return;}
  if(view.dialogType==='expansion'){action('expansion-cancel');return;}
  if(view.dialogType==='settings'){action('settings-back');return;}
  if(view.dialogType==='help'){action('help-back');return;}
  if(view.dialogType==='paused'){action('resume');return;}
  if(view.dialogType)return;
  if(state.selectedSource!==null){clearSource();update();return;}
  if(state.frame?.phase==='battle')action('pause');
}
document.addEventListener('visibilitychange',()=>{
  state.aim=null;clearSource();input.reset();
  if(client && state.ready)client.setVisible(!document.hidden).catch(error=>{state.error=error.message;state.frame={...state.frame,phase:'error'};update();});
  update();
});
window.addEventListener('pagehide',()=>{clearSource();input.reset();if(client&&state.ready)client.setVisible(false).catch(()=>{});});
update();connect();
