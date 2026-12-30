// M33. Bind the foot contours from the front plates independently of the
// shoulders. Logical distances below are the lengths of TWO successive steps.
const masks=require('./foot-masks.cjs');
const stride={marcher:11,runner:14,thrower:11,charger:12,striker:11,weaver:13,
    tide_film:17,frost_shell:10,flame_coat:11,thunder_mark:11,wind_sail:17,shifter:10,
    shield:9,stubborn:11,steady:11,recoil:12,healer:9,reviver:9,raider:18,tide_thunder:23,
    siege:14,magma_frost:15};
const smooth=u=>{const t=Math.max(0,Math.min(1,u));return t*t*(3-2*t)};
// Signed distance to hand-traced polygons, with feathering at the joint.
function distance(x,y,points){
    let inside=false,best=1;
    for(let j=points.length-2,i=0;i<points.length;j=i,i+=2){
        const a=points[i],b=points[i+1],dx=points[j]-a,dy=points[j+1]-b;
        if((b>y)!==(points[j+1]>y)&&x<a+dx*(y-b)/dy)inside=!inside;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
        best=Math.min(best,(x-a-t*dx)**2+(y-b-t*dy)**2);
    }
    return (inside?1:-1)*Math.sqrt(best);
}
function bind(mask,x,y){
    if(y<mask.hip-.04)return [0,0];
    const a=distance(x,y,mask.left),b=distance(x,y,mask.right);
    const foot=a>b?0:1;
    const shin=smooth((y-mask.hip+.04)/((mask.sole[foot*2+1]-mask.hip)*.78));
    const width=mask.kind==='quad'?.058:.043;
    return [foot,shin*smooth((Math.max(a,b)+width)/width)];
}
// A support foot travels backwards relative to the pelvis by exactly the
// distance travelled on screen. The returning foot bends, clears and plants.
function footstep(id,side,t,h){
    const mask=masks[id],s=side?1:-1;
    const travel=stride[id],v=(t+side*.5)%1;
    if(v<=.5)return {dx:0,dy:travel*(.25-v),angle:0};
    const u=v*2-1,up=Math.sin(u*Math.PI),quad=mask.kind==='quad';
    const lift=Math.min(h*(quad?.102:.084),travel*.42);
    return {dx:s*h*(quad?.031:.021)*up,
        dy:travel*(smooth(u)*.5-.25)-lift*up*(1-.23*Math.cos(u*Math.PI)),
        angle:s*(quad?.1:.135)*up};
}
module.exports={masks,stride,bind,footstep};
