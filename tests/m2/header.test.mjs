import {test} from 'node:test';
import assert from 'node:assert/strict';
import {battleHeaderOffset} from '../../src/creator/assets/BattleHeader.ts';

test('battle header moves by one status bar, not twice when safe area also exists',()=>{
    const host={getWindowInfo:()=>({windowWidth:390,windowHeight:844,statusBarHeight:44,safeArea:{top:47}})};
    assert.equal(battleHeaderOffset(844,host),47);
    assert.equal(battleHeaderOffset(844,{getSystemInfoSync:()=>({screenWidth:390,screenHeight:844,statusBarHeight:59})}),59);
});

test('status bar is converted to stage units and existing vertical margins count once',()=>{
    const short={getWindowInfo:()=>({windowWidth:780,windowHeight:1388,statusBarHeight:48})};
    const tall={getWindowInfo:()=>({windowWidth:390,windowHeight:970,safeArea:{top:47}})};
    assert.equal(battleHeaderOffset(694,short),24);
    assert.equal(battleHeaderOffset(910,tall),17);
});

test('missing device data is safe, plain browser and zero insets keep the existing layout',()=>{
    assert.equal(battleHeaderOffset(844),0);
    assert.equal(battleHeaderOffset(844,{getWindowInfo:()=>({statusBarHeight:0})}),0);
    assert.equal(battleHeaderOffset(844,{getWindowInfo(){throw Error('unsupported');}}),24);
    assert.equal(battleHeaderOffset(844,{getWindowInfo:()=>({statusBarHeight:NaN})}),24);
});
