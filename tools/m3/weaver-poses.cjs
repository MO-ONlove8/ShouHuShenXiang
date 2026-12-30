// D363. Turn through the front drawing on the ground. In the air use the
// approved V2 takeoff, tucked and reaching drawings in the facing of travel.
// No camera motion or world-space arc is packed into the sprite.
const assert=require('node:assert/strict');
const path=require('node:path');
const {root,source,sharp}=require('./sources.cjs');
const {cut}=require('./cast.cjs');
const {hash}=require('./front-models.cjs');
const sourceHash='5150cc718d77e5d966a3f0ee31d402b0d920787fd9dedbdc6ebdf4bd205309a7';
// Crop, ground centre X, logical pixels per art pixel. Keep the tip of the
// stem. The leaf / eye spacing on the front model sets the native scale.
const views={
    front:[561,79,805,288,684,.194],
    turn: [12,13,559,472,301,.084],
    bend: [24,500,246,690,143,.217],
    load: [256,500,454,690,363,.217],
    push: [474,500,666,690,576,.222],
    rise: [684,500,882,690,785,.221],
    fly:  [900,500,1092,690,999,.222]
};
// Pose, fold at haunch (logical px), ear rotation, pitch around the chest,
// toe clearance. The last three columns articulate only the drawn pose.
const keys=[
    ['load',1.4,  6,0,0],['load',3.4, 11,0,0],
    ['turn',1.8,  7,0,0],['front',0,  0,0,0],
    ['turn',0,   -4,0,0],['bend', .4,-6,0,0],
    ['load',2.7, -5,0,0],['load',3.9, 1,0,0],
    ['push',0,   -8,-4,0],['rise',0,-13,-6,.7],
    ['rise',0,  -10,-5,1.5],['fly',0,-4,-3,2.2],
    ['fly',0,     3, 0,2.2],['fly',0,10,4,1.8],
    ['rise',0,   15, 7,1.2],['push',0,11,4,.5]
];
const blend=x=>{x=Math.max(0,Math.min(x,1));return x*x*(3-2*x)};
async function weaverRig(s){
    const file=source('weaver');
    assert.equal(hash(file),sourceHash,'Review weaver pose registration against changed artwork');
    const {data,info}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const density=(s.ch-4)/s.h,ss=4;
    const layers={};
    for(const [name,rect] of Object.entries(views)){
        const p=cut(data,info.width,rect.slice(0,5),'',false,'weaver');
        layers[name]={rgba:await p.image.raw().toBuffer(),w:p.width,h:p.height,mid:p.mid,scale:rect[5]};
    }
    return {
        registration:{file:path.relative(root,file).replaceAll('\\','/'),sha256:sourceHash,
            gait:'side-hop',views,keys,pivot:[s.ox,s.oy],groundFrames:8,airFrames:8},
        async bake(i){
            const [view,fold,ear,pitch,toes]=keys[i];
            const {rgba,w,h,mid,scale}=layers[view];
            const width=(s.cw-4)*ss,height=(s.ch-4)*ss;
            const pixels=Buffer.alloc(width*height*4);
            const angle=pitch*Math.PI/180,c=Math.cos(angle),sn=Math.sin(angle);
            // Inverse sample to preserve the entire ink contour. The chest
            // rotates on takeoff. On the ground keep the soles planted and
            // lower the head rigidly, absorbing the travel at the haunch.
            for(let y=0;y<height;y++)for(let x=0;x<width;x++){
                const u=(x+.5)/(ss*density)-s.ox,v=(y+.5)/(ss*density)-s.oy+toes;
                let a=c*u+sn*(v+12),b=-sn*u+c*(v+12)-12;
                b-=fold*blend((-b-1)/7);
                if(ear){
                    // Hinge of the long ear. Stop the weights before the eye,
                    // leaf and tail. The far end trails the push and rises on descent.
                    const ex=a+3,ey=b+20;
                    const k=-ear*Math.PI/180*blend(-ex/9)*blend((11-Math.abs(ey))/4);
                    a=-3+ex*Math.cos(k)-ey*Math.sin(k);
                    b=-20+ex*Math.sin(k)+ey*Math.cos(k);
                }
                const px=Math.floor(mid+a/scale),py=Math.floor(h+b/scale);
                if(px<0||py<0||px>=w||py>=h)continue;
                const p=(py*w+px)*4;
                if(rgba[p+3])pixels.writeUInt32LE(rgba.readUInt32LE(p),4*(y*width+x));
            }
            return sharp(pixels,{raw:{width,height,channels:4}}).resize(s.cw-4,s.ch-4,{fit:'fill'}).png().toBuffer();
        }
    };
}
module.exports={weaverRig};
