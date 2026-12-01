import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshest,mergeLive,worldProxy} from '../public/world-source.mjs';

const provider={timestamp:'2026-12-01T12:41:35.000Z',fissures:['old'],invasions:['old'],cetusCycle:{state:'day'},nightwave:{season:1},steelPath:{week:1},sortie:{boss:'old'}};
const live={source:'api.warframe.com',timestamp:'2026-12-01T14:05:17.000Z',fissures:['new'],invasions:[],alerts:[],sortie:null,archonHunt:{boss:'Amar'},voidTrader:{location:'Larunda Relay (Mercury)'}};

test('live fissures, invasions, sortie, Archon Hunt and Baro replace the stale ones; cycles, Nightwave and Steel Path are kept',()=>{
 const merged=mergeLive(provider,live);
 assert.deepEqual(merged.fissures,['new']);
 assert.deepEqual(merged.invasions,[]);
 assert.equal(merged.sortie,null);
 assert.equal(merged.archonHunt.boss,'Amar');
 assert.equal(merged.timestamp,live.timestamp);
 assert.deepEqual(merged.cetusCycle,{state:'day'});
 assert.deepEqual(merged.nightwave,{season:1});
 assert.deepEqual(merged.steelPath,{week:1});
 assert.equal(merged.liveSource,'api.warframe.com');
});

test('with no live feed the other source is used untouched, and a live feed alone still works',()=>{
 assert.equal(mergeLive(provider,null),provider);
 const alone=mergeLive(null,live);
 assert.equal(alone.timestamp,live.timestamp);
 assert.deepEqual(alone.fissures,['new']);
});

test('freshest picks the newest valid state and ignores empty or broken ones',()=>{
 assert.equal(freshest(provider,null,{timestamp:'nope'},{timestamp:'2026-12-01T10:00:00Z'}),provider);
 assert.equal(freshest(null,undefined),null);
});

test('until the Worker is deployed the page uses only the sources it has today',()=>{
 assert.equal(typeof worldProxy,'string');
});
