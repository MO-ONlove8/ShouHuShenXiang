// Visual/Feel · AC-489 · PNG evidence in production/art/m35-2026-12-18/stance.json
// Diagnostic only. Live animation review is a separate blocking check.
// Run after the bake: node tools/m3/stance-audit.cjs [--baseline]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {root,sharp}=require('./sources.cjs');
const masks=require('./foot-masks.cjs');
const {report:current}=require('./front-models.cjs');
const oldBuild=path.join(root,'production/technical/m32-2026-12-16/build');
const resources=path.join(root,'src/creator/assets/resources');
const json=name=>JSON.parse(fs.readFileSync(name,'utf8'));
const round=n=>Number(n.toFixed(3));
const median=v=>{const a=[...v].sort((a,b)=>a-b);return (a[(a.length-1)>>1]+a[a.length>>1])/2};
const span=v=>Math.max(...v)-Math.min(...v);
const maxDrift=1.5;

// Read a small band just below the metatarsals. The mask provides the
// approximate abscissa only. No animation curves or model Y positions are used.
function measure(image,rig,metadata,bank,start,foot,sole){
    const {cw,ch,h,oy,cols}=metadata,{data,info}=image;
    const center=Math.floor(cw/2+(sole[foot*2]-rig.axis)*rig.size[0]/3);
    const radius=Math.max(1,Math.round(.023*rig.size[0]/3));
    const step=bank.stride/bank.count;
    const world=[],spread=[];
    for(let i=0;i<=bank.count/2;i++){
        const k=start+(foot*bank.count/2+i)%bank.count;
        const offset=Math.floor(k/cols)*ch*info.width+k%cols*cw;
        const bottoms=[];
        for(let x=center-radius;x<=center+radius;x++){
            const alpha=y=>data[4*(offset+y*info.width+x)+3];
            for(let y=ch-2;y>0;y--){
                if(alpha(y)<128)continue;
                const edge=y+.5+(alpha(y)-127.5)/(alpha(y)-alpha(y+1));
                bottoms.push((edge-2)*h/(ch-4)-oy);
                break;
            }
        }
        assert.ok(bottoms.length>radius,'No central sole pixels in cell '+k);
        world.push(median(bottoms)+i*step);
        spread.push(span(bottoms));
    }
    return {center_column:center,radius_columns:radius,
        world_y:world.map(round),span:round(span(world)),
        max_column_spread:round(Math.max(...spread)),
        held_span_bound:round(span(world)+step)};
}
async function sample(baseline){
    const {atlases,rigs}=json(path.join(baseline?path.join(root,'production/art/m32-front-2026-12-16'):current,'registration.json'));
    const banks=baseline?json(path.join(current,'before.json')):require('../../src/creator/assets/FrontFrames.ts').frontFrames;
    const files=baseline?json(path.join(oldBuild,'web-mobile.json')).files:null;
    const strips=baseline?null:json(path.join(resources,'play_ui.json')).strips;
    const images={},observations={};
    for(const [key,atlas] of Object.entries(atlases)){
        const png=baseline?path.join(oldBuild,'web-mobile',files.find(f=>f.sha256===atlas.sha256).path):path.join(resources,key+'.png');
        const bytes=fs.readFileSync(png);
        assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),atlas.sha256,key+' stale atlas');
        images[key]=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
        assert.equal(images[key].info.width,atlas.width);
        assert.equal(images[key].info.height,atlas.height);
        if(strips)for(const [k,v] of Object.entries(strips[key]))assert.equal(atlas[k],v);
    }
    for(const [id,mask] of Object.entries(masks)){
        const bank=banks[id];
        for(const start of [bank.start,bank.alt].filter(Number.isInteger)){
            const key=id+(start===bank.start?'':'_alt');
            const sides=[0,1].map(i=>measure(images[bank.sheet],rigs[key],atlases[bank.sheet],bank,start,i,mask.sole));
            observations[key]={stride:bank.stride,frames:bank.count,left:sides[0],right:sides[1]};
        }
    }
    const contacts=Object.values(observations).flatMap(s=>[s.left,s.right]);
    assert.equal(contacts.length,40);
    const spans=contacts.map(c=>c.span);
    const summary={contacts:contacts.length,median_span:round(median(spans)),worst_span:Math.max(...spans),
        worst_held_span_bound:Math.max(...contacts.map(c=>c.held_span_bound)),
        above_diagnostic_threshold:spans.filter(v=>v>maxDrift).length};
    return {summary,atlas_sha256:Object.fromEntries(Object.entries(atlases).map(([k,s])=>[k,s.sha256])),observations};
}
async function run(){
    const before=await sample(true);
    console.log('M32',before.summary);
    if(process.argv.includes('--baseline')){assert.equal(before.summary.above_diagnostic_threshold,0,'Old atlas shows foot sliding');return}
    const after=await sample(false);
    console.log('M35',after.summary);
    const review=[];
    for(const [key,s] of Object.entries(after.observations)){
        for(const side of ['left','right']){
            const value=s[side];
            if(value.span>maxDrift||value.max_column_spread>2)review.push([key,side,value.span,value.max_column_spread]);
        }
    }
    console.log('Review: species, foot, span, column spread',review);
    const report={
        units:'Logical pixels at 1:1, straight advance towards the wall.',
        method:'Read lower alpha=0.5 contour in a narrow band at each sole. Median across columns, then add forward distance per phase. Left supports first half and right second half, including both contact endpoints. Y is relative to body origin at contact start.',
        limits:'Estimated vertical slip at frame boundaries only. Thin paws, adjacent gear, skirts and anti-aliasing can affect measurements. held_span_bound adds one frame of travel for a conservative bound between frames. Excludes turns, stagger, hop, floats, legacy bosses, scaling and real-time renderer jitter.',
        diagnostic_span_threshold:maxDrift,
        review_if_column_spread_above:2,review,before,after
    };
    fs.writeFileSync(path.join(current,'stance.json'),JSON.stringify(report,null,2)+'\n');
    assert.equal(after.summary.above_diagnostic_threshold,0,'Inspect the flagged contacts');
}
run().catch(e=>{console.error(e);process.exitCode=1});
