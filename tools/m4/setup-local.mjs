// Prepare a private, loopback-only installation. Never include its data or configuration in a build.
import {existsSync,readFileSync,mkdirSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import local from './platform-check.cjs';
const source=resolve(import.meta.dirname,'../../production/technical/m402-2026-12-19/server');
const manifest=JSON.parse(readFileSync(join(source,'check.json'),'utf8'));
const archive=readFileSync(join(source,'m402-server.tar.gz'));
assert.equal(createHash('sha256').update(archive).digest('hex'),manifest.sha256);
const tar=(args,cwd=source)=>execFileSync('tar',args,{input:archive,cwd,windowsHide:true});
const base=join(local.work,'server'),data=join(base,'data'),env=join(base,'server.env');
const code=join(base,'release-'+manifest.sha256.slice(0,12));
for(const folder of [base,data]){
    mkdirSync(folder,{recursive:true,mode:0o700});
    assert.equal(realpathSync(folder),folder);
}
const list=tar(['-tzf','-']).toString().trim().split(/\r?\n/);
assert.deepEqual(list,manifest.files);
assert.ok(list.every(f=>/^[A-Za-z0-9_.\/-]+$/.test(f)&&!f.startsWith('/')&&!f.includes('..')));
if(!existsSync(code)){
    mkdirSync(code);
    tar(['-xzf','-'],code);
}
assert.equal(realpathSync(code),code);
for(const f of list)
    assert.ok(readFileSync(join(code,f)).equals(tar(['-xOf','-',f])),
        'Local release has changed: '+f);
if(!existsSync(env)){
    const raw=readFileSync(join(code,'server.env.example'),'utf8');
    const template=raw.replace(/^M4_DATA_DIR=$/m,()=> 'M4_DATA_DIR='+data.replaceAll('\\','/'))
        .replace(/^((?:WX|TT)_APP_ID)=$/gm,(_,key)=>key+'='+local.project(key.slice(0,2).toLowerCase()).appid);
    writeFileSync(env,template,{mode:0o600,flag:'wx'});
    console.log('Created a private configuration with empty secret fields. Do not share it.');
}else console.log('Kept existing private configuration and data.');
console.log('Start only after configuring one or both platforms. Clear both fields for any unused platform.');
console.log('node --env-file="'+env+'" "'+join(code,'start.mjs')+'"');
