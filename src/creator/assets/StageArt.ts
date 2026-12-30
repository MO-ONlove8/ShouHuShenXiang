import { portraits } from './EnemyFrames';
import { Node, Sprite, UITransform, Rect, Size, Vec2, SpriteFrame, Texture2D, Color, assetManager, AssetManager, resources, JsonAsset, AudioClip } from 'cc';
import type { Bank } from './VoiceBudget';
import type { Strip } from './Rehearsal';

export function layer(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    return node;
}
// M4-08 export packing preserves logical dimensions and the untrimmed animation pivot.
interface PackedStrip extends Strip {
    packed?:{width:number;height:number;rects:[number,number,number,number,number,number][]};
}
interface Sheet extends PackedStrip { frames: SpriteFrame[] }
interface Atlas {
    strips:Record<string,PackedStrip>;
    icons:Record<string,number[]>;
    miniatures?:Record<string,[number,number,number,number][]>;
    homeStrips?:string[];
    foeStrips?:string[];
    laterStrips?:string[];
}
type Host = {__loadArena?:(ok:()=>void,fail:(reason:unknown)=>void,name:string)=>void};
declare const tt:unknown;
type Resource = Texture2D | JsonAsset | AudioClip;
const arenaTimeoutMs=30000;
const reelTextures=['reel_strokes','reel_special','trio_vfx','tide_vfx','surge_vfx','offer_atlas'];

