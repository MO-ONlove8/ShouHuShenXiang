// Cross-check pinned Cocos bundles against the frame and save bytes from equivalence.mjs.
// Hash the JSON representations because each scene runs in a separate VM realm.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {exported} from './scene.mjs';
import fixture from '../m506-profile.cjs';
import cpu from './cpu.cjs';
const {ev,root,prepare}=cpu;
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const sha=x=>createHash('sha256').update(x).digest('hex');
const input=await fixture.fixture();
const {summary,frames}=read(path.join(ev,'equivalence.json'));
const manifest=read(path.join(root,'production/technical/m506-dense/local-build.json'));
assert.equal(sha(JSON.stringify(input)),summary.input);
assert.equal(frames.length,195);
const results=[];
for(const [name,expected] of [['m507wx-local',manifest.base],['m506-dense',manifest.sha256]]){
 const hash=sha(fs.readFileSync(path.join(root,'production/local',name,'wechatgame/assets/main/index.js')));
 assert.equal(hash,expected);
 const core=await exported(name);
 assert.equal(core.rulesVersion,summary.rules);
 const game=await prepare(core,structuredClone(input));
 for(const [i,frame] of frames.entries()){
  if(i)game.advance(.05);
  assert.equal(sha(JSON.stringify(game.frame())),frame.view,name+' view '+i);
  assert.equal(sha(JSON.stringify(game.battle.save())),frame.state,name+' state '+i);
 }
 results.push({name,hash,frames:frames.length,snapshots:frames.length});
 console.log('PASS',name,frames.length,'frames and saves');
}
fs.writeFileSync(path.join(ev,'scenes.json'),JSON.stringify({input:summary.input,results},null,2)+'\n');
