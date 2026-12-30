// M3 B2/B4. See design/quick-specs/m3-campaign.md and D286/288/289.
import tables from '../../data/m3_campaign.json' with {type:'json'};

const {stages,repeat_stages:repeat,realms,themes,specials,elites,enemies,growth} = tables;
if (tables.schema_version !== 1 || stages.length !== repeat.length * realms.length ||
    realms.length !== themes.length || Object.keys(enemies).length !== 24) {
  throw new TypeError('Unsupported campaign tables');
}

function wallAt(stage) {
  const nodes = growth.wall_nodes;
  for (let i=1;i<nodes.length;i++) {
    const [right,hp] = nodes[i];
    if (stage<=right) {
      const [left,prev] = nodes[i-1];
      return prev + (hp-prev)*(stage-left)/(right-left);
    }
  }
  return nodes[nodes.length-1][1];
}

/** Example: stageInfo(51) selects mature coastal formations without resetting growth. */
export function stageInfo(stage) {
  if (!Number.isSafeInteger(stage) || stage<1) throw new RangeError('Expected a positive stage number');
  const index = (stage-1)%repeat.length;
  const realmIndex = Math.floor((stage-1)/repeat.length)%themes.length;
  const base = stages[stage-1] || repeat[index];
  const {name,realm,theme,special,elite} = base;
  const row = stage <= stages.length ? {name,realm,theme,special,elite} : {
    realm:realms[realmIndex], name:realms[realmIndex], theme:themes[realmIndex],
    special:specials[(stage-2)%specials.length], elite:elites[(stage-2)%elites.length],
  };
  return {stage,...row,realmIndex,index,wallHp:wallAt(stage),
    bosses:base.waves.filter(w=>w.boss).map(w=>w.boss)};
}

function formation(info) {
  const base = stages[info.stage-1] || repeat[info.index];
  const remap = id => id===base.theme ? info.theme :
    id===base.special ? info.special : id===base.elite ? info.elite : id;
  // tune() subsequently fills entries in each batch. Do not alias the shared table.
  return base.waves.map(wave=>({...wave,batches:wave.batches.map(batch=>({
    ...batch,enemies:batch.enemies.map(remap),
  }))}));
}

function scaleEnemies(data,stage) {
  const n = Math.max(0,stage-growth.after_stage);
  const hp = 1+n*growth.health_step;
  const wall = Math.min(growth.wall_cap,1+n*growth.wall_step);
  const pet = Math.min(growth.pet_cap,1+n*growth.pet_step);
  const bonus = Math.min(growth.resist_bonus_cap,n*growth.resist_step);
  const resist = base=>Math.min(growth.resist_cap,base+bonus);
  for (const [id,entry] of Object.entries(enemies)) {
    const {name,skin,kind,stats} = entry;
    const actor = {...entry.actor};
    if (actor.remote_shots) actor.remote_shots = actor.remote_shots.slice();
    actor.hp = stats.health*hp;
    if (actor.wall_damage!=null) actor.wall_damage*=wall;
    if (actor.remote_damage!=null) actor.remote_damage*=wall;
    if (actor.pet_damage!=null) actor.pet_damage=Math.min(growth.pet_damage_cap,actor.pet_damage*pet);
    for (const key of ['armor_high','armor_normal','expose_resist']) {
      if (actor[key]!=null) actor[key]=resist(actor[key]);
    }
    const resistances = {...stats.resistances};
    for (const element of Object.keys(resistances)) {
      const base=resistances[element];
      if (base && base!==entry.actor.armor_low) resistances[element]=resist(base);
    }
    const spec={...stats,name,skin,kind,health:actor.hp,resistances};
    if (actor.revive_delay) spec.revival={delay:actor.revive_delay,hp:actor.hp*actor.revive_ratio};
    if (actor.shield_layers) {
      spec.curtainLayers=actor.shield_layers;
      data.runConfig.curtain_damage_factor=actor.shield_factor;
    }
    data.config.enemies[id]=spec;
    data.actorConfig.enemies[id]=actor;
  }
}

/** Example: configureStage(battleTables(), 21). Must run before spawn staggering. */
export function configureStage(data, stage) {
  const info=stageInfo(stage);
  data.config.waves=formation(info);
  data.config.rules.wall_hp=info.wallHp;
  data.config.stage=stage;
  data.config.realm=info.realm;
  scaleEnemies(data,stage);
  return data;
}