/** Scene-local references. No mutation of imported frames. */
export class StageArt {
    readonly sheets: Record<string, Sheet> = {};
    private held: Resource[] = [];
    private closed = false;
    private atlas!:Atlas;
    private bundle:AssetManager.Bundle=resources;
    private mounted=new Set<string>();
    private packs=new Map<string,Promise<void>>();
    private pending=new Set<()=>void>();
    private laterReady=false;
    // Stage one uses only the common enemies, the Bulwark and the Tempest.
    needsLater(stage:number):boolean {return stage>1&&!!this.atlas?.laterStrips&&!this.laterReady;}
    get deferred():boolean {return !!this.atlas.homeStrips;}
    // Only the first callback may retain a resource. A late reply cannot touch a retry's timer.
    private request<T>(deadlineLabel:string|undefined,
        begin:(ok:(value:T)=>void,fail:(reason:unknown)=>void)=>void,retain?:(value:T)=>void,timeoutMs=arenaTimeoutMs):Promise<T>{
        return new Promise<T>((resolve,reject)=>{
            if(this.closed)return reject(Error('Scene closed'));
            const finish=()=>{
                if(!this.pending.delete(cancel))return false;
                if(timer!==undefined)clearTimeout(timer);
                return true;
            };
            const fail=(error:unknown)=>{if(finish())reject(error);};
            const cancel=()=>fail(Error('Scene closed'));
            const timer=deadlineLabel===undefined?undefined:
                setTimeout(()=>fail(Error(deadlineLabel+' timeout')),timeoutMs);
            this.pending.add(cancel);
            const ok=(value:T)=>{
                if(!finish())return;
                try{retain?.(value);resolve(value);}catch(error){reject(error);}
            };
            try{begin(ok,fail);}catch(error){fail(error);}
        });
    }
    private load<T extends Resource>(path: string, kind: new()=>T, from=this.bundle, timed=false): Promise<T> {
        return this.request<T>(timed?path:undefined,(ok,fail)=>{
            from.load(path,kind,(err,asset)=>err?fail(err):ok(asset));
        },asset=>{
            asset.addRef();
            this.held.push(asset);
        });
    }
    async open(withTitle=false): Promise<void> {
        const data=await this.load('play_ui', JsonAsset);
        if(this.closed)throw Error('Scene closed');
        this.atlas=data.json as Atlas;
        const names=this.atlas.homeStrips??[...Object.keys(this.atlas.strips),...reelTextures,'valley','valley1','valley2','valley3','valley4'];
        await Promise.all([
            this.images([...names,'play_ui','home','home1','home2','home3','home4']),
            withTitle&&typeof tt==='undefined'?this.loadTitle():undefined,
        ]);
    }
    // Web and WeChat use the optional title illustration.
    // Retain it independently so a single tap can return its texture memory to Creator.
    private async loadTitle():Promise<void>{
        try{
            await this.request<Texture2D>('title',(ok,fail)=>{
                resources.load('title/texture',Texture2D,(err,texture)=>err?fail(err):ok(texture));
            },texture=>{
                const w=texture.width,h=texture.height;
                if(!w||!h)throw Error('Invalid title image');
                const edges=[0,Math.round(h*.036),Math.round(h*.84),h];
                for(const [i,name] of ['titleSky','title','titleFloor'].entries()){
                    const ch=edges[i+1]-edges[i],frame=new SpriteFrame();
                    frame.reset({texture,rect:new Rect(0,edges[i],w,ch)});
                    frame.packable=false;
                    this.sheets[name]={w,h:ch,cw:w,ch,ox:0,oy:0,cols:1,count:1,frames:[frame]};
                }
                texture.addRef();
            },3000);
        }catch(error){
            if(!this.closed)console.warn('Title unavailable, opening lobby',error);
        }
    }
    releaseTitle():void{
        const page=this.sheets.title;
        if(!page)return;
        const texture=page.frames[0].texture;
        for(const name of ['titleSky','title','titleFloor']){
            this.sheets[name].frames[0].destroy();
            delete this.sheets[name];
        }
        texture.decRef();
    }
    // The raw Creator export has a local bundle. Packaged wx/tt must mount it first.
    async openArena(stage=1):Promise<void>{
        const foes=this.atlas.foeStrips??[];
        const later=this.atlas.laterStrips??[];
        const arena=Object.keys(this.atlas.strips).filter(key=>!foes.includes(key)&&!later.includes(key));
        const backgrounds=['valley1','valley2','valley3','valley4'];
        const tasks=[this.preparePack('arena',[...arena,...reelTextures,'valley',...(later.length?[]:backgrounds)])];
        if(foes.length)tasks.push(this.preparePack('foes',foes));
        const extra=this.needsLater(stage);
        if(extra)tasks.push(this.preparePack('chapters',[...later,...backgrounds]));
        await Promise.all(tasks);
        if(extra&&!this.closed)this.laterReady=true;
    }
    // A failed sibling may be retried while another download is still in flight.
    private preparePack(name:string,images:string[]):Promise<void>{
        const pending=this.packs.get(name);
        if(pending)return pending;
        const job=this.openPack(name,images).catch(error=>{this.packs.delete(name);throw error;});
        this.packs.set(name,job);
        return job;
    }
    private async openPack(name:string,images:string[]):Promise<void>{
        const mount=(globalThis as Host).__loadArena;
        if(mount&&!this.mounted.has(name)){
            await this.request<void>(name+' download',(ok,fail)=>mount(ok,fail,name));
            if(this.closed)return;
            this.mounted.add(name);
        }
        if(this.closed)return;
        const bundle=await this.request<AssetManager.Bundle>(name+' bundle',(ok,fail)=>
            assetManager.loadBundle(name,(err,pack)=>err?fail(err):ok(pack)));
        if(this.closed)return;
        if(name==='arena')this.bundle=bundle;
        await this.images(images,bundle);
    }
    // Packed from the approved film by tools/m5/reel-strokes.cjs and reel-special.cjs.
    // Keep pivots on the contact point even when a bolt or trail is stretched.
    private reel(name:string,texture:Texture2D):void{
        const cut=(id:string,top:number,cw:number,ch:number,cols:number,count:number,
            w:number,h:number,ox:number,oy:number,start=0,left=0,slice=-1)=>{
            const frames:SpriteFrame[]=[];
            for(let i=start;i<start+count;i++){
                const f=new SpriteFrame();
                const x=slice<0?2:15+slice*97;
                f.reset({texture,rect:new Rect(left+i%cols*cw+x,top+Math.floor(i/cols)*ch+2,slice<0?cw-4:98,ch-4)});
                f.packable=false;frames.push(f);
            }
            this.sheets[(name==='offer_atlas'?'offer_':'reel_')+id]={w,h,cw,ch,ox,oy,cols,count,frames};
        };
        if(name==='offer_atlas'){
            const tile=(key:string,x:number,y:number,w:number,h:number)=>cut(key,y,2*w+4,2*h+4,1,1,w,h,w/2,h/2,0,x);
            cut('bg',0,724,1444,1,1,390,780,195,390);
            ['wind','water','fire','thunder','ice','team','back'].forEach((key,i)=>
                tile(key,724+i%3*244,Math.floor(i/3)*468,120,232));
            tile('no',968,936,160,40);tile('yes',968,1020,160,40);
            tile('check',968,1104,32,32);tile('star',1036,1104,26,26);tile('shine',1300,936,54,206);
        }else if(name==='tide_vfx'){
            cut('focus',0,192,224,8,16,156,184,78,143);
            cut('gust',448,216,176,7,14,152,124,76,28);
            cut('burst',800,192,168,8,16,164,144,82,79);
            cut('bless',1136,64,72,1,1,14,16,7,8);
        }else if(name==='surge_vfx'){
            cut('surge_back',0,256,256,8,24,152,158,76,121);
            cut('surge_front',768,256,256,8,24,152,158,76,56);
        }else if(name==='trio_vfx'){
            cut('wind',0,256,244,8,16,228,216,114,164);
            cut('tide',488,256,186,8,16,250,181,125,125);
            cut('claw',860,168,144,12,12,142,121,71,63);
            cut('phoenix',1004,256,264,8,16,244,251,122,77);
            cut('orb',1532,168,164,12,12,141,138,70.5,46);
            cut('frost',1696,256,176,8,16,212,145,106,89);
        }else if(name==='reel_strokes'){
            ['wind','water','fire','thunder','ice'].forEach((key,i)=>{
                cut('hand_'+key,0,128,128,16,14,74,74,37,37,i*14);
                cut('hit_'+key,0,128,128,16,10,74,74,37,37,70+i*10);
            });
            ['wind','water','fire','ice'].forEach((key,i)=>{
                cut('head_'+key,0,128,128,16,6,74,74,37,37,120+i*6);
                for(let j=0;j<3;j++)cut(['tail_','ribbon_','trail_'][j]+key,
                    1152+i*76,340,76,6,6,53,19.5,52.5,9.75,0,0,j);
            });
            cut('arc',1456,160,384,12,12,84,206,42,203);
            cut('leader',1840,88,88,8,8,44,44,22,22);
            cut('contact',1840,132,132,10,10,68,68,34,34,0,704);
        }else{
            cut('bolt',0,168,320,12,36,286,358,143,325);
            cut('storm',960,256,164,8,24,390,248,195,169);
            cut('dragon',1452,256,420,8,12,308,510,154,103);
            cut('charge',2292,204,204,10,10,200,200,100,100);
        }
        // An empty owner entry lets bundle retry skip this texture, without double-destroying frames.
        this.sheets[name]={w:1,h:1,ox:0,oy:0,cw:1,ch:1,cols:1,count:0,frames:[]};
    }
    private async images(names:string[],from=this.bundle):Promise<void>{
        const data=this.atlas;
        // Drain all outstanding loads before retrying. Reuse completed sheets.
        let failure:unknown;
        await Promise.all(names.filter(key=>!this.sheets[key]).map(async name=>{
            const texture=await this.load(name+'/texture', Texture2D,from,from!==resources).catch(e=>{failure=e;});
            if(!texture||this.closed)return;
            if(reelTextures.includes(name)){this.reel(name,texture);return;}
            const info=data.strips[name];
            const strip: Sheet = info ? {...info,frames:[]} : {
                w:390,h:844,ox:0,oy:0,
                cw:texture.width,ch:texture.height,cols:1,count:1,frames:[],
            };
            const pad=info?2:0;
            for (let i=0;i<strip.count;i++){
                const f=new SpriteFrame();
                if(strip.packed){
                    const {width,height,rects}=strip.packed;
                    const [x,y,w,h,left,top]=rects[i];
                    f.reset({texture,rect:new Rect(x,y,w,h),originalSize:new Size(width,height),
                        offset:new Vec2(left+(w-width)/2,(height-h)/2-top)});
                }else f.reset({texture, rect:new Rect((i%strip.cols)*strip.cw+pad,
                    Math.floor(i/strip.cols)*strip.ch+pad,strip.cw-2*pad,strip.ch-2*pad)});
                f.packable=false;
                strip.frames.push(f);
            }
            this.sheets[name]=strip;
            if(name==='castGuide')portraits.forEach((id,i)=>{
                this.sheets['guide_'+id]={...strip,count:1,frames:[strip.frames[i]]};
            });
            if(name==='play_ui'){
                for(const key in data.icons){
                    const [x,y,cw,ch,w,h]=data.icons[key];
                    const frame=new SpriteFrame();
                    frame.reset({texture,rect:new Rect(x,y,cw,ch)});
                    frame.packable=false;
                    this.sheets[key]={...strip,w,h,ox:w/2,oy:h/2,frames:[frame]};
                }
                for(const [god,rects] of Object.entries(data.miniatures??{})){
                    const frames=rects.map(([x,y,w,h])=>{
                        const frame=new SpriteFrame();
                        frame.reset({texture,rect:new Rect(x,y,w,h)});
                        frame.packable=false;
                        return frame;
                    });
                    this.sheets['mini_'+god]={w:48,h:46,ox:24,oy:23,cw:96,ch:92,cols:1,count:frames.length,frames};
                }
            }
        }));
        if(failure)throw failure;
    }
    async bank():Promise<Bank>{return (await this.load('audio_bank',JsonAsset)).json as Bank;}
    sound(path='soundtrack'):Promise<AudioClip>{return this.load(path,AudioClip);}
    dispose(): void {
        this.closed=true;
        this.pending.forEach(cancel=>cancel());
        this.releaseTitle();
        for (const key of Object.keys(this.sheets)) {
            if(!key.startsWith('guide_'))for (const f of this.sheets[key].frames) f.destroy();
            delete this.sheets[key];
        }
        for (const a of this.held) a.decRef();
        this.held.length=0;
    }
}

