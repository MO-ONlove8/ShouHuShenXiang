// Bake the V2 front plates offline. Rigid head/torso, two independent feet, and
// paired arms or wings. The weaver has a dedicated profile strip.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {root,sharp,enemies}=require('./sources.cjs');
const {sample,sizes,ids,report,hash}=require('./front-models.cjs');
const assets=path.join(root,'src/creator/assets'),res=path.join(assets,'resources');
const field={w:88,h:64,ox:44,oy:59,cw:136,ch:100};
const sheets={
 frontHome:{...field,cols:8},
 frontField:{...field,cols:14},
 frontLeaders:{w:174,h:124,ox:87,oy:114,cw:230,ch:165,cols:8}
};
// Each entry pins the spine, foot contact envelopes and free arm boundaries
// in the trimmed plate. Arm masks stop before the face and shoulder armor.
// Feet: left outside, inside, right inside, outside ; arms: inside L/R, top, bottom.
const joints={
 marcher:[.56,[.32,.548,.59,.85],[.355,.78,.60,.938]],
 runner:[.50,[.29,.479,.52,.71]],
 thrower:[.52,[.25,.502,.55,.87],[.29,.766,.625,.86]],
 charger:[.50,[.0,.359,.65,1]],
 striker:[.535,[.217,.491,.55,.858],[.322,.76,.335,.897]],
 tide_film:[.50,[.32,.46,.54,.69],[.185,.82,.57,.86]],
 frost_shell:[.50,[0,.323,.67,1]],
 flame_coat:[.50,[.205,.478,.54,.82],[.249,.75,.694,.885]],
 thunder_mark:[.50,[.164,.42,.58,.825]],
 wind_sail:[.50,[.33,.475,.54,.685],[.263,.737,.02,.648]],
 shifter:[.50,[.16,.47,.53,.842],[.211,.79,.58,.886]],
 shield:[.50,[.246,.445,.555,.756],[.196,.804,.15,.905]],
 stubborn:[.50,[.0,.383,.62,1]],
 steady:[.50,[.08,.45,.555,.913],[.217,.783,.45,.86]],
 recoil:[.405,[.048,.321,.492,.75],[.204,.61,.36,.745]],
 healer:[.50,[.14,.436,.56,.87],[.263,.74,.45,.90]],
 reviver:[.50,[.14,.447,.55,.856],[.242,.758,.46,.875]],
 raider:[.50,[0,.46,.54,1]],
 tide_thunder:[.50,[0,0,1,1],[.194,.806,.612,1]],
 siege:[.445,[.06,.359,.53,.85],[.235,.741,.51,.815]],
 magma_frost:[.50,[.0,.438,.562,1]]
};
const steps=16;
const smooth=(x,a,b)=>{const z=Math.min(1,Math.max(0,(x-a)/(b-a)));return z*z*(3-2*z);};
const groups={frontHome:[],frontField:[],frontLeaders:[]};
const height={...sizes,stubborn:44,raider:88,recoil:43,shield:47,wind_sail:40,healer:46};
const {masks,stride,bind,footstep}=require('./stride.cjs');
async function makeRig(model,s){
    const {id,width,height:H,spec}=model;
    const [axis,feet,arms]=joints[id],mask=masks[id];
    assert.ok(mask||spec.gait==='float'||spec.gait==='wing',id);
    const scale=Math.min(height[id]/H,(s.w/2-6)/(width*Math.max(axis,1-axis)));
    const density=(s.ch-4)/s.h;
    const w=Math.round(width*scale*density*3),h=Math.round(H*scale*density*3);
    // Bind the trimmed plate once. Faces, torsos, hands and shoes retain
    // their shapes. Only the narrow attachment bands blend adjacent bones.
    const raw=await sharp(model.body).resize(w,h,{fit:'fill'}).ensureAlpha().raw().toBuffer();
    const pixels=[];
    const wing=spec.gait==='wing'||id==='shield'||id==='healer'||id==='tide_thunder';
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const k=y*w+x;
        if(raw[k*4+3]<30)continue;
        const nx=(x+.5)/w,ny=(y+.5)/h;
        let side=nx<axis?0:1;
        const i=2*side;
        const legInside=side?nx-feet[i]:feet[i+1]-nx;
        const legOutside=side?feet[i+1]-nx:nx-feet[i];
        let foot=smooth(ny,spec.split-.108,spec.split+.104)
            *smooth(legInside,-.06,.043)*smooth(legOutside,-.067,.026);
        if(mask)[side,foot]=bind(mask,nx,ny);
        let arm=0;
        if(arms){
            const outer=nx>=axis?nx-arms[1]:arms[0]-nx;
            arm=smooth(outer,-.07,.086)*smooth(ny,arms[2]-.07,arms[2]+.08)*
                (arms[3]===1||mask?1:1-smooth(ny,arms[3]-.056,arms[3]+.068));
            if(id==='recoil'&&nx>=axis)arm*=1-smooth(nx,.635,.765);
            if(wing&&!mask)foot*=1-arm;
            else arm*=1-foot;
        }
        pixels.push({x,y,k,side,hand:nx<axis?0:1,foot,arm});
    }
    const W=(s.cw-4)*3,D=(s.ch-4)*3;
    const data=new Uint32Array(raw.buffer,raw.byteOffset,raw.length/4);
    const cx=axis*w,base=s.oy*density*3;
    const type=spec.gait;
    return {
        registration:{axis,feet:mask||feet,stride:stride[id],arms,chest:spec.chest,split:spec.split,gait:type,
            size:[w,h],density:density*3,origin:[cx,h],raw:[width,H],crop:spec.rect,
            file:model.sourceFile,sha256:model.sha256},
        async bake(i){
            const phase=i*Math.PI*2/steps,pend=Math.sin(phase),beat=Math.cos(phase);
            const float=type==='float'||type==='wing',quad=type==='quad';
            const t=i/steps;
            const bounce=float?(.045+.034*pend):
                (.003+(quad?.045:.035)*pend*pend-.015*Math.cos(phase*2-.38));
            const sway=float?.016*h*beat:-h*(quad?.023:.027)*pend;
            const X=W/2-cx+sway,Y=base-h-bounce*h;
            const canvas=new Uint32Array(W*D);
            function joint(ax,ay,rot,tx,ty){
                const s=Math.sin(rot),c=Math.cos(rot);
                return {c,s,x:ax-ax*c+ay*s+tx,y:ay-ay*c-ax*s+ty};
            }
            const roll=float?.012*beat:-.028*pend;
            const root=joint(cx,.61*h,roll,0,0);
            const legs=[],hands=[];
            for(let n=0;n<2;n++){
                const sign=n?1:-1,step=sign*pend;
                if(mask){
                    const f=footstep(id,n,t,h/(density*3)),ax=mask.sole[n*2]*w,ay=mask.sole[n*2+1]*h;
                    legs.push(joint(ax,ay,f.angle,f.dx*density*3-sway,f.dy*density*3+bounce*h));
                }else{
                    const px=(feet[2*n]+feet[2*n+1])*.5*w;
                    legs.push(joint(px,spec.split*h,step*.103,0,h*(-.014*step+sign*.012*beat)));
                }
                const angle=wing?sign*(id==='wind_sail'?.24:.115)*pend:roll+beat*.115;
                const swing=wing?0:sign*.031*beat;
                hands.push(arms?joint(arms[n]*w,spec.chest*h,angle,0,h*swing):root);
            }
            for(const {x,y,k,side,hand,foot,arm} of pixels){
                const l=legs[side],a=hands[hand],body=1-foot-arm;
                const c=root.c*body+foot*l.c+arm*a.c,sn=root.s*body+foot*l.s+arm*a.s;
                const u=Math.round(X+x*c-y*sn+body*root.x+foot*l.x+arm*a.x);
                const v=Math.round(Y+y*c+x*sn+body*root.y+foot*l.y+arm*a.y);
                if(u<0||v<0||u>=W-1||v>=D-1)throw Error('canvas overflow '+id+' '+i+' '+[u,v]);
                const j=v*W+u;
                canvas[j]=canvas[j+1]=canvas[j+W]=canvas[j+W+1]=data[k];
            }
            const frame=await sharp(Buffer.from(canvas.buffer),{raw:{width:W,height:D,channels:4}})
              .resize(s.cw-4,s.ch-4,{fit:'fill'}).png().toBuffer();
            return frame;
        }
    };
}
async function build(){
 fs.mkdirSync(report,{recursive:true});
 const frames={},manifest={source:'Project-owned V2 turnarounds and supplemental frontal trio',poses:steps,rigs:{},atlases:{}};
 for(const id of ids){
    const sheet=['marcher','runner','tide_film'].includes(id)?'frontHome':enemies[id].kind==='boss'?'frontLeaders':'frontField';
    const s=sheets[sheet],list=groups[sheet],row=frames[id]={sheet,start:list.length,count:steps,stride:stride[id]};
    for(const alt of [false,true]){
        if(alt&&!['magma_frost','shifter'].includes(id))continue;
        if(alt)row.alt=list.length;
        const rig=id==='weaver'?await require('./weaver-poses.cjs').weaverRig(s):await makeRig(await sample(id,alt),s);
        manifest.rigs[id+(alt?'_alt':'')]=rig.registration;
        for(let i=0;i<steps;i++){
            const input=await rig.bake(i),n=list.length;
            list.push({input,left:n%s.cols*s.cw+2,top:Math.floor(n/s.cols)*s.ch+2});
        }
    }
 }
 const file=path.join(res,'play_ui.json'),ui=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const [name,list] of Object.entries(groups)){
    const s=sheets[name];s.count=list.length;
    const width=s.cols*s.cw,height=Math.ceil(s.count/s.cols)*s.ch;
    assert.ok(width<=2048&&height<=2048);
    const png=path.join(res,name+'.png');
    await sharp({create:{width,height,channels:4,background:'#00000000'}}).composite(list)
       .png({palette:true,colours:256,dither:.1,effort:6}).toFile(png);
    ui.strips[name]=s;
    manifest.atlases[name]={...s,width,height,sha256:hash(png)};
    console.log(name,width,height,s.count,fs.statSync(png).size);
 }
 fs.writeFileSync(file,JSON.stringify(ui)+'\n');
 fs.writeFileSync(path.join(assets,'FrontFrames.ts'),[
    '// Generated by tools/m3/front.cjs. Bulwark and Tempest already have front-facing animation.',
    'export type Front={sheet:string;start:number;count:number;stride:number;alt?:number};',
    'export const frontFrames:Record<string,Front>={',
    ...Object.entries(frames).map(([id,f])=>'    '+id+':'+JSON.stringify(f)+','),'};',''].join('\n'));
 fs.writeFileSync(path.join(report,'registration.json'),JSON.stringify(manifest,null,2)+'\n');
}
build().catch(e=>{console.error(e);process.exitCode=1});
