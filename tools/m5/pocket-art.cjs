// Pack the project's approved title, palace, courtyard and two-pose mini characters.
// NODE_PATH must resolve sharp. Run once with --write, or compare bytes with --check.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sharp=require('sharp');
const root=path.resolve(__dirname,'../..');
const work=path.join(root,'production/ui/pocket-court-2026-12-30');
const source=path.join(work,'before/assets/resources');
const dest=path.join(root,'src/creator/assets/resources');
const art=path.join(root,'production/art');
const sheet=path.join(art,'pocket-reel-2026-12-30/work/five.png');
const gods=['wind','water','fire','thunder','ice'];
const poses=[
  [[26,74,334,317],[377,71,323,320],[716,71,325,319],[1061,72,327,319],[1407,62,347,330]],
  [[19,487,337,324],[376,484,327,327],[713,486,338,326],[1060,485,346,327],[1408,476,355,336]]
];
const mode=process.argv[2];
assert.ok(['--write','--check'].includes(mode));
function save(file,bytes){
  const target=path.join(dest,file);
  if(mode==='--check')assert.ok(fs.readFileSync(target).equals(bytes),file+' is stale');
  else fs.writeFileSync(target,bytes);
  console.log(file,bytes.length);
}
async function pack(){
  for(const [name,original] of [
    ['title.jpg',path.join(work,'art/title.png')],
    ['home.jpg',path.join(work,'art/lobby.png')],
    ['valley.jpg',path.join(art,'battle-reel-2026-12-30/work/court.png')]
  ]){
    const {width,height}=await sharp(path.join(source,name)).metadata();
    save(name,await sharp(original).resize(width,height,{fit:'fill'}).jpeg({quality:89,mozjpeg:true}).toBuffer());
  }
  const atlas=sharp(path.join(source,'play_ui.png'));
  const {width,height}=await atlas.metadata(),sprites=[];
  const data=JSON.parse(fs.readFileSync(path.join(source,'play_ui.json'),'utf8'));
  data.miniatures={};
  for(const [i,god] of gods.entries()){
    const frames=data.miniatures[god]=[];
    for(const [pose,row] of poses.entries()){
      const [left,top,w,h]=row[i],x=4+100*(i+pose*5),y=height+3;
      assert.ok(x+96<width);
      const input=await sharp(sheet).extract({left,top,width:w,height:h})
        .resize(96,92,{fit:'contain',background:'#00000000'}).png().toBuffer();
      sprites.push({left:x,top:y,input});
      frames.push([x,y,96,92]);
    }
  }
  save('play_ui.png',await atlas.extend({bottom:98,background:'#00000000'})
    .composite(sprites).png({compressionLevel:9}).toBuffer());
  save('play_ui.json',Buffer.from(JSON.stringify(data)));
}
pack().catch(e=>{console.error(e);process.exitCode=1;});
