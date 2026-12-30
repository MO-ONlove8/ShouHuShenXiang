// A controlled, offline-only scene copy and the corresponding build-time source.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const hash=buf=>require('node:crypto').createHash('sha256').update(buf).digest('hex');
const {build,root}=require('./cpu.cjs'), {output:base,dir:old}=require('../m507-local.cjs');
const dir=path.join(root,'production/technical/m506-dense');
const output=path.join(root,'production/local/m506-dense/wechatgame');
const file='assets/main/index.js',title='守护神像-密集战斗优化版.html';
function pin(p,value){
  fs.mkdirSync(path.dirname(p),{recursive:true});
  if(!fs.existsSync(p))fs.writeFileSync(p,value,{flag:'wx'});
  assert.ok(fs.readFileSync(p).equals(Buffer.from(value)),p+' changed, retain existing copy');
}
function list(d){
 return fs.readdirSync(d,{recursive:true}).filter(x=>{
   const s=fs.lstatSync(path.join(d,x));assert.ok(s.isFile()||s.isDirectory());return s.isFile();
 }).map(x=>x.replaceAll('\\','/')).sort();
}
async function main(){
 const raw=fs.readFileSync(path.join(base,file),'utf8');
 assert.equal(hash(raw),'e26e661f9883422240d0c3a8b588c3a627242904d8139180884ffac00342ff00');
 const scene=require('./projection.cjs').localScene(raw);
 new vm.Script(scene);
 const prev=require(path.join(old,'local-build.json')),delta=Buffer.byteLength(scene)-Buffer.byteLength(raw);
 assert.ok(delta>0&&delta<prev.remaining);
 const {ts}=await build(true);
 const baseline=await import('../../../src/creator/assets/CombatCore.ts');
 const original=fs.readFileSync(path.join(root,'production/technical/m506wx-2026-12-20/before/CombatCore.ts'));
 const names=list(base);assert.equal(names.length,330);
 if(!fs.existsSync(output)){
   for(const f of names)pin(path.join(output,f),f===file?scene:fs.readFileSync(path.join(base,f)));
 }
 assert.deepEqual(list(output),names);
 for(const f of names)assert.ok(fs.readFileSync(path.join(output,f)).equals(f===file?Buffer.from(scene):fs.readFileSync(path.join(base,f))),f);
 pin(path.join(dir,'overlay/CombatCore.ts'),ts);
 const html=fs.readFileSync(path.join(old,'守护神像-本地体验.html'),'utf8'),needle=Buffer.from(raw).toString('base64');
 const i=html.indexOf(needle);assert.ok(i>0&&html.lastIndexOf(needle)===i);
 const demo=html.slice(0,i)+Buffer.from(scene).toString('base64')+html.slice(i+needle.length);
 pin(path.join(dir,title),demo);
 const result={files:names.length,changed:file,base:hash(raw),sha256:hash(scene),html:hash(demo),rules:baseline.rulesVersion,
   sourceBefore:hash(original),sourceAfter:hash(ts),delta,bytes:prev.bytes+delta,main:prev.main+delta,remaining:prev.remaining-delta};
 pin(path.join(dir,'local-build.json'),JSON.stringify(result,null,2)+'\n');
 console.log(result);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={output,dir,title};
