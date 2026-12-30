// Compare the same frame with and without VFX in a disposable browser context.
const {run}=require('./play.cjs'),{prepare,track}=require('./pair-run.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const rows=[];
 for(const height of [694,844,910]){
   const {p,f,errors}=await open(390,height,2);
   await f.evaluate(prepare,track);
   const data=await f.evaluate(t=>{
     const {cc,b}=inspectM2;
     window.advanceTrack(t);
     cc.game.pause();
     for(let i=0;i<81;i++)b.update(.05);
     const h=b.height, layer=b.hud.discharge;
     const capture=active=>{
       layer.active=active;
       cc.game.step();
       const canvas=cc.game.canvas;
       const copy=document.createElement('canvas');
       copy.width=390;copy.height=Math.round(h);
       const ctx=copy.getContext('2d');
       ctx.drawImage(canvas,0,0,copy.width,copy.height);
       return ctx.getImageData(0,0,copy.width,copy.height).data;
     };
     const on=capture(true),image=cc.game.canvas.toDataURL().split(',')[1],off=capture(false);
     const changed=(x,y,w,d)=>{
       let delta=0;
       for(let i=x;i<x+w;i++)for(let j=y;j<y+d;j++){
         const p=4*(i+Math.round(j)*390);
         if(Math.abs(on[p]-off[p])+Math.abs(on[p+1]-off[p+1])+Math.abs(on[p+2]-off[p+2])>8)delta++;
       }
       return delta;
     };
     return {h,image,button:changed(301,h-277,73,32),bar:changed(42,h-260,176,8),
       origin:changed(303,h-235,65,17),field:changed(0,100,390,Math.round(h)-400)};
   },track.start);
   fs.writeFileSync(path.join(qa,'arc-'+height+'.png'),Buffer.from(data.image,'base64'));
   delete data.image;
   console.log(data);
   assert.deepEqual(errors,[]);
   assert.equal(data.button+data.bar,0);
   assert.ok(data.origin>0&&data.field>0);
   rows.push(data);
   await p.close();
 }
 fs.writeFileSync(path.join(qa,'arc-check.json'),JSON.stringify(rows,null,2)+'\n');
}).catch(e=>{console.error(e);process.exitCode=1});
