// UI-only stress fixtures using real card data in a separate offline page. No game hooks ship.
const {run}=require('./play.cjs');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
run(async(open,qa)=>{
 const checks=[];
 for(const height of [694,910]){
    const {p,f,errors}=await open(390,height);
    const render=async indices=>f.evaluate(indices=>{
        const {b,component}=inspectM2;
        if(b.frame.phase==='lobby'){
            component.ready=false;
            b.send('start',{preference:'thunder'});
            b.prefs.large=true;
        }
        b.frame.progression.acquired=b.cards.filter(c=>indices.includes(c.unit_type)).map(c=>c.id);
        b.redraw();
        return {side:b.hud.side,indices:b.hud.visible};
    },indices);
    const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(140)};
    const showing=()=>f.evaluate(()=>inspectM2.b.showing);
    const {side,indices}=await render(['wind','ice','team']);
    assert.deepEqual(indices,[0,4]);
    await tap(360,side);
    assert.equal(await showing(),'wind');
    await p.screenshot({path:path.join(qa,'five-'+height+'.png')});
    await tap(360,side+48);
    assert.equal(await showing(),'ice');
    await p.screenshot({path:path.join(qa,'ice-'+height+'.png')});
    await p.keyboard.press('Escape');assert.equal(await showing(),'');
    await tap(360,side+96);assert.equal(await showing(),'');
    await tap(29,133);assert.equal(await showing(),'team');
    await tap(193,200);assert.equal(await showing(),'');
    assert.deepEqual((await render([])).indices,[]);
    assert.deepEqual(errors,[]);
    checks.push({height,large:true,indices,team:true,empty:true,errors});
    await p.close();
 }
 fs.writeFileSync(path.join(qa,'shelf-fixtures.json'),JSON.stringify(checks,null,2)+'\n');
}).catch(error=>{console.error(error);process.exitCode=1});
