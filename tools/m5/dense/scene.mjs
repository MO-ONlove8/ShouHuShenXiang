// Load the exact local scene's compiled game logic in an isolated VM.
import path from 'node:path';
import {device} from '../../m4/m4-local-restart.mjs';
import cpu from './cpu.cjs';

export async function exported(name){
 const host=device('wechatgame','wx',path.join(cpu.root,'production/local',name));
 const {load}=await host.boot('2026-12-19T13:00:00+08:00',{cc:{cclegacy:{_RF:{push(){},pop(){}}}}});
 return load('CombatCore.ts');
}
