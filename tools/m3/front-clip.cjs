// Run with front-smoke.cjs --clip. The first three spawn slots are fixtures.
// The live combat simulation drives all timing, lateral choices and positions.
// Translate the view vertically to frame the actors, without scaling their travel.
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs');
module.exports=async function record(page,f,dir){
    const fps=20;
    const video=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe',
        '-framerate',String(fps),'-vcodec','png','-i','pipe:0','-an','-vcodec','libx264',
        '-vf','scale=780:424:flags=lanczos','-pix_fmt','yuv420p','-crf','14','-movflags','+faststart',
        path.join(dir,'脚步与随机跳跃.mp4')],
        {windowsHide:true,stdio:['pipe','ignore','inherit']});
    const close=once(video,'close');
    const groups=[
        {ids:['marcher','weaver','runner'],seconds:5},
        {ids:['weaver','weaver','weaver'],seconds:6.5},
        {ids:['steady','striker','stubborn'],seconds:4.5}
    ];
    const log=[];
    try{
        for(const [index,group] of groups.entries()){
            await f.evaluate(({ids,index})=>{
                b.guide.hide();b.combat.reset();
                const e=window.filmEngine=b.local.make();
                const batch=e.data.config.waves[0].batches[0];
                batch.enemies=ids;
                batch.entries=ids.map((_,i)=>({time:index===1?i*.28:0,x:15+35*i}));
                if(!e.handle('start',{preference:'thunder'}).accepted)throw Error('clip spawn');
                e.advance(.6);
                window.filmIDs=e.frame().enemies.slice(0,3).map(u=>u.originalId);
                if(filmIDs.length!==3)throw Error('Missing cast');
            },{...group,index});
            for(let i=0;i<fps*group.seconds;i++){
                const sample=await f.evaluate(async(dt)=>{
                    const e=filmEngine;
                    if(dt)e.advance(dt);
                    const frame=e.frame();
                    const enemies=frame.enemies.filter(u=>filmIDs.includes(u.originalId));
                    for(const u of enemies)u.position={...u.position,y:u.position.y-35};
                    b.combat.show({...frame,enemies,pets:[],zones:[],projectiles:[]},e,false);
                    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
                    return enemies.map(u=>{
                        const view=b.combat.motions.get(u.originalId);
                        return {id:u.originalId,type:u.type,...u.position,pose:view?.frame,lift:view?.lift};
                    });
                },i===0?0:1/fps);
                log.push(sample);
                const png=await page.screenshot({clip:{x:0,y:192,width:390,height:212}});
                if([0,9,18,31,66].includes(i))fs.writeFileSync(path.join(dir,'qa','stride-'+index+'-'+i+'.png'),png);
                if(!video.stdin.write(png))await once(video.stdin,'drain');
            }
        }
    }finally{video.stdin.end()}
    if((await close)[0]!==0)throw Error('ffmpeg failed');
    fs.writeFileSync(path.join(dir,'qa','clip-positions.json'),JSON.stringify({fps,groups,log})+'\n');
};
