// Node 24. Only loopback is exposed. TLS and platform domain registration belong to deployment.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import limits from '../../data/m3_service.json' with {type:'json'};
import {Store} from './store.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.json':'application/json',
    '.png':'image/png','.jpg':'image/jpeg','.mp3':'audio/mpeg','.woff2':'font/woff2','.wasm':'application/wasm'};
const credential=value=>typeof value==='string'&&value.length>0&&!/[\s\u0000-\u001f\u007f]/.test(value);

/** Return only the account namespace. The platform session key never leaves this boundary. */
export async function exchange(args,sandbox=false){
    const {host,code}=args??{};
    if(sandbox){
        if(host!=='sandbox')throw Error('LOGIN_REQUIRED');
        return ['sandbox','web','integration-account'];
    }
    if(!['wx','tt'].includes(host)||!credential(code)||code.length>512)throw Error('LOGIN_REQUIRED');
    const appid=process.env[host.toUpperCase()+'_APP_ID'],secret=process.env[host.toUpperCase()+'_APP_SECRET'];
    if(!credential(appid)||!credential(secret))throw Error('PLATFORM_DISABLED');
    const wx=host==='wx';
    const url=new URL(wx?'https://api.weixin.qq.com/sns/jscode2session':'https://minigame.zijieapi.com/mgplatform/api/apps/jscode2session');
    url.search=new URLSearchParams(wx?{appid,secret,js_code:code,grant_type:'authorization_code'}:{appid,secret,code});
    let info;
    try{
        const r=await fetch(url,{method:'GET',headers:{'Content-Type':'application/json'},
            redirect:'error',signal:AbortSignal.timeout(limits.request_ms)});
        if(!r.ok)throw Error('UNAVAILABLE');
        info=await r.json();
    }catch{
        // A provider error may include the request URL. Never forward it or retry a one-use code.
        throw Error('UNAVAILABLE');
    }
    // Douyin mini-games use a top-level error and openid. A device's anonymous_openid is not portable.
    if((!wx&&info?.error!==0)||(info?.errcode!==undefined&&info.errcode!==0)||
       !credential(info?.openid)||!credential(info?.session_key))throw Error('LOGIN_REQUIRED');
    return [host,appid,info.openid];
}
function preview(req,res,folder){
    const key=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(key==='/favicon.ico'){res.writeHead(204);res.end();return;}
    const file=path.resolve(folder,'.'+(key==='/'?'/index.html':key));
    if(!file.startsWith(path.resolve(folder)+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
        res.writeHead(404);res.end();return;
    }
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
    if(key==='/'||key==='/index.html'){
        res.end(fs.readFileSync(file,'utf8').replace('<head>','<head><script>globalThis.__m3Service={host:"sandbox",url:"/m3"}</script>'));
    }else fs.createReadStream(file).pipe(res);
}
export function makeServer(store,{sandbox=false,folder=path.join(root,'production/technical/m402-2026-12-19/build/web-mobile')}={}){
    return http.createServer(async(req,res)=>{
        res.setHeader('Cache-Control','no-store');
        try{
            if(sandbox&&!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host))throw Error('LOCAL_ONLY');
            if(sandbox&&req.method==='GET')return preview(req,res,folder);
            if(req.method!=='POST'||req.url!=='/m3'||!req.headers['content-type']?.startsWith('application/json'))throw Error('PROTOCOL');
            let size=0;const parts=[];
            for await(const part of req){size+=part.length;if(size>limits.max_bytes)throw Error('TOO_LARGE');parts.push(part);}
            const cmd=JSON.parse(Buffer.concat(parts).toString('utf8'));
            if(cmd?.protocol!==1)throw Error('PROTOCOL');
            // Some transports trim the trailing space of an empty Authorization header.
            const token=req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]||'';
            let result;
            if(cmd.op==='login')result=store.login(await exchange(cmd.args,sandbox),token);
            else if(cmd.op==='verifyIdentity'){
                store.session(token);
                result=store.verifyIdentity(token,await exchange(cmd.args,sandbox));
            }else result=await store.command(token,cmd);
            res.setHeader('Cache-Control','no-store');
            res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
        }catch(error){
            const code=/^[A-Z_]{3,40}$/.test(error.message)?error.message:'UNAVAILABLE';
            res.writeHead(code==='UNAVAILABLE'?503:400,{'Content-Type':'application/json'});
            res.end(JSON.stringify({error:code}));
        }
    });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
    const sandbox=process.argv.includes('--sandbox'),port=Number(process.env.PORT||8787);
    const dir=path.join(root,'production/local');fs.mkdirSync(dir,{recursive:true});
    const store=new Store(path.join(dir,sandbox?'sandbox.sqlite':'accounts.sqlite'));
    void store.resumePending().catch(()=>console.error('Pending replay recovery failed'));
    makeServer(store,{sandbox}).listen(port,'127.0.0.1',()=>console.log('M3',sandbox?'sandbox':'platform','http://127.0.0.1:'+port));
}
