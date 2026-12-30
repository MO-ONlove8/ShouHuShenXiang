// Temporary developer previews. Only exercise the platform SDK, without a backend or game save.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const work=path.join(root,'production/local/m402');
const targets={wx:'wechatgame',tt:'bytedance-mini-game'};
function project(api){
    const name=targets[api];
    assert.ok(name);
    const read=(...parts)=>JSON.parse(fs.readFileSync(path.join(root,'production/technical',...parts,name,'project.config.json')));
    const config=read('m4-home-boss-2026-12-19','packages');
    const {appid}=read('m210-ide-2026-12-16');
    assert.ok(new RegExp('^'+api+'[a-zA-Z0-9]{16,20}$').test(appid)&&!/^..0+$/.test(appid),'Missing application ID');
    assert.ok(read('m26-ide-2026-12-16').appid===appid,'Conflicting project IDs');
    return {...config,appid,projectname:'M4-'+api+'-login-check'};
}
function check(host,title){
    const canvas=host.createCanvas();
    const ctx=canvas.getContext('2d');
    const system=host.getSystemInfoSync();
    const width=system.windowWidth,height=system.windowHeight;
    const scale=Math.min(3,system.pixelRatio||1);
    canvas.width=width*scale;canvas.height=height*scale;
    ctx.scale(scale,scale);
    const cx=width/2,cy=height/2;
    let busy=false,run=0;
    function paint(line,hint){
        ctx.fillStyle='#0d313b';ctx.fillRect(0,0,width,height);
        ctx.textAlign='center';ctx.fillStyle='#9be0d4';
        ctx.font='bold 16px sans-serif';ctx.fillText('守护神像   /   M4',cx,cy-138);
        ctx.fillStyle='#fff8df';ctx.font='bold 24px sans-serif';ctx.fillText(title+'登录检查',cx,cy-83);
        ctx.fillStyle='#ffcf70';ctx.font='bold 20px sans-serif';ctx.fillText(line,cx,cy-14);
        ctx.fillStyle='#e3f4f0';ctx.font='15px sans-serif';ctx.fillText(hint,cx,cy+22);
        ctx.fillStyle='#9be0d4';ctx.font='14px sans-serif';ctx.fillText('仅检查平台凭证，尚未连接云存档',cx,cy+107);
        ctx.fillText('不显示凭证，不读取或修改进度',cx,cy+132);
    }
    function start(){
        if(busy)return;
        busy=true;
        const id=++run;
        paint('正在检查','请在平台内完成登录');
        function finish(line){
            if(!busy||id!==run)return;
            clearTimeout(timer);busy=false;
            paint(line,'点按屏幕可重新检查');
            console.log('M402_PLATFORM_CHECK',line);
        }
        const timer=setTimeout(()=>finish('登录超时'),30000);
        try{
            const opts={
                success(r){
                    if(!r||r.isLogin===false||typeof r.code!=='string'||!r.code||/\s/.test(r.code))finish('未取得账号凭证');
                    else finish('已取得平台登录凭证');
                },
                fail(){finish('登录未完成');}
            };
            if(title==='抖音')opts.force=true;
            host.login(opts);
        }catch{finish('登录接口不可用');}
    }
    paint('点按屏幕开始','本次只调用平台登录接口');
    host.onTouchEnd(start);
}
function selfTest(api,source){
    let action,opts;
    const log=[];
    const ctx={scale(){},fillRect(){},fillText(line){log.push(line);}};
    const host={createCanvas:()=>({getContext:()=>ctx}),getSystemInfoSync:()=>({windowWidth:390,windowHeight:844}),
        onTouchEnd:fn=>action=fn,login:v=>opts=v};
    vm.runInNewContext(source,{[api]:host,setTimeout,clearTimeout,console:{log:(...args)=>log.push(args)}});
    action();opts.success({isLogin:false,anonymousCode:'fixture'});
    assert.ok(log.includes('未取得账号凭证'));
    action();opts.success({isLogin:true,code:'fixture'});
    assert.ok(log.includes('已取得平台登录凭证'));
    assert.ok(!JSON.stringify(log).includes('fixture'));
}
if(require.main===module){
    fs.mkdirSync(work,{recursive:true});
    for(const [api,name] of Object.entries(targets)){
        const folder=path.join(work,'check',name);
        const source='('+check.toString()+')('+api+',"'+(api==='wx'?'微信':'抖音')+'");\n';
        selfTest(api,source);
        fs.mkdirSync(folder,{recursive:true});
        for(const [file,body] of Object.entries({'game.js':source,'game.json':JSON.stringify({deviceOrientation:'portrait'}),
            'project.config.json':JSON.stringify(project(api))})){
            const out=path.join(folder,file);
            if(file==='project.config.json'&&fs.existsSync(out)){
                // The IDE adds editor and simulator settings on first import. Never rewrite them.
                const installed=JSON.parse(fs.readFileSync(out,'utf8')),expected=JSON.parse(body);
                for(const field of ['appid','projectname','compileType','miniprogramRoot'])
                    assert.ok(installed[field]===expected[field],'Changed developer project: '+field);
            }else if(fs.existsSync(out))assert.ok(fs.readFileSync(out,'utf8')===body,'Refusing to replace changed IDE file: '+file);
            else fs.writeFileSync(out,body,{flag:'wx'});
        }
        console.log(api,'login-only preview prepared',folder);
    }
}
module.exports={project,work,targets};
