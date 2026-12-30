// HTTP boundary for M3. Optional local Web integration server or an explicitly configured host.
import {serviceRules,rulesVersion} from './CombatCore';
declare const wx:any,tt:any,GameGlobal:{__m3Service?:Address};
interface Address {host:'sandbox'|'wx'|'tt';url:string}
function globalAddress(){
    const direct=(globalThis as {__m3Service?:Address}).__m3Service;
    const shared=typeof GameGlobal==='undefined'?undefined:GameGlobal.__m3Service;
    if(direct&&shared&&(direct.host!==shared.host||direct.url!==shared.url))throw Error('INVALID_HOST');
    return direct??shared;
}
// Native callbacks may never arrive, or arrive after the retry view has opened.
function nativeCall<T>(run:(ok:(value:T)=>void,fail:()=>void)=>void,reason:string):Promise<T>{
    return new Promise((resolve,reject)=>{
        const fail=()=>{clearTimeout(timer);reject(Error(reason));};
        const timer=setTimeout(fail,serviceRules.request_ms);
        try{run(value=>{clearTimeout(timer);resolve(value);},fail);}catch{fail();}
    });
}

/** Create only when the current build explicitly supplies a service address. */
export class Account {
    private token='';
    private sequence=0;
    private prefix='';
    private offset=0;
    private address:Address;
    private api:any;
    revision=0;
    season='';
    static configured(){return !!globalAddress();}
    constructor(){
        this.address=globalAddress()!;
        this.api=this.address.host==='wx'&&typeof wx!=='undefined'?wx:
            this.address.host==='tt'&&typeof tt!=='undefined'?tt:undefined;
        if(this.address.host!=='sandbox'&&(!this.api||!this.address.url.startsWith('https://')))throw Error('INVALID_HOST');
    }
    now(){return Date.now()+this.offset;}
    get platform():boolean{return !!this.api;}
    private post(data:any):Promise<any>{
        const url=this.address.url;
        const header={'Content-Type':'application/json',Authorization:'Bearer '+this.token};
        if(this.api)return nativeCall((ok,fail)=>{
            this.api.request({url,method:'POST',data,header,timeout:serviceRules.request_ms,
                success:(res:any)=>{
                    const body=res?.data;
                    if(!body||typeof body!=='object')return fail();
                    if(body.error!==undefined){
                        if(typeof body.error!=='string'||!/^[A-Z_]{3,40}$/.test(body.error))return fail();
                        return ok({error:body.error});
                    }
                    if(res.statusCode!==200)return fail();
                    ok(body);
                },fail});
        },'NETWORK');
        return new Promise((resolve,reject)=>{
            const fail=()=>reject(Error('NETWORK'));
            const xhr=new XMLHttpRequest();
            xhr.open('POST',url);
            xhr.setRequestHeader('Authorization',header.Authorization);
            xhr.setRequestHeader('Content-Type',header['Content-Type']);
            xhr.timeout=serviceRules.request_ms;
            xhr.onerror=xhr.ontimeout=fail;
            xhr.onload=()=>{try{resolve(JSON.parse(xhr.responseText));}catch{fail();}};
            xhr.send(JSON.stringify(data));
        });
    }
    private async proof(interactive:boolean){
        const host=this.address.host;
        const code=this.api?await nativeCall<string>((ok,fail)=>this.api.login({
            ...(host==='tt'?{force:interactive}:{}),
            success:(r:any)=>{
                if(host==='tt'&&r?.isLogin===false)return ok('');
                if(typeof r?.code!=='string'||!r.code||/\s/.test(r.code))return fail();
                ok(r.code);
            },fail
        }),'LOGIN_REQUIRED'):'';
        if(this.api&&!code)throw Error('PLATFORM_SIGNED_OUT');
        return {host,code};
    }
    /** Check the foreground identity without taking another device's write lease. */
    async verifyIdentity():Promise<void>{
        if(!this.platform)return;
        const value=await this.post({protocol:1,op:'verifyIdentity',args:await this.proof(false)});
        if(value?.verified!==true)throw Error(value?.error||'LOGIN_REQUIRED');
    }
    async login(interactive=true){
        const value=await this.post({protocol:1,op:'login',args:await this.proof(interactive)});
        if(typeof value?.token!=='string'||!value.token)throw Error(value?.error||'LOGIN_REQUIRED');
        return this.validate(value);
    }
    private validate(value:any){
        if(value?.error)throw Error(value.error);
        if(value?.rules!==rulesVersion)throw Error('RULES_VERSION');
        if(!Number.isSafeInteger(value.revision)||value.revision<0||!Number.isSafeInteger(value.time)||value.time<0||
           typeof value.guideKey!=='string'||!value.guideKey||typeof value.writable!=='boolean'||
           !value.profile||!value.market||(value.profile.active?.runId??null)!==value.runId)throw Error('INVALID_SAVE');
        return value;
    }
    /** Commit the session only after the client can reconstruct the complete save. */
    accept(value:any,login:boolean){
        if(login){this.token=value.token;this.prefix=value.token.slice(0,12);}
        this.offset=value.time-Date.now();this.revision=value.revision;this.season=value.profile.season;
    }
    /** A retry never allocates another id or changes the requested revision. */
    async send(op:string,args:any={}){
        const command={op,args,id:this.prefix+'-'+(++this.sequence),protocol:1,rules:rulesVersion,
            revision:this.revision,season:this.season};
        const writing=!['read','heartbeat','receipt'].includes(op);
        const origin=this.token;
        const ensureCurrent=()=>{if(this.token!==origin)throw Error('LOGIN_REQUIRED');};
        for(let attempt=0;;attempt++){
            ensureCurrent();
            let answer;
            try{answer=await this.post(command);}
            catch{answer={error:'NETWORK'};}
            ensureCurrent();
            if(!['NETWORK','BUSY','VERIFY_PENDING','UNAVAILABLE','VERIFY_TIMEOUT'].includes(answer?.error)){
                return this.validate(answer);
            }
            if(writing){
                let state;
                try{state=await this.post({op:'receipt',protocol:1,id:command.id+'-read',args:{id:command.id}});}
                catch{/* Deduplicated retry below. */}
                ensureCurrent();
                if(state?.result)return this.validate(state);
                if(state?.error==='LOGIN_REQUIRED')throw Error(state.error);
            }
            if(attempt>=(op==='settle'?16:3))throw Error('NETWORK');
            await new Promise(resolve=>setTimeout(resolve,500*(1<<Math.min(attempt,3))));
        }
    }
}
