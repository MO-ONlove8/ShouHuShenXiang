// Separate offline practice page. No change to Creator or to the normal demo's storage.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=require('./delivery.cjs').directory;
function practice(){
    const memory=new Map();
    Object.defineProperty(window,'localStorage',{value:{
        getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,String(value)),
        removeItem:key=>memory.delete(key),clear:()=>memory.clear(),
        key:index=>Array.from(memory.keys())[index]??null,get length(){return memory.size;}
    }});
    const log=console.log;
    console.log=function(...args){
        if(args[0]==='M2_SCENE_READY'){
            console.log=log;
            System.import('cc').then(cc=>{
                const b=cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry').battle;
                b.engine.market.shop.inventory=()=>({active:['A01','A03'],passive:[]});
                b.ready.loading('clear');
                b.ready.notify('练习局 · 已配升星灵符和集火令');
                log.apply(console,args);
            });
        }else log.apply(console,args);
    };
}
const demo=fs.readFileSync(path.join(root,require('./delivery.cjs').demo),'utf8');
const anchor='function mount() {';
assert.equal(demo.split(anchor).length,2);
const html=demo.replace(anchor,()=>anchor+JSON.stringify('('+practice.toString()+')();').slice(1,-1))
    .replace('<title>守护神像 · 潮膜来袭','<title>定向道具练习 · 刷新即重置');
const out=path.join(root,'升星与集火-练习.html');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(out,'utf8')===html,true);
else fs.writeFileSync(out,html);
console.log(out);
