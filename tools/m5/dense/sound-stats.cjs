// Census only, after the workload has drained. Do not invoke or edit private engine state.
module.exports=function soundStats(){
 const s=inspectM2.b.sound;
 function named(obj,suffix){return obj?.[Object.keys(obj||{}).find(k=>k.endsWith(suffix))];}
 return Object.entries({...s.sources,bgm:s.music}).map(([key,src])=>{
   const adapter=named(src,'_player'),player=named(adapter,'_player')??adapter;
   const events=named(player,'_eventTarget'),queue=named(player,'_operationQueue');
   const table=named(events,'_callbackTable');
   const keys=table?Object.keys(table).filter(k=>/^\d+$/.test(k)):[];
   return {key,queue:queue?.length??null,numeric:table?keys.length:null,
     active:table?keys.reduce((n,k)=>n+(named(table[k],'callbackInfos')?.length??0),0):null,
     missing:table?null:[src,player,events].map(o=>Object.keys(o||{}).filter(k=>/player|callback|event|queue/i.test(k)))};
 });
};
