// Validate the shipped local adapter, using isolated stores and the actual Cocos class.
const {run}=require('./play.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
run(async(open,qa)=>{
 const {p,f,errors}=await open(390,844);
 const log=await f.evaluate(()=>{
    const LocalGame=inspectM2.b.local.constructor;
    const init=raw=>({raw,getItem(){return this.raw},setItem(k,v){this.raw=v}});
    const dup=init(null);
    let game=new LocalGame(dup,42);
    const first=game.handle('start').accepted;
    const duplicate=game.handle('start').accepted;
    const rejected=game.handle('claimChest').accepted;
    const spent=game.profile.energy;
    // Closing an active game loses only this battle and retains its cost.
    game=new LocalGame(dup,44);
    const restore=[game.engine.frame().phase,game.profile.energy,game.profile.balance];
    const abandon=[];
    for(let i=0;i<5;i++){
        game.handle('start');game.handle('pause');game.handle('abandon');
        abandon.push([game.engine.frame().phase,game.profile.energy,game.profile.balance]);
    }
    const insufficient=game.handle('start').reason;
    const current=JSON.parse(dup.raw);
    current.profile.recoveryAt=Date.now()-6*60000-3000;
    dup.raw=JSON.stringify(current);
    game=new LocalGame(dup,45);
    const recovered=game.profile.energy;
    const corrupt=init('{broken'),temporary=new LocalGame(corrupt,46);
    temporary.handle('energyAd');
    const entries=new Map();
    const both={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)};
    const Video=inspectM2.b.video.constructor;
    const normal=()=>new LocalGame(both,1,new Video(false,undefined,false));
    const dev=()=>new LocalGame(both,1,new Video(false,undefined,true));
    const blocked=normal().handle('energyAd').accepted;
    const simulated=dev().handle('energyAd').accepted;
    const isolated=[blocked,simulated,normal().profile.energy,dev().profile.energy,entries.size];
    const unavailable=new LocalGame({getItem(){return null},setItem(){throw Error('quota')}},47);
    return {isolated,first,duplicate,rejected,spent,restore,abandon,insufficient,recovered,
        corruptPreserved:!!temporary.warning&&corrupt.raw==='{broken',quotaWarning:!!unavailable.warning};
 });
 console.log(log);assert.deepEqual(log.isolated,[false,true,30,40,2]);assert.equal(log.first,true);assert.equal(log.duplicate,false);
 assert.equal(log.rejected,false);assert.equal(log.spent,25);
 assert.deepEqual(log.restore,['lobby',25,50]);
 assert.deepEqual(log.abandon,Array.from({length:5},(_,i)=>['lobby',20-5*i,50]));
 assert.equal(log.insufficient,'energy');assert.equal(log.recovered,1);
 assert.ok(log.corruptPreserved&&log.quotaWarning);assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(qa,'save-flow.json'),JSON.stringify(log,null,2));
 await p.close();
}).catch(e=>{console.error(e);process.exitCode=1});
