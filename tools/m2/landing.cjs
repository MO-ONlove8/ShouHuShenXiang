// Exercise the local wallet on a clean origin at all supported design heights.
const {runMock:run}=require('./play.cjs'),assert=require('node:assert/strict'),path=require('node:path');
run(async(open,qa)=>{
 for(const h of [844,694,910]){
    const {p,f,errors}=await open(390,h,2);
    const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(150)};
    const snap=async n=>{await p.waitForTimeout(130);await p.screenshot({path:path.join(qa,n+'-'+h+'.png')})};
    const data=()=>f.evaluate(()=>inspectM2.b.local.profile.snapshot());
    await snap('home');assert.equal((await data()).energy,30);
    await tap(85,44);await snap('energy');
    await tap(195,h/2+186);assert.equal((await data()).energy,30);
    if(require('./delivery.cjs').version==='m210'){
        for(const offset of [25,80]){
            await tap(85,44);await tap(195,h/2+75);await tap(195,h/2+offset);
            assert.equal((await data()).energy,30);
            await tap(195,h/2+186);
        }
    }
    for(const expected of [40,50,50]){
        await tap(85,44);await tap(195,h/2+75);await tap(195,h/2-30);
        assert.equal((await data()).energy,expected);
    }
    await tap(195,h/2+186);
    await tap(293,h-42);await snap('growth');
    await tap(320,175);assert.equal((await data()).balance,50);
    await tap(95,h-42);await tap(342,h-154);await snap('chest');
    await tap(195,h/2+75);assert.equal((await data()).balance,50);
    assert.deepEqual(errors,[]);console.log(h,'OK');await p.close();
 }
}).catch(e=>{console.error(e);process.exitCode=1});
