// Local browser diagnostics only. Retain counts and shallow sizes, never heap strings or paths.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function summarize({snapshot,nodes,strings}){
 const {node_fields:fields,node_types:types}=snapshot.meta;
 const type=fields.indexOf('type'),size=fields.indexOf('self_size'),name=fields.indexOf('name');
 assert.ok(Math.min(type,size,name)>=0);
 const totals=new Map(),classes=new Map();
 function add(map,key,bytes){
  const v=map.get(key)??{key,count:0,bytes:0};
  v.count++;v.bytes+=bytes;map.set(key,v);
 }
 for(let i=0;i<nodes.length;i+=fields.length){
  const k=types[type][nodes[i+type]],bytes=nodes[i+size];
  add(totals,k,bytes);
  if(k==='object'||k==='native'){
    const label=strings[nodes[i+name]];
    const sanitized=/^[\w .$:<>()[\]-]{1,80}$/.test(label)?label:'(other)';
    add(classes,k+' '+sanitized,bytes);
  }
 }
 const sorted=map=>[...map.values()].sort((a,b)=>b.bytes-a.bytes);
 return {nodes:snapshot.node_count,types:sorted(totals),classes:sorted(classes)};
}

async function snapshot(cdp){
 const chunks=[],event='HeapProfiler.addHeapSnapshotChunk',onChunk=({chunk})=>chunks.push(chunk);
 cdp.on(event,onChunk);
 try{
   await cdp.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false});
   return summarize(JSON.parse(chunks.join('')));
 }finally{cdp.off(event,onChunk);}
}

// Weak handles are sampled after a separate task + GC, without keeping the old graph alive.
export function watch(){
 const {b}=inspectM2,battle=b.engine.battle;
 const objects={actors:battle.actors,session:battle.session,frame:b.frame,engine:b.engine};
 const cells=window.tailRefs??=[];
 cells.push(Object.fromEntries(Object.entries(objects).map(([k,v])=>[k,new WeakRef(v)])));
}
function lobby(){
 const {b,cc}=inspectM2,d=cc.director.root.device.memoryStatus;
 const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
 const profile=b.local.profile.snapshot(),refs={};
 for(const key of Object.keys(window.tailRefs?.[0]??{})){
   refs[key]=window.tailRefs.filter(item=>item[key].deref()).length;
 }
 let stored=0;
 for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   stored+=new TextEncoder().encode(localStorage.getItem(key)).length;
 }
 return {refs,storageKeys:localStorage.length,stored,profile:bytes(profile),records:bytes(profile.records),
  market:bytes(b.engine.market.snapshot()),pool:b.combat.army.list.length,pendingLoads:b.art.pending.size,
  texture:d.textureSize,buffer:d.bufferSize};
}

/** Call from the post-battle lobby only, independent of measured frame intervals. */
export async function inspect(cdp,f,out,row,audio=false){
 const checkpoint=(audio?[2,5]:[2,10,21,32]).includes(row.n);
 await cdp.send('HeapProfiler.collectGarbage');
 row.clean=await cdp.send('Runtime.getHeapUsage');
 row.dom=await cdp.send('Memory.getDOMCounters');
 row.lobby=await f.evaluate(lobby);
 if(checkpoint){
   const data=await snapshot(cdp);
   fs.writeFileSync(path.join(out,'heap-'+row.n+'.json'),JSON.stringify(data,null,2)+'\n');
 }
 assert.equal(row.lobby.pendingLoads,0);
 assert.equal(row.live,0);
 assert.equal(row.lobby.refs.actors,0);
 assert.equal(row.lobby.refs.session,0);
}
