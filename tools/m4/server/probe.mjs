// Verify reachability without requesting a platform code, taking a lease or writing a save.
import {pathToFileURL} from 'node:url';
export async function probe(url,request=fetch){
    const endpoint=URL.canParse(url)?new URL(url):null;
    if(!endpoint||endpoint.origin+'/m3'!==url||
        !(endpoint.protocol==='https:'||endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1'))
        throw Error('INVALID_ENDPOINT');
    const res=await request(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({protocol:1,op:'verifyIdentity',args:{}}),signal:AbortSignal.timeout(8000)});
    if(res.status!==400||!res.headers.get('content-type')?.startsWith('application/json')||
        res.headers.get('cache-control')!=='no-store'||(await res.json())?.error!=='LOGIN_REQUIRED')
        throw Error('UNEXPECTED_RESPONSE');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    try{
        await probe(process.argv[2]);
        console.log('PASS /m3 reachable, anonymous verification rejected. Platform login not tested.');
    }catch{
        console.error('FAIL Check service, HTTPS, route and URL. Expected https://host/m3 or http://127.0.0.1:8787/m3');
        process.exitCode=1;
    }
}
