// Pack the approved V3 control layers. Keep counters, HP and locks out of textures.
const fs=require('node:fs'),path=require('node:path');
const sharp=require(require.resolve('sharp',{paths:[__dirname,path.join(process.env.USERPROFILE||process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const source='production/ui/five-realms-v3/', output='src/creator/assets/resources/';
async function run(){
 const strips=Object.assign({},...['stage','ensemble'].map(x=>JSON.parse(fs.readFileSync(output+x+'.json')).strips));
 delete strips.wall;
 const icons={},layers=[];
 // Use the same front plates as battle. The large animation strips stay in the foes bundle.
 const {sample}=require('../m3/front-models.cjs');
 const bosses={
  boss_tempest:source+'assets/peng.png',
  boss_tide_thunder:(await sample('tide_thunder')).body,
  boss_magma_frost:(await sample('magma_frost')).body
 };
 const {itemIcon}=await import('../../prototypes/five-gods-v2/ui/item-icons.mjs');
 const daily=require('../../prototypes/five-gods-v2/data/daily_items.json').items;
 let left=2,top=2,row=0;
 for(const [file,w,h,cw=2*w,ch=2*h] of [
  ['rampart',406,52],['seat',49,30],['padlock',16,16],['shield',34,34],['stats',42,42],
  ['idol',64,64],['star',64,64],['banner',274,58],['item-003',46,46],['item-010',46,46],
  ['item-012',48,48],['item-004',62,62],['opened',62,62],['gold',220,64],['record',40,40],['dais',380,58],
  ['cross',42,42],['bloom',42,42],['merchant',94,94],...daily.map(it=>['daily_'+it.id,44,44]),
  ...['wind','thunder','water','fire','ice'].map(k=>['hero_'+k,88,98]),
  // Reuse the row freed by the two retired home scouts. Keep the original 1024 x 1464 atlas.
  ['boss_tempest',200,176],['boss_tide_thunder',180,155,288,248],['boss_magma_frost',180,155,288,248],
  ['item-007',32,32],['summon',30,30],...['wind','thunder','water','fire','ice'].map(g=>['portrait-'+g,64,64])
 ]){
  const svg=file==='summon'||file==='item-007';
  const src=bosses[file]??(file==='merchant'?'production/technical/t2-2026-12-15/art/merchant.svg':
    file==='opened'?'production/ui/visual-pair-v2/assets/item-004-open-gray.png':
    file.startsWith('daily_')?Buffer.from(itemIcon(file.slice(6)).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ')):
    source+(svg?'icons/'+file+'.svg':'assets/'+file.replace(/^hero_/,'')+'.png'));
  const input=await sharp(src,svg||file.startsWith('daily_')||file==='merchant'?{density:260}:{}).resize(cw,ch,{fit:['rampart','banner','seat'].includes(file)?'fill':'contain',background:'#00000000'}).png().toBuffer();
  if(left+cw>=1024){left=2;top+=row+4;row=0;}
  icons[file.replace('-','_')]=[left,top,cw,ch,w,h];layers.push({input,left,top});
  left+=cw+4;row=Math.max(row,ch);
 }
 const save=(file,b)=>{
  if(process.argv.includes('--check'))require('node:assert/strict').deepEqual(fs.readFileSync(output+file),b,file);
  else fs.writeFileSync(output+file,b);
 };
 await require('./spell-art.cjs')(sharp,save,strips);
 // The M3 cast and front generators append their own strip metadata after this step.
 if(fs.existsSync(output+'play_ui.json')){
  const current=JSON.parse(fs.readFileSync(output+'play_ui.json')).strips;
  for(const key of Object.keys(current))if(/^(cast|front)/.test(key))strips[key]=current[key];
 }
 save('play_ui.png',await sharp({create:{width:1024,height:top+row+2,channels:4,background:'#00000000'}}).composite(layers).png().toBuffer());
 save('play_ui.json',Buffer.from(JSON.stringify({strips,icons})+'\n'));
 save('home.jpg',await sharp(source+'assets/home0.png').resize(780,1688).jpeg({quality:92}).toBuffer());
}
run().catch(e=>{console.error(e);process.exitCode=1;});
