// Exercise the exported Cocos UI with SDK callbacks and a disposable, in-process account store.
const {run}=require('../m2/play.cjs');
const path=require('node:path'),assert=require('node:assert/strict');
run(async(open,qa)=>{
    const {Store}=await import('../../src/server/store.mjs');
    for(const host of ['wx','tt']){
        const store=new Store(':memory:');
        const {p,f,errors}=await open(390,844);
        try{
            await p.exposeFunction('mockService',async(data,header)=>{
                const token=header.Authorization.slice(7),id=[host,'fixture',data.args.code];
                try{
                    if(data.op==='login')return store.login(id,token);
                    if(data.op==='verifyIdentity')return store.verifyIdentity(token,id);
                    return await store.command(token,data);
                }catch(error){return {error:error.message};}
            });
            await f.waitForFunction(()=>!!inspectM2.b.sound.music.clip);
            await f.evaluate(async host=>{
                const {component,b}=inspectM2;
                component.ready=false;b.dispose();
                window.__m3Service={host,url:'https://fixture.invalid/m3'};
                window.who='alpha';window.calls=[];
                window[host]={
                    login:({success})=>success({isLogin:!!who,code:who}),
                    async request({data,header,success,fail}){
                        calls.push(data.op);
                        if(data.op==='verifyIdentity'&&window.hold){
                            const proceed=await new Promise(r=>window.release=r);
                            if(!proceed)return fail();
                        }
                        const result=await window.mockService(data,header);
                        success({statusCode:result.error?400:200,data:result});
                    }
                };
                const next=component.battle=inspectM2.b=new b.constructor(component.node);
                await next.start();component.ready=true;
                window.oldKey=next.local.teachingKey;
                next.ready.open('records');
                window.hold=true;next.suspend(true);next.suspend(false);
            },host);
            const snap=async stage=>{
                await p.waitForTimeout(240);
                await p.screenshot({path:path.join(qa,host+'-'+stage+'.png')});
            };
            const covered=()=>f.evaluate(()=>{
                const b=inspectM2.b;
                return [b.root.active,b.identity?.message.string,b.local.waiting,calls];
            });
            await p.keyboard.press('Enter');await p.touchscreen.tap(190,688);
            await snap('identity');
            assert.deepEqual(await covered(),[false,'正在核验当前账号…',true,['login','verifyIdentity']]);
            await f.evaluate(()=>release(false));
            await f.waitForFunction(()=>inspectM2.b.identity?.message.string.includes('重试'));
            await snap('retry');
            assert.equal((await covered())[0],false);
            await f.evaluate(()=>{window.hold=false;inspectM2.b.local.lastSync=0;});
            await f.waitForFunction(()=>!inspectM2.b.identity);
            assert.equal(await f.evaluate(()=>inspectM2.b.ready.modal),'records');
            await f.evaluate(()=>{
                const b=inspectM2.b;
                b.suspend(true);window.who='beta';b.suspend(false);
            });
            await f.waitForFunction(()=>!inspectM2.b.identity&&oldKey!==inspectM2.b.local.teachingKey);
            await snap('switched');
            assert.match(await f.evaluate(()=>inspectM2.b.ready.notice.string),/已切换账号/);
            assert.deepEqual(await f.evaluate(()=>{
                const b=inspectM2.b;
                return [b.root.active,b.frame.phase,b.ready.modal,b.local.waiting];
            }),[true,'lobby','',false]);
            store.login([host,'fixture','beta']);
            await f.evaluate(()=>{const b=inspectM2.b;b.suspend(true);b.suspend(false);});
            await f.waitForFunction(()=>!inspectM2.b.identity&&inspectM2.b.local.readOnly);
            await snap('readonly');
            assert.deepEqual(await f.evaluate(()=>{
                const b=inspectM2.b;
                b.arenaReady=false;
                return [b.ready.onStartButton(190,688),b.ready.notice.string];
            }),[false,'账号已在其他设备登录 · 当前只读']);
            await p.touchscreen.tap(190,688);
            assert.ok(await f.evaluate(()=>!calls.includes('start')&&!inspectM2.b.startRequested&&inspectM2.b.frame.phase==='lobby'));
            if(host==='tt'){
                await f.evaluate(()=>{const b=inspectM2.b;b.suspend(true);window.who='';b.suspend(false);});
                await f.waitForFunction(()=>inspectM2.b.local.signedOut,null,{timeout:4000});
                await snap('signed-out');
                assert.deepEqual((await covered()).slice(0,3),[false,'请先登录抖音，再返回游戏',true]);
                await f.evaluate(()=>{const b=inspectM2.b;b.suspend(true);window.who='beta';b.suspend(false);});
                await f.waitForFunction(()=>!inspectM2.b.identity&&inspectM2.b.local.viewOnly);
            }
            assert.deepEqual(errors,[]);
            console.log(host,'PASS identity, retry, same account, switch, stale device');
        }finally{await p.close();store.close();}
    }
});
