// Compile script-only changes against an already exported Creator 3.8.8 scene.
// The caller must verify the base export and reject any change outside this allow-list.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const files=['Battle.ts','PlayHud.ts','CombatCore.ts','Copy.ts'];
function update(editor,project,staged,changes){
 const ts=require(path.join(path.dirname(editor),'resources/resources/3d/engine/node_modules/typescript'));
 const pack=require('node:module').createRequire(path.resolve(__dirname,'../../production/qa/pace-2026-12-14/.candidate/.pack/package.json'));
 const esbuild=pack('esbuild');
 const entry=path.join(staged,'assets/main/index.js');
 let source=fs.readFileSync(entry,'utf8');
 for(const rel of changes){
    const name=path.basename(rel);
    assert(files.includes(name)&&rel==='assets/'+name,'Unsupported input '+rel);
    const prefix='chunks:///_virtual/'+name;
    const start=source.indexOf('System.register("'+prefix+'"');
    assert(start>=0,'Missing module '+name);
    const end=source.indexOf('\n\nSystem.register(',start);
    assert(end>start);
    const text=fs.readFileSync(path.join(project,rel),'utf8').replace(/from '(\.\/\w+)'/g,"from '$1.ts'");
    const result=ts.transpileModule(text,{fileName:name,moduleName:prefix,reportDiagnostics:true,
      compilerOptions:{module:ts.ModuleKind.System,target:ts.ScriptTarget.ES2017,removeComments:true}});
    assert.equal(result.diagnostics.length,0);
    const js=esbuild.transformSync(result.outputText,{minify:true,target:'es2017'}).code.trim();
    assert(js.startsWith('System.register("'+prefix+'"'),name);
    source=source.slice(0,start)+js+source.slice(end);
 }
 fs.writeFileSync(entry,source);
 return {typescript:ts.version,esbuild:esbuild.version};
}
module.exports=update;
