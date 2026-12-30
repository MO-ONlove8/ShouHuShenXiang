// Entry point in the extracted test package, run from its root with Node 24.22.2.
import {realpathSync,statSync} from 'node:fs';
import {isAbsolute,join,relative,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {Store} from './src/server/store.mjs';
import {makeServer} from './src/server/http.mjs';

function fail(reason){
    console.error('M4 '+reason);
    process.exit(1);
}

function configured(host){
    const app=process.env[host+'_APP_ID'],secret=process.env[host+'_APP_SECRET'];
    if(!app&&!secret)return false;
    if(!app?.startsWith(host.toLowerCase())||!secret||/[\s\u0000-\u001f\u007f]/.test(app+secret)||
        !app.slice(2)||/^0+$/.test(app.slice(2)))fail('INVALID_'+host+'_PAIR');
    return true;
}

if(process.argv.length!==2)fail('NO_ARGUMENTS_ALLOWED');
if(!['WX','TT'].map(configured).some(Boolean))fail('PLATFORM_PAIR_REQUIRED');
const port=Number(process.env.PORT??8787);
if(!Number.isInteger(port)||port<1||port>65535)fail('INVALID_PORT');
const dir=process.env.M4_DATA_DIR;
if(!dir||!isAbsolute(dir))fail('ABSOLUTE_DATA_DIR_REQUIRED');
process.umask(0o077);

let store,lock;
try{
    const data=realpathSync(dir),rel=relative(realpathSync(import.meta.dirname),data);
    if(!statSync(data).isDirectory()||(!isAbsolute(rel)&&!rel.startsWith('..'+sep)))fail('EXTERNAL_DATA_DIR_REQUIRED');
    // An independent SQLite lock is released by the OS even after a crash.
    lock=new DatabaseSync(join(data,'writer.sqlite'));
    lock.exec('BEGIN EXCLUSIVE');
    store=new Store(join(data,'accounts.sqlite'));
    await store.resumePending();
}catch{fail('STORE_UNAVAILABLE');}

const server=makeServer(store,{sandbox:false});
try{
    server.listen(port,'127.0.0.1');
    await once(server,'listening');
}catch{fail('LISTEN_FAILED');}
console.log('M4 ready 127.0.0.1:'+port);
function stop(){
    server.close(()=>{
        store.close();
        lock.close();
    });
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
