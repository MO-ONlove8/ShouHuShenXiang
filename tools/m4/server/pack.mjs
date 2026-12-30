// node tools/m4/server/pack.mjs — unpack and test the exact archive before publishing it locally.
import assert from 'node:assert/strict';
import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {copyFileSync,mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const here=import.meta.dirname,root=resolve(here,'../../..');
const output=join(root,'production/technical/m402-2026-12-19/server');
const archive='m402-server.tar.gz';
const app=['http','store','migration','progress','rewards','replay','ReplayCore'].map(n=>'src/server/'+n+'.mjs');
app.push('src/creator/assets/Growth.ts','src/creator/assets/CombatCore.ts','data/m3_service.json');
const templates=['start.mjs','probe.mjs','README.md','server.env.example','Caddyfile.example','guardian-test.service.example'];
const files=[...app,...templates,'package.json'];
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
// The smoke process must never inherit host credentials, proxy settings or NODE_OPTIONS.
const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot};
const options={windowsHide:true,env,timeout:15000,encoding:'utf8'};

async function test(cwd,data){
    const reservation=createServer();
    reservation.listen(0,'127.0.0.1');
    await once(reservation,'listening');
    const port=reservation.address().port;
    await new Promise(resolve=>reservation.close(resolve));
    const base={...env,PORT:String(port),M4_DATA_DIR:data};
    const wx={...base,WX_APP_ID:'wx-test',WX_APP_SECRET:'test-only'};
    const tt={...base,TT_APP_ID:'tt-test',TT_APP_SECRET:'test-only'};
    function reject(config,reason,args=[]){
        const r=spawnSync(process.execPath,['start.mjs',...args],{...options,cwd,env:config});
        assert.equal(r.status,1);
        assert.equal(r.stderr.trim(),'M4 '+reason);
    }
    reject(base,'PLATFORM_PAIR_REQUIRED');
    reject({...wx,TT_APP_ID:'tt-test'},'INVALID_TT_PAIR');
    reject({...tt,M4_DATA_DIR:''},'ABSOLUTE_DATA_DIR_REQUIRED');
    reject(wx,'NO_ARGUMENTS_ALLOWED',['--sandbox']);
    const file=join(data,'accounts.sqlite');
    assert.ok(!existsSync(file));
    for(const config of [wx,tt,{...wx,...tt}]){
        const envFile=join(data,'test.env');
        const template=readFileSync(join(cwd,'server.env.example'),'utf8');
        writeFileSync(envFile,template.replace(/^(\w+)=.*$/gm,(_,key)=>key+'='+JSON.stringify(config[key]??'')));
        const child=spawn(process.execPath,['--env-file='+envFile,'start.mjs'],{...options,cwd,stdio:['ignore','pipe','pipe']});
        const closed=once(child,'close');
        try{
            const ready=await Promise.race([once(child.stdout,'data'),closed]);
            assert.equal(String(ready[0]).trim(),'M4 ready 127.0.0.1:'+port);
            const url='http://127.0.0.1:'+port;
            const {probe}=await import(pathToFileURL(join(cwd,'probe.mjs')));
            await probe(url+'/m3');
            await assert.rejects(probe(url+'/m3?unexpected'),/INVALID_ENDPOINT/);
            const login=(host,op='login')=>fetch(url+'/m3',{method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({protocol:1,op,args:{host,code:'test-only'}}),signal:AbortSignal.timeout(3000)});
            assert.deepEqual(await (await login('sandbox')).json(),{error:'LOGIN_REQUIRED'});
            assert.deepEqual(await (await login('sandbox','verifyIdentity')).json(),{error:'LOGIN_REQUIRED'});
            const get=await fetch(url+'/',{signal:AbortSignal.timeout(3000)});
            assert.equal(get.status,400);
            if(config===wx||config===tt){
                assert.deepEqual(await (await login(config===wx?'tt':'wx')).json(),{error:'PLATFORM_DISABLED'});
            }else reject({...config,PORT:port===65535?'65534':String(port+1)},'STORE_UNAVAILABLE');
        }finally{
            if(child.exitCode===null)child.kill();
            await closed;
        }
        const db=new DatabaseSync(file,{readOnly:true});
        try{
            assert.equal(db.prepare('SELECT count(*) AS n FROM accounts').get().n,config===wx?0:1);
        }finally{db.close();}
        if(config===wx){
            // Synthetic record, inserted only in the disposable database to prove restart persistence.
            const {Store}=await import(pathToFileURL(join(cwd,'src/server/store.mjs')));
            const store=new Store(file);
            try{store.login(['wx','wx-test','test-only']);}finally{store.close();}
        }
    }
    await import(pathToFileURL(join(cwd,'src/server/replay.mjs')));
}

const tmp=mkdtempDisposableSync(join(tmpdir(),'m402-test-'));
try{
    const pkg=join(tmp.path,'package'),check=join(tmp.path,'check'),data=join(tmp.path,'data');
    for(const dir of [pkg,check,data])mkdirSync(dir);
    for(const file of [...app,...templates]){
        const to=join(pkg,file);
        mkdirSync(dirname(to),{recursive:true});
        copyFileSync(join(app.includes(file)?root:here,file),to);
    }
    assert.ok(readFileSync(join(pkg,'server.env.example'),'utf8').trim().split(/\r?\n/).every(
        line=>/^(?:WX_APP_ID|TT_APP_ID|WX_APP_SECRET|TT_APP_SECRET|M4_DATA_DIR)=$|^PORT=8787$/.test(line)),
        'The environment template must be blank except for PORT');
    writeFileSync(join(pkg,'package.json'),JSON.stringify({private:true,type:'module',engines:{node:'24.22.2'}})+'\n');
    const tar=join(tmp.path,archive);
    execFileSync('tar',['-czf',tar,...files],{...options,cwd:pkg});
    const contents=execFileSync('tar',['-tzf',tar],options).trim().split(/\r?\n/);
    assert.deepEqual(contents,files);
    execFileSync('tar',['-xzf',tar],{...options,cwd:check});
    for(const file of files)assert.equal(hash(join(check,file)),hash(join(pkg,file)),file);
    await test(check,data);
    for(const file of app)assert.equal(hash(join(check,file)),hash(join(root,file)),'Source changed. Repack '+file);
    const report={node:process.versions.node,archive,sha256:hash(tar),files,
        mode:'loopback only, synthetic configuration and disposable SQLite',
        passed:['missing credentials','partial credentials','missing data directory','sandbox flag rejected',
            'wx only','tt only','both configured','disabled host','sandbox login rejected','unauthenticated verification rejected','no website',
            'single writer','restart persistence','replay dependencies','local route probe'],
        notRun:['platform code exchange','TLS proxy','systemd','remote deployment','phone tests']};
    mkdirSync(output,{recursive:true});
    copyFileSync(tar,join(output,archive));
    copyFileSync(join(check,'README.md'),join(output,'README.md'));
    writeFileSync(join(output,'check.json'),JSON.stringify(report,null,2)+'\n');
    console.log('PASS',archive,files.length,'files',report.sha256);
}finally{tmp.remove();}
