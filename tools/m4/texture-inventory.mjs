// Node 24: node tools/m4/texture-inventory.mjs [--check]
// M4-07 static resource accounting only. No runtime texture or process measurements.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const check=process.argv.includes('--check');
assert.deepEqual(process.argv.slice(2),check?['--check']:[]);
const root=path.resolve(import.meta.dirname,'../..');
const output=path.join(root,'production/qa/evidence/m407-2026-12-19/textures.json');
const source='src/creator/assets/resources';
const groups={resources:28,arena:26,foes:11};
const targets=['wechatgame','bytedance-mini-game'];
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=b=>JSON.stringify(b,null,2)+'\n';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const sum=(rows,key)=>rows.reduce((n,row)=>n+row[key],0);
const mib=n=>Number((n/1048576).toFixed(6));

// The shipped images are PNG or JPEG with baseline/progressive Huffman coding.
// Read the stored raster dimensions, without allocating any decoded pixel buffers.
function dimensions(b,ext){
    if(ext==='.png'){
        assert.equal(b.subarray(0,16).toString('hex'),'89504e470d0a1a0a0000000d49484452');
        return [b.readUInt32BE(16),b.readUInt32BE(20)];
    }
    assert.equal(ext,'.jpg');
    assert.equal(b.readUInt16BE(0),0xffd8);
    for(let i=2;i+4<=b.length;){
        assert.equal(b[i],0xff);
        if(b[i+1]===0xff){i++;continue;}
        const tag=b[i+1],length=b.readUInt16BE(i+2);
        assert.ok(tag!==0xda&&tag!==0xd9&&length>=2&&i+2+length<=b.length,'Invalid JPEG header');
        if(tag===0xc0||tag===0xc2){
            assert.ok(length>=8);
            return [b.readUInt16BE(i+7),b.readUInt16BE(i+5)];
        }
        i+=length+2;
    }
    assert.fail('Missing JPEG dimensions');
}

const originals=new Map();
for(const name of fs.readdirSync(path.join(root,source)).sort().filter(n=>/\.(png|jpg)$/.test(n))){
    const file=path.join(root,source,name),b=fs.readFileSync(file),sha=hash(b);
    assert.ok(!originals.has(sha),'Duplicate source: '+name);
    originals.set(sha,{name,uuid:read(file+'.meta').uuid});
}

// Match tools/m2/subpackages.mjs inventory order and serialization for the package digest.
function inventory(dir,prefix=''){
    assert.ok(!fs.lstatSync(dir).isSymbolicLink());
    return fs.readdirSync(dir).sort().flatMap(name=>{
        const file=path.join(dir,name),info=fs.lstatSync(file);
        if(info.isDirectory())return inventory(file,prefix+name+'/');
        assert.ok(info.isFile(),file);
        return [{path:prefix+name,bytes:info.size,sha256:hash(fs.readFileSync(file))}];
    });
}
function inspect(version,target){
    const folder='production/technical/'+version+'-2026-12-19/packages';
    const dir=path.join(root,folder,target);
    const manifest=read(path.join(root,folder,'report.json')).targets.find(row=>row.target===target);
    const files=inventory(dir),images=[],seen=new Set();
    assert.equal(hash(json(files)),manifest.sha256,version+' '+target+' inventory drift');
    const size=prefix=>sum(files.filter(f=>f.path.startsWith(prefix)),'bytes');
    for(const [group,count] of Object.entries(groups)){
        const base='assets/'+group+'/';
        const config=read(path.join(dir,base,'config.json'));
        const expected=Object.values(config.paths).map(p=>p[0]).filter(n=>n.endsWith('/texture'));
        assert.equal(expected.length,count,group);
        const textures=[];
        for(const f of files.filter(f=>f.path.startsWith(base+'native/'))){
            const ext=path.extname(f.path);
            if(group==='arena'&&ext==='.mp3')continue;
            const original=originals.get(f.sha256);
            assert.ok(original,'No matching original: '+f.path);
            assert.equal(path.basename(f.path,ext),original.uuid);
            assert.equal(ext,path.extname(original.name));
            assert.ok(!seen.has(f.sha256),'Repeated native image: '+original.name);
            seen.add(f.sha256);
            const [width,height]=dimensions(fs.readFileSync(path.join(dir,f.path)),ext);
            assert.ok(width>0&&height>0&&Number.isSafeInteger(width*height*4));
            textures.push(path.basename(original.name,ext)+'/texture');
            images.push({group,name:original.name,...f,width,height,rgba8_bytes:width*height*4});
        }
        assert.deepEqual(textures.sort(),expected.sort(),group+' resource table');
    }
    assert.equal(images.length,65);
    const home=size('assets/resources/'),arena=size('assets/arena/'),foes=size('assets/foes/');
    const total=size(''),main=total-home-arena-foes;
    const sizes={mainBytes:main,totalBytes:total,startupSubpackageBytes:home,arenaBytes:arena,
        foesBytes:foes,coldStartBytes:main+home,battleBytes:arena+foes};
    for(const [key,value] of Object.entries(sizes))assert.equal(value,manifest[key],key);
    return {images,summary:{folder,target,sha256:manifest.sha256,file_count:files.length,
        main_bytes:main,total_bytes:total,home_bytes:home,arena_bytes:arena,foes_bytes:foes,
        startup_bytes:main+home,battle_bytes:arena+foes}};
}

let images;
const comparisons=targets.map(target=>{
    const old=inspect('m404',target),current=inspect('m406',target);
    images??=current.images;
    // Only report a shared table if both versions on BOTH platforms are identical.
    assert.deepEqual(current.images,images);
    assert.deepEqual(old.images,images);
    return {target,m404:old.summary,m406:current.summary,
        main_delta_bytes:current.summary.main_bytes-old.summary.main_bytes,
        total_delta_bytes:current.summary.total_bytes-old.summary.total_bytes};
});
function summarize(rows){
    const largestFile=Math.max(...rows.map(f=>f.bytes));
    const largestRaster=Math.max(...rows.map(f=>f.rgba8_bytes));
    const bytes=sum(rows,'rgba8_bytes');
    return {count:rows.length,file_bytes:sum(rows,'bytes'),rgba8_bytes:bytes,rgba8_mib:mib(bytes),
        largest_file:rows.filter(f=>f.bytes===largestFile).map(f=>f.name),largest_file_bytes:largestFile,
        largest_rgba8:rows.filter(f=>f.rgba8_bytes===largestRaster).map(f=>f.name),largest_rgba8_bytes:largestRaster};
}
const backgrounds=images.filter(f=>/^(home|valley)[1-4]?\.jpg$/.test(f.name));
assert.equal(backgrounds.length,10);
assert.ok(backgrounds.every(f=>f.width===780&&f.height===1688));
const report={
    scope:'Local files only. One RGBA8 base level per distinct image, width × height × 4 bytes. No mipmaps, copies, padding, audio, GPU buffers or driver overhead. Not measured residency.',
    source,comparisons,total:summarize(images),
    groups:Object.fromEntries(Object.keys(groups).map(g=>[g,summarize(images.filter(f=>f.group===g))])),
    backgrounds:{...summarize(backgrounds),names:backgrounds.map(f=>f.name),
        hypothetical_eight_backgrounds_mib:mib(backgrounds[0].rgba8_bytes*8)},
    images
};
if(check)assert.equal(fs.readFileSync(output,'utf8'),json(report),'Rerun inventory and review differences');
else{
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(output,json(report));
}
console.log('PASS',check?'verified':'generated',targets.length,'platforms, 2 versions each',report.total);
