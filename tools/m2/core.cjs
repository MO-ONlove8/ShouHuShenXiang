// node tools/m2/core.cjs [--check] [--client] · M2.6 · design/gdd/five-gods-v2.md
// Bundle the T1 inputs statically. No Worker, fetch, tracking or prototype UI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const source = path.join(root, 'prototypes/five-gods-v2');
const output = path.join(root, 'src/creator/assets/CombatCore.ts');
const evidence = require('../../production/technical/t1-2026-12-15/reuse/evidence.json');
const pack = createRequire(path.join(root, 'production/qa/pace-2026-12-14/.candidate/.pack/package.json'));
const esbuild = pack('esbuild');
const partial=process.argv.includes('--partial');
const exists=file=>fs.existsSync(path.join(root,file));
const extensions=['enemies','daily'].filter(name=>!partial||exists('tools/m3/'+name+'.cjs'))
    .map(name=>require('../m3/'+name+'.cjs'));
const rules=['campaign','daily'].map((name,i)=>{
    if(partial&&!exists('src/m3/'+name+'.mjs'))return i?'export function configureDaily(){}':
        "export function configureStage(){};export function stageInfo(stage){return {name:'潮膜来袭',stage}}";
    return "export * from '../../src/m3/"+name+".mjs';";
});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const names = {
    config: 'battle_config', runConfig: 'run_config', cards: 'cards', playerConfig: 'player_combat',
    dailyItems: 'daily_items', actorConfig: 'actor_combat', runtimeConfig: 'runtime_config'
};

// Use a local clone for plain snapshots. Keep prototypes in the caller's realm,
// preserve repeated references, sparse arrays, undefined and negative zero.
function structuredClone(value, seen = new Map()) {
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);
    const array = Array.isArray(value);
    if (!array && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
        throw new TypeError('Expected a plain M1 snapshot');
    }
    const result = array ? new Array(value.length) : {};
    seen.set(value, result);
    for (const key of Object.keys(value)) {
        const item = structuredClone(value[key], seen);
        if (key === '__proto__') {
            Object.defineProperty(result, key, { value: item, enumerable: true, writable: true, configurable: true });
        } else result[key] = item;
    }
    return result;
}

function validateHost() {
    if (typeof BigInt !== 'function' || typeof DataView.prototype.getBigUint64 !== 'function' ||
        typeof DataView.prototype.setBigUint64 !== 'function') {
        throw new Error('当前环境不支持 BigInt 和 64 位读写，无法保证战斗结算精度。');
    }
    if (typeof Array.prototype.flatMap !== 'function' || typeof Object.fromEntries !== 'function') {
        throw new Error('当前环境缺少 flatMap 或 fromEntries，无法启动战斗。');
    }
}