/** One reusable quad per visible actor, projectile or effect. Origin is top left. */
export class Piece {
    readonly node:Node;
    readonly sprite:Sprite;
    private transform:UITransform;
    private sheet?:Sheet;
    private tint=new Color(255,255,255,255);
    constructor(parent:Node, private art:StageArt, name:string) {
        this.node=layer(parent,name);
        this.transform=this.node.addComponent(UITransform);
        this.sprite=this.node.addComponent(Sprite);
        this.sprite.sizeMode=Sprite.SizeMode.CUSTOM;
        this.node.active=false;
    }
    // D353. Muting only the character keeps tier icons and the drop target legible.
    dim(value:boolean):void {
        this.sprite.color=value?new Color(178,187,194,216):this.tint;
    }
    hide(): void { if(this.node.active)this.node.active=false; }
    put(key:string, frame:number, x:number, y:number, sx=1, sy=1, angle=0, alpha=1, cold=false, tone=0xffffff): void {
        const sheet=this.art.sheets[key];
        if (this.sheet!==sheet) {
            this.sheet=sheet;
            this.sprite.trim=!sheet.packed;
            this.transform.setAnchorPoint(sheet.ox/sheet.w,1-sheet.oy/sheet.h);
            this.transform.setContentSize(sheet.w,sheet.h);
        }
        const f=sheet.frames[Math.min(sheet.count-1,Math.max(0,Math.floor(frame)))];
        if(this.sprite.spriteFrame!==f)this.sprite.spriteFrame=f;
        this.node.setPosition(x,-y,0);
        this.node.setScale(sx,sy,1);
        if(this.node.angle!==angle)this.node.angle=angle;
        const a=Math.round(255*Math.min(1,Math.max(0,alpha)));
        const red=cold?138:tone>>>16,green=cold?228:(tone>>>8)&255,blue=cold?255:tone&255;
        if(a!==this.tint.a||red!==this.tint.r||green!==this.tint.g||blue!==this.tint.b){
            this.tint.set(red,green,blue,a);
            this.sprite.color=this.tint;
        }
        if(!this.node.active)this.node.active=true;
    }
}
