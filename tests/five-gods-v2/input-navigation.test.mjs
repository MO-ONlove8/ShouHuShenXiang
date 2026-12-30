// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleInput} from '../../prototypes/five-gods-v2/ui/input.mjs';

function fixture({summonDisabled=false,statueDisabled=false,expansionHidden=true,expansionDisabled=false}={}){
  globalThis.document={activeElement:null,hidden:false};
  const button=(action,slot)=>({
    dataset:{action,...(slot===undefined?{}:{slot:String(slot)})},disabled:false,hidden:false,
    classList:{contains:kind=>kind==='slot'&&action==='slot'},
    focus(){document.activeElement=this;},scrollIntoView(){},
  });
  const pause=button('pause'),summon=button('summon'),statue=button('statue'),expansion=button('expansion');
  summon.disabled=summonDisabled;statue.disabled=statueDisabled;expansion.hidden=expansionHidden;expansion.disabled=expansionDisabled;
  const slots=Array.from({length:14},(_,slot)=>button('slot',slot));
  const nodes=[pause,summon,...slots,statue,expansion];
  const input=Object.assign(Object.create(BattleInput.prototype),{
    view:{dialogType:null,slots},held:new Set(),keyHeld:new Set(),padNeedsRelease:false,
    focusables:()=>nodes.filter(node=>!node.disabled&&!node.hidden),getState:()=>({frame:{phase:'battle'}}),
  });
  return{input,pause,summon,statue,expansion,slots};
}

test('up from every top-row column leaves the formation for the available summon button',()=>{
  const {input,slots,summon}=fixture();
  for(let column=0;column<7;column++){
    slots[column].focus();input.navigate('up');assert.equal(document.activeElement,summon);
  }
});

test('up from the first row skips disabled summon and reaches pause',()=>{
  const {input,slots,pause}=fixture({summonDisabled:true});
  slots[4].focus();input.navigate('up');assert.equal(document.activeElement,pause);
});

test('down from every bottom-row column leaves the formation for a pending statue',()=>{
  const {input,slots,statue}=fixture();
  for(let column=0;column<7;column++){
    slots[7+column].focus();input.navigate('down');assert.equal(document.activeElement,statue);
  }
});

test('bottom-row exit skips disabled statue and uses the available expansion action',()=>{
  const {input,slots,expansion}=fixture({statueDisabled:true,expansionHidden:false});
  slots[8].focus();input.navigate('down');assert.equal(document.activeElement,expansion);
});

test('bottom-row exit with no enabled lower action reaches pause without getting trapped',()=>{
  for(const options of [{statueDisabled:true},{statueDisabled:true,expansionHidden:false,expansionDisabled:true}]){
    const {input,slots,pause}=fixture(options);slots[12].focus();input.navigate('down');assert.equal(document.activeElement,pause);
  }
});

test('within-row left right wrap and between-row same-column movement remain intact',()=>{
  const {input,slots}=fixture();
  for(let slot=0;slot<14;slot++){
    const row=Math.floor(slot/7),column=slot%7;
    slots[slot].focus();input.navigate('left');assert.equal(document.activeElement,slots[row*7+(column+6)%7]);
    slots[slot].focus();input.navigate('right');assert.equal(document.activeElement,slots[row*7+(column+1)%7]);
    slots[slot].focus();input.navigate(row===0?'down':'up');assert.equal(document.activeElement,slots[(1-row)*7+column]);
  }
});

test('keyboard arrows share the exits while native battle Tab and S U shortcuts remain available',()=>{
  const {input,slots,summon,statue}=fixture();let prevented=0;const actions=[];input.action=name=>actions.push(name);
  const event=code=>({code,preventDefault(){prevented++;},stopPropagation(){}});
  slots[2].focus();input.keyDown(event('ArrowUp'));assert.equal(document.activeElement,summon);
  slots[10].focus();input.keyDown(event('ArrowDown'));assert.equal(document.activeElement,statue);
  input.keyDown(event('Tab'));assert.equal(prevented,2);
  input.keyDown(event('KeyS'));input.keyDown(event('KeyU'));assert.deepEqual(actions,['summon','statue']);
});

test('standard gamepad Dpad can reach both outside actions after entering the formation',()=>{
  const {input,slots,summon,statue}=fixture();
  const pad={connected:true,mapping:'standard',axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))};
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[pad]}});
  try{
    slots[0].focus();pad.buttons[13].pressed=true;input.gamepad();assert.equal(document.activeElement,slots[7]);
    pad.buttons[13].pressed=false;input.gamepad();pad.buttons[13].pressed=true;input.gamepad();assert.equal(document.activeElement,statue);
    pad.buttons[13].pressed=false;input.gamepad();slots[3].focus();pad.buttons[12].pressed=true;input.gamepad();assert.equal(document.activeElement,summon);
  }finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
});
