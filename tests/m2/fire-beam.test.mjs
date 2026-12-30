import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DamageMotion} from '../../src/creator/assets/DamageMotion.ts';
const data = new URL('../../src/creator/assets/resources/', import.meta.url);
test('fire column fits every cell and stays centred through the second hit', async()=>{
    const {beam:s}=JSON.parse(readFileSync(new URL('play_ui.json',data))).strips;
    const {createRequire}=await import('node:module');
    const require=createRequire(import.meta.url);
    const sharp=require(require.resolve('sharp',{paths:[process.cwd(),(process.env.USERPROFILE||process.env.HOME)+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node']}));
    const {data:rgba,info}=await sharp(readFileSync(new URL('beam.png',data))).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    for(let i=0;i<s.count;i++){
        const u=i%s.cols*s.cw,v=Math.floor(i/s.cols)*s.ch;
        const a=(x,y)=>rgba[((v+y)*info.width+u+x)*4+3];
        for(let y=2;y<s.ch-2;y++)assert.ok(a(2,y)<10&&a(s.cw-3,y)<10,'cropped fire frame '+i);
        for(let x=2;x<s.cw-2;x++)assert.ok(a(x,2)<10&&a(x,s.ch-3)<10,'clipped tip/base '+i);
        for(let j=1;j<=9;j++)assert.ok(a(Math.round(s.cw/2),Math.round(s.ch*j/10))>145,'missing core '+i);
    }
    assert.ok(s.count>=16);
});
test('damage readouts clear the shifted stage name, even at peak rise',()=>{
    const m=new DamageMotion();
    m.configure(694,true,false,59);
    const r=m.slots[m.show(195,2,37,true)];
    m.update(.34);
    assert.ok(r.y-r.halfHeight>=82+59);
});
