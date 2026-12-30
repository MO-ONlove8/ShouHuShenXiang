import assert from 'node:assert/strict';

// One reusable video instance per platform. Deploy only a positive list of enabled buttons.
const placements=['choice','expand','energy','shop'];
export function rewardConfig(config){
  assert.deepEqual(Object.keys(config).sort(),['tt','wx']);
  return Object.fromEntries(['wx','tt'].map(api=>{
    const row=config[api];
    assert.deepEqual(Object.keys(row).sort(),['adUnitId','enabled','mode']);
    const {mode,adUnitId,enabled}=row;
    assert.ok(['off','live'].includes(mode),'simulation is not a package mode');
    assert.ok(Array.isArray(enabled)&&new Set(enabled).size===enabled.length&&enabled.every(k=>placements.includes(k)));
    assert.ok(typeof adUnitId==='string'&&(!adUnitId||(/^[A-Za-z0-9_-]{3,128}$/.test(adUnitId)&&
      !/^(wx|tt)[a-f0-9]{16,20}$/i.test(adUnitId))),api+' requires a rewarded video unit ID');
    const active=mode==='live'&&!!adUnitId&&enabled.length>0;
    return [api,{unit:active?adUnitId:'',scopes:active?enabled:[]}];
  }));
}
