// Only copied to the disposable Creator project for a local-only export.
// No host discovery, login SDK or HTTP transport can run in this build.
export class Account {
    static configured():boolean { return false; }
    constructor(){ throw Error('LOCAL_ONLY_BUILD'); }
}

// Type-only shape of the unreachable online branch in LocalGame.
export interface Account {
    readonly revision:number;
    readonly platform:boolean;
    now():number;
    verifyIdentity():Promise<void>;
    login(interactive:boolean):Promise<any>;
    accept(value:unknown,login:boolean):void;
    send(op:string,args?:unknown):Promise<any>;
}