// D348–349. Preserve the T1 input files and make the live overlay explicit.
// The controller snapshots these per-enemy entries, including after a resume.
function tune(data, spec) {
    const {config,playerConfig}=data;
    playerConfig.learned_core_windup_s=spec.learned_core_windup_s;
    // Seconds from each live thunder body lock to its one damage tick, including the first.
    playerConfig.gods.thunder.body.pulse_s=spec.thunder_pulse_s;
    playerConfig.gods.ice.body.base_pierce_targets=spec.ice_base_pierce_targets;
    // Live first-contact tide and outer wind capture. T1 retains the original tables.
    playerConfig.gods.water.core.tide_radius_u=spec.pet_tide_radius_u;
    data.runtimeConfig.engineering.converge_pet_contacts=true;
    const vortex=playerConfig.gods.wind.core;
    vortex.pull={...spec.vortex_pull};
    for(const level of vortex.levels)level.pull_radius_u=spec.vortex_pull_radius_u[level.level-1];
    // Live split volleys share double lightning's distinct-first-target rule.
    // Preserve unmodified T1 tables for historical command replay and restoration.
    for(const card of Object.values(playerConfig.normal_cards)){
        if(card.projectiles)card.distinct_first_targets=true;
    }
    const seconds=n=>Math.round(n*1000000)/1000000;
    for(const key of Object.keys(playerConfig.gods)){
        const god=playerConfig.gods[key];
        const interval=seconds(god.body.interval_s*spec.body_interval_factor);
        config.gods[key].attack_interval_s=god.body.interval_s=interval;
        for(const skill of [god.innate,god.core]){
            if(!spec.unchanged_skills.includes(skill.id))
                skill.cooldown_s=seconds(skill.cooldown_s*spec.skill_cooldown_factor);
        }
    }
    const {max_gap_s,batch_fill,gap_pattern,lane_order,lane_shift}=spec.spawn;
    let batchIndex=0;
    for(const wave of config.waves){
        wave.batches.forEach((batch,i)=>{
            const bossFirst=i===0&&wave.boss?1:0;
            const n=batch.enemies.length-1+bossFirst;
            const limit=(wave.batches[i+1]?.at_s??config.rules.wave_interval_s)-batch.at_s;
            let total=0;
            const times=[0];
            for(let k=0;k<n;k++){
                total+=gap_pattern[(batchIndex+k)%gap_pattern.length];
                times.push(total);
            }
            const gap=Math.min(max_gap_s,limit*batch_fill/(total||1));
            batch.entries=batch.enemies.map((_,j)=>({
                time:seconds(batch.at_s+gap*times[j+bossFirst]),
                x:seconds(config.rules.world_width_u*lane_order[(batchIndex*lane_shift+j)%lane_order.length])
            }));
            batchIndex++;
        });
    }
    return data;
}

