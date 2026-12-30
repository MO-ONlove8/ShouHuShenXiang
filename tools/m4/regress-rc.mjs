// M4-16. Use separate test trees so a rerun cannot replace M4-12 through M4-15 evidence.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'../..');
const delivery='m414-2026-12-19',tech='production/technical/',ev='production/qa/evidence/';
const groups={
 platform:['m4/commit-interruption.mjs','m4/host-visibility.mjs','m4/cadence.mjs','m4/package-faults.mjs','m2/export-replay.cjs','m4/privacy-check.mjs','m4/calendar.mjs','m4/upgrade-faults.mjs','m4/direct-upgrade.mjs','m4/m4-local-restart.mjs'],
 series:['m4/series.mjs'],
 loss:['m4/rc-loss.mjs'],
 web:['m4/crash-reentry.cjs','m4/stability-smoke.cjs','m4/reward-reentry.mjs','m4/home-boss.cjs','m4/realms.cjs','m4/access-check.cjs','m4/safe-touch.cjs --rotate'],
 startup:['m2/startup.cjs'],
 audio:['m4/scene-series.mjs --audio=burst','m4/scene-series.mjs --audio=single','m4/scene-series.mjs --audio=mute'],
 timing:['m4/profile.cjs dense','m4/draw-budget.cjs','m4/fourth-wave.mjs --isolated']
};
const [group,...only]=process.argv.slice(2);
assert.ok(Object.hasOwn(groups,group),'expected '+Object.keys(groups).join(', '));
const tests=groups[group].filter(s=>!only.length||only.includes(s.split('/')[1].split('.')[0]));
assert.ok(tests.length);
const run=path.join(root,ev,'m416-2026-12-20',group);
fs.mkdirSync(run,{recursive:true});
const scratch=path.join(root,'production/local/m416');
fs.mkdirSync(scratch,{recursive:true});
const tmp=fs.mkdtempSync(path.join(scratch,group+'-'));
const dest=p=>path.join(tmp,p);
const fresh=(p)=>fs.mkdirSync(path.dirname(p),{recursive:true});
function copy(rel){
 const dst=dest(rel);fresh(dst);fs.cpSync(path.join(root,rel),dst,{recursive:true});
}
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const prefix=tech+delivery+'/';
const webFile=prefix+'守护神像-M4辅助功能版.html';
const rc=path.join(root,tech,'m416-2026-12-20');
fresh(dest(webFile));
fs.copyFileSync(path.join(rc,'守护神像-M4-RC1.html'),dest(webFile));
assert.equal(hash(dest(webFile)),JSON.parse(fs.readFileSync(path.join(root,ev,delivery,'access/m414/access.json'))).sha256);
for(const name of ['m2','m4'])for(const f of fs.readdirSync(path.join(root,'tools',name))){
 if(/\.[cm]js$/.test(f)||f==='local-account.ts')copy('tools/'+name+'/'+f);
}
for(const p of ['src/creator/assets/CombatCore.ts','src/creator/assets/EnemyGuide.ts','tests/m3/campaign-smoke.mjs','data/m3_campaign.json'])copy(p);
fs.mkdirSync(dest(prefix+'qa'),{recursive:true});
if(['series','startup','platform','loss'].includes(group)){
 copy(prefix+'packages/report.json');
 const py=process.env.M416_PYTHON||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe');
 const extract=spawnSync(py,['-B','-c',`
import io,sys,zipfile,rc416 as rc
from pathlib import Path
rc.run(True)
for target in ('wechatgame','bytedance-mini-game'):
    files=rc.tree(rc.SRC/'packages'/target)
    blob=rc.read(rc.OUT/(target+'.zip'))
    rc.unpack_check(blob,files)
    output=Path(sys.argv[1])/target
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        z.extractall(output)
    rc.require(rc.tree(output)==files,target)
`,dest(prefix+'packages')],{cwd:import.meta.dirname,stdio:'inherit'});
 if(extract.error)throw extract.error;
 assert.equal(extract.status,0);
}
if(group==='platform'){
 for(const v of ['m404','m406','m412'])copy(tech+v+'-2026-12-19/packages');
 copy(prefix+'build');
 for(const target of ['wechatgame','bytedance-mini-game'])copy(ev+'m413-2026-12-19/'+target+'.json');
 // Also test the direct upgrade from the earlier real-device package. Same assertions.
 const src=fs.readFileSync(dest('tools/m4/upgrade-faults.mjs'),'utf8');
 const alternate=src.replace("delivery.version==='m414'?'m412'","delivery.version==='m414'?'m404'").replace("'upgrade-faults.json'","'direct-upgrade.json'");
 assert.ok(alternate.includes("delivery.version==='m414'?'m404'")&&alternate.includes("'direct-upgrade.json'"));
 fs.writeFileSync(dest('tools/m4/direct-upgrade.mjs'),alternate);
}
if(group==='startup'){
 copy(tech+'m408-2026-12-19/mobile');copy('src/creator/assets/resources');
}
if(group==='timing'){
 copy(ev+delivery+'/fixture.json');copy(tech+'m412-2026-12-19/守护神像-M4换季修正版.html');
 for(const file of ['fixture.json','dense.json',...[1,2,3].map(i=>'dense-'+i+'-frames.json')])copy(ev+'m412-2026-12-19/'+file);
 for(const file of ['session.json','timeline.jsonl'])copy(ev+'m413-2026-12-19/web/'+file);
}
const records=[];
for(const test of tests){
 const [file,...args]=test.split(' '),name=path.basename(file).split('.')[0]+args.join('').replace('--audio=','-');
 const log=path.join(run,name+'.log'),fd=fs.openSync(log,'w'),started=new Date();
 const r=spawnSync(process.execPath,['tools/'+file,...args],{cwd:tmp,env:{...process.env,M2_DELIVERY:'m414'},stdio:['ignore',fd,fd],timeout:900000});
 fs.closeSync(fd);
 const record={test,sha256:hash(dest('tools/'+file)),started,seconds:(Date.now()-started)/1000,exit:r.status,error:r.error?.message};
 records.push(record);
 fs.writeFileSync(path.join(run,'run-'+(only.length?records.map(x=>path.basename(x.test.split(' ')[0]).split('.')[0]).join('-'):'all')+'.json'),JSON.stringify(records,null,2)+'\n');
 console.log(test,r.status,record.seconds);
 if(r.status!==0){process.exitCode=1;console.log(fs.readFileSync(log,'utf8').slice(-680));}
}
for(const [name,folder] of Object.entries({results:ev+delivery,calendar:ev+'m412-2026-12-19',restart:ev+'m4-local-restart',series:ev+'m416-2026-12-20/series/series',boss:ev+'m4-home-boss',integration:prefix+'qa'})){
 if(!fs.existsSync(dest(folder))||name==='calendar'&&group!=='platform'||name==='series'&&group!=='series')continue;
 fs.cpSync(dest(folder),path.join(run,name),{recursive:true});
}
// Only the generated, uniquely named tree is disposable. Never follow links into the game project.
assert.equal(path.dirname(fs.realpathSync(tmp)),fs.realpathSync(scratch));
assert.ok(path.basename(tmp).startsWith(group+'-'));
fs.rmSync(tmp,{recursive:true,force:false,maxRetries:3});
