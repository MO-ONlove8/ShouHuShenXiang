// PROTOTYPE - NOT FOR PRODUCTION
// Node 24 + esbuild 0.21.4 (build time only). Keep the browser's native Worker
// and bundle the same entry points and seven local tables without a preview server.
const {buildSync} = require('esbuild');
const {readFileSync,writeFileSync,mkdirSync} = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = file => readFileSync(path.join(__dirname,file),'utf8');
function bundle(entry, contents) {
  return buildSync({
    stdin: {contents,resolveDir:path.dirname(path.resolve(__dirname,entry)),sourcefile:entry},
    bundle:true,format:'esm',platform:'browser',target:'es2022',write:false,charset:'utf8'
  }).outputFiles[0].text;
}
const workerSource=read('adapter/worker.mjs');
const tables = Object.fromEntries([...workerSource.matchAll(/\w+: '([a-z_]+)'/g)]
  .filter(match => match.index < workerSource.indexOf('let engine'))
  .map(([,file])=>[file,JSON.parse(read('data/'+file+'.json'))]));
assert.equal(Object.keys(tables).length,7);
const worker = bundle('adapter/worker.mjs',workerSource.replace(
  /const response = await fetch\([\s\S]*?return \[key, await response.json\(\)\];/,
  ()=>'return [key, embeddedTables[name]];'
).replace('const names =',()=> 'const embeddedTables = '+JSON.stringify(tables)+';\nconst names ='));
assert.ok(!worker.includes('import.meta.url'));
const main = bundle('ui/main.mjs',read('ui/main.mjs'));
// A classic Blob worker is permitted for local file URLs as well as http.
const workerScript = '(async()=>{'+worker+'})()';
const boot = main.replace('{ type: "module" }', '{ type: "classic" }').replace(/new URL\(["']\.\/worker\.mjs["'], import\.meta\.url\)/,
  ()=> 'URL.createObjectURL(new Blob(['+JSON.stringify(workerScript)+'], {type:"text/javascript"}))');
assert.notEqual(main,boot);
const html = read('index.html')
  .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replace('<link rel="stylesheet" href="./shop.css">',()=>'<style>'+read('shop.css')+'</style>')
  .replace('<script type="module" src="./ui/main.mjs"></script>',()=>
    '<script type="module">'+boot.replace(/<\/script/gi,'<\\/script')+'</script>');
assert.ok(html.includes('embeddedTables') && !html.includes('src="./ui/'));
mkdirSync(path.join(__dirname,'dist'),{recursive:true});
writeFileSync(path.join(__dirname,'dist','五波守城-M1试玩.html'),html);