// The replay worker can use native object spread, iterators and private fields.
// Both targets consume the same pinned files, overlays, tables and rule identity.
// The optional third argument is a single projection on top of the M4 client.
// Profiling callers can still reproduce that baseline or supply their own pass.
async function generate(clientVersion,clientViews=false,clientProjection) {
    const server=clientVersion!==undefined&&!clientViews;
    const target=server?'es2022':'es2017';
    assert.equal(esbuild.version, evidence.esbuild);
    const compiled = await esbuild.build({
        absWorkingDir: source, stdin: {
            contents: "export {BattleEngine} from './adapter/engine.mjs'; export {BattleRuntime} from './core/combat.mjs';",
            resolveDir: source
        },
        format: 'esm', bundle: true, platform: 'neutral', target, charset: 'utf8',
        supported: { bigint: true }, define: { 'Object.hasOwn': 'ownsKey' },
        write: false, metafile: true,
        plugins:[{name:'m26-targeted',setup(build){
            build.onLoad({filter:/\.mjs$/},args=>{
                const file=path.relative(source,args.path).replaceAll('\\','/');
                const input=fs.readFileSync(args.path,'utf8');
                if (file.startsWith('../../src/m3/'))return;
                assert.equal(sha(input),evidence.inputs[file]?.sha256,'T1 drift: '+file);
                let contents=require('./targeted.cjs')(file,input);
                contents=require('./tide.cjs')(file,contents);
                contents=require('./arc.cjs')(file,contents);
                for(const extend of extensions)contents=extend(file,contents);
                if(clientViews)contents=require('./target-views.cjs')(file,contents);
                if(clientViews)contents=require('./fast-events.cjs')(file,contents);
                if(clientViews)contents=require('./frame-cost.cjs')(file,contents);
                if(clientViews&&clientProjection)contents=clientProjection(file,contents);
                if(file==='adapter/engine.mjs'){
                    contents=contents.replace('if(this.market && this.settled!==this.runId)',
                        'if(!this.authoritative && this.market && this.settled!==this.runId)')
                        .replace('const inventory=this.market?.shop.inventory(this.clock());',
                            'const inventory=this.frozenInventory??this.market?.shop.inventory(this.clock());');
                }
                return {contents,loader:'js'};
            });
        }}]
    });
    const tables = {};
    const files = Object.keys(compiled.metafile.inputs).filter(f => f !== '<stdin>'&&!f.startsWith('../../'));
    for (const [key, name] of Object.entries(names)) {
        const file = 'data/' + name + '.json';
        files.push(file);
        tables[key] = JSON.parse(fs.readFileSync(path.join(source, file), 'utf8'));
    }
    for (const file of files) {
        assert.equal(sha(fs.readFileSync(path.join(source, file))), evidence.inputs[file]?.sha256, 'T1 drift: ' + file);
    }
    const bindings = /export \{\s*BattleEngine,\s*BattleRuntime\s*\};\s*$/;
    const body = compiled.outputFiles[0].text;
    assert.match(body, bindings);
    // Only numeric tokens in the pinned JS are lowered. Keep integer arithmetic
    // exact and remove Array.at(-1) without changing any host prototypes.
    // Adapt only spawnPlan. A changed upstream expression must fail the generator.
    const time='at_s: batch.at_s,', lane='x: config.rules.world_width_u * (i + 1) / (batch.enemies.length + 1),';
    for (const needle of [time,lane]) assert.equal(body.split(needle).length,2,needle);
    // D296. Read each god's confirmed level once on a successful local start.
    const preview='const trainingCounts = previewTraining(this.data.config, trainingPreview);';
    assert.equal(body.split(preview).length,2);
    const js = body.replace(bindings, '')
        .replace(preview,'const trainingCounts = this.training ? trainingSnapshot(this.data.config, this.training()) : previewTraining(this.data.config, trainingPreview);')
        .replace(time,'at_s: batch.entries ? batch.entries[i].time : batch.at_s,')
        .replace(lane,'x: batch.entries ? batch.entries[i].x : config.rules.world_width_u * (i + 1) / (batch.enemies.length + 1),')
        .replace(/\b(0x[0-9a-f]+|[0-9]+)n\b/gi, 'BigInt("$1")')
        .replaceAll('.at(-1)', '.slice(-1)[0]');
    assert.doesNotMatch(js, /\beval\(|\bnew Function\(|\.at\(|\bObject\.hasOwn\(/);
    // Creator assumes array iteration in release builds (including Set and Map).
    // Lower iterable syntax with the editor's spec-compliant plugins first.
    const editor = process.env.CREATOR_388 || 'E:/softstore/editors/Creator/3.8.8/CocosCreator.exe';
    const engine = createRequire(path.resolve(path.dirname(editor), 'resources/resources/3d/engine/package.json'));
    const {code: iterableJs} = server?{code:js}:engine('@babel/core').transformSync(js, {
        babelrc: false, configFile: false, sourceType: 'module', comments: false,
        plugins: [engine('@babel/plugin-transform-for-of'), engine('@babel/plugin-transform-spread')]
    });
    esbuild.transformSync(iterableJs, {target});
    const m3=esbuild.buildSync({absWorkingDir:source,stdin:{contents:rules.join('\n'),resolveDir:source},
        bundle:true,format:'iife',globalName:'campaignRules',platform:'neutral',target:'es2017',
        charset:'utf8',minify:true,write:false}).outputFiles[0].text;
    const version=clientVersion??sha(iterableJs+m3+JSON.stringify(tables)+JSON.stringify(require('../../data/m25_combat.json'))+
        JSON.stringify(require('../../data/m3_growth.json'))+JSON.stringify(require('../../data/m26_targeted.json'))+tune.toString());
    const sourceModule=`// @ts-nocheck
// Generated by node tools/m2/core.cjs from T1-verified M1 inputs. Do not edit.
// design/gdd/five-gods-v2.md · design/gdd/critical-cards-and-daily-shop.md
const ownsKey = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
${structuredClone}
${validateHost}
${iterableJs}
${tune}
const tuning = ${JSON.stringify(require('../../data/m25_combat.json'))};
${m3}
export const rulesVersion='${version}';
export const growthRules=${JSON.stringify(require('../../data/m3_growth.json'))};
export const serviceRules=${JSON.stringify(require('../../data/m3_service.json'))};
export const stageInfo=campaignRules.stageInfo;
export const enemySkins=${JSON.stringify(Object.fromEntries(Object.entries(require('../../data/m3_campaign.json').enemies).map(([key,e])=>[key,{skin:e.skin,name:e.name,kind:e.kind}])) )};
export function liveCards(engine:any) {
    const {cards,playerConfig,actorConfig}=engine.data;
    return cards.cards.map(card=>({...card,stats:cardValues(card,playerConfig,actorConfig)}));
}
function battleTables() {
    return ${JSON.stringify(tables)};
}

/** Main-thread controller. Example: createEngine(11).handle('start', {preference:'wind'}). */
export function createEngine(seed: number, profile: "live"|"t1"="live", local?:{identity:()=>string; training:()=>Record<string,number>;market?:any;clock?:()=>number;externalAds?:boolean;stage?:number}): any {
    validateHost();
    let next = seed >>> 0, serial = 0;
    const data = battleTables();
    // D316/317. The catalogue includes both casts. The T1 session below still
    // uses the original snapshot for exact replay of the frozen M1 runs.
    const targeted = ${JSON.stringify(require('../../data/m26_targeted.json'))};
    for(const item of data.dailyItems.items) if(ownsKey(targeted,item.id))Object.assign(item,targeted[item.id]);
    data.profileRules = ${JSON.stringify(require('../../data/m26_profile.json'))};
    if(local?.stage){
        campaignRules.configureStage(data,local.stage);
        campaignRules.configureDaily(data);
        data.profileRules=growthRules;
    }
    const engine = new BattleEngine(profile==="live"?tune(data,tuning):data, {
        identity: local?.identity ?? (() => String(++serial)),
        clock: local?.clock ?? Date.now,
        savedMarket: local?.market ?? null,externalAds:local?.externalAds===true,
        seed: () => {
            const current = next;
            next = (next + 1) >>> 0;
            return current;
        },
        shopSeed: next
    });
    if(local)engine.training=local.training;
    return engine;
}

/** T1 replay only. Example: createSession({seed:11, preference:'wind', runId:'test'}). */
export function createSession(options: any, saved?: any): any {
    validateHost();
    return saved === undefined ? new BattleRuntime({...battleTables(), ...options}) : BattleRuntime.restore(saved);
}
`;
    return {sourceModule,version,target};
}

function generateClient(version) {
    return generate(version,true,require('./active-actors.cjs'));
}

function emit(file,{sourceModule,target},check) {
    // Creator logs a Babel size diagnostic as an error above 500 KB.
    const code='// @ts-nocheck\n// Generated by tools/m2/core.cjs. Edit the source modules and versioned overlays.\n'+
        esbuild.transformSync(sourceModule,{loader:'ts',target,minify:true,format:'esm',charset:'utf8'}).code;
    if(check)assert.equal(sha(fs.readFileSync(file)),sha(code),'Regenerate '+path.basename(file));
    else fs.writeFileSync(file,code);
    console.log(path.basename(file),esbuild.version,Buffer.byteLength(code),sha(code));
}
async function build(){
    const check=process.argv.includes('--check');
    // Hash the common rule inputs before the client-only read-path specialization.
    // The replay target remains the independent reference for frame/snapshot parity.
    const reference=await generate();
    const client=partial?reference:await generateClient(reference.version);
    emit(output,client,check||process.argv.includes('--server'));
    if(!partial&&!process.argv.includes('--client'))emit(path.join(root,'src/server/ReplayCore.mjs'),await generate(client.version),check);
}
module.exports={generate,generateClient};
if(require.main===module)build().catch(error=>{console.error(error); process.exitCode=1;});
