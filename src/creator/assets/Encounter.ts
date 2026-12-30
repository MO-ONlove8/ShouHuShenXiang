/** M3 首遇教学。按 design/requirements.md 的登场顺序，以本局实际出现的种类为准。 */
const TIP_SECONDS=4;
const VERSION=1;
type Store={
    getItem(key:string):string|null;
    setItem(key:string,value:string):void;
    readonly length?:number;
    key?(index:number):string|null;
};

export class Encounter {
    private readonly storage:Store;
    private profile?:string;
    private run?:string;
    private writable=false;
    private readonly taught=new Set<string>();
    private readonly observed=new Set<string>();
    private pending:string[]=[];
    private visible=false;
    private lastTime=0;
    private elapsed=0;
    readonly list:string[]=[];

    constructor(storage:Store){this.storage=storage;}
    get current():string{return this.visible&&this.pending.length?this.pending[0]:'';}
    get focus():string{return this.current||this.list[this.list.length-1]||'';}

    update(runId:string,ids:string[],now:number,canShow:boolean,profileKey:string):void{
        if(profileKey!==this.profile){
            this.profile=profileKey;
            this.writable=!!profileKey;
            this.taught.clear();
            this.sync(false);
            this.run=undefined;
        }
        if(runId!==this.run){
            this.run=runId;
            this.observed.clear();
            this.list.length=this.pending.length=0;
            this.elapsed=0;
            this.visible=false;
        }
        // 只累计相邻两次都可见的战斗时间。新提示不继承上一条的超时量。
        if(canShow&&this.current&&now>this.lastTime){
            this.elapsed+=now-this.lastTime;
            if(this.elapsed>=TIP_SECONDS)this.read(this.current);
        }
        this.lastTime=now;
        this.visible=canShow;
        for(const id of ids){
            if(!id||this.observed.has(id))continue;
            this.observed.add(id);
            this.list.push(id);
            if(!this.taught.has(id))this.pending.push(id);
        }
    }

    /** 看完提示或主动翻到对应图鉴页。翻看队尾不会重置当前提示。 */
    read(id:string):void{
        if(!this.pending.includes(id))return;
        this.taught.add(id);
        this.sync(true);
        if(this.taught.has(this.pending[0]))this.elapsed=0;
        this.pending=this.pending.filter(type=>!this.taught.has(type));
    }

    // 首遇只作本机偏好记录。写前合并其他窗口的已读项，异常时保留原档。
    private sync(save:boolean):void{
        if(!this.writable)return;
        try{
            const key='tide.encounters.v'+VERSION+'.'+this.profile;
            const raw=this.storage.getItem(key);
            if(raw===''){
                // 小游戏宿主可能用空串表示缺键。已有空串则视为坏档。
                const {length}=this.storage;
                if(!this.storage.key||length===undefined)throw Error('ambiguous');
                for(let i=0;i<length;i++)if(this.storage.key(i)===key)throw Error('empty');
            }else if(raw!=null){
                const record=JSON.parse(raw);
                if(record?.version!==VERSION||!Array.isArray(record.seen)||
                    !record.seen.every((id:unknown)=>typeof id==='string'&&id.trim()))throw Error('invalid');
                for(const id of record.seen)this.taught.add(id);
            }
            if(save){
                const next=JSON.stringify({version:VERSION,seen:Array.from(this.taught)});
                this.storage.setItem(key,next);
                if(this.storage.getItem(key)!==next)throw Error('write');
            }
        }catch{
            this.writable=false;
            console.warn('[Encounter] Local guide storage unavailable. Using memory only.');
        }
    }
}
