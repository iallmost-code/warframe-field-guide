import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {translateWorldState,translateCycles,translateSteelPath,translateAlerts,translateVoidTrader} from '../worker/world-state/src/translate.mjs';
import {handle} from '../worker/world-state/src/index.mjs';
import {freshestWorld} from '../public/live.mjs';
const load=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
const tables=JSON.parse(readFileSync(new URL('../worker/world-state/src/tables.json',import.meta.url),'utf8'));
const raw=load('worldstate-raw.json');
const stat=load('warframestat-sample.json');
const now=raw.Time*1000;
const world=translateWorldState(raw,tables,now);

test('the feed time becomes the timestamp the page uses to judge freshness',()=>{
 assert.equal(world.timestamp,'2026-12-01T13:59:53.000Z');
});

test('fissures match WarframeStat.us for every fissure both sources listed',()=>{
 const theirs=new Map(stat.fissures.map(row=>[row.id,row]));
 const shared=world.fissures.filter(row=>theirs.has(row.id));
 assert.ok(shared.length>=10,'the capture should overlap');
 for(const row of shared){
  const other=theirs.get(row.id);
  for(const key of ['node','missionType','enemy','tier','tierNum','isStorm','isHard','activation','expiry']) assert.equal(row[key],other[key],`${row.id} ${key}`);
 }
});

test('fissures cover every tier name, Steel Path and Void Storms, in tier order',()=>{
 assert.ok(world.fissures.some(row=>row.isHard));
 assert.ok(world.fissures.some(row=>row.isStorm&&row.missionType==='Skirmish'));
 assert.ok(world.fissures.every(row=>['Lith','Meso','Neo','Axi','Requiem','Omnia'].includes(row.tier)));
 assert.deepEqual(world.fissures.map(row=>row.tierNum),[...world.fissures.map(row=>row.tierNum)].sort((a,b)=>a-b));
 assert.ok(world.fissures.every(row=>!/^SolNode|^MT_|^VoidT/.test(row.node+row.missionType+row.tier)),'no raw ids leak through');
});

test('invasions are named and match WarframeStat.us',()=>{
 assert.equal(world.invasions.length,raw.Invasions.length);
 for(const row of world.invasions){
  const other=stat.invasions.find(entry=>entry.id===row.id);
  if(!other) continue;
  assert.equal(row.node,other.node);
  assert.equal(row.desc,other.desc);
  for(const side of ['attacker','defender']){
   assert.equal(row[side].faction,other[side].faction);
   assert.deepEqual(row[side].reward.countedItems.map(({type,count})=>({type,count})),other[side].reward?.countedItems??[]);
  }
 }
 assert.ok(world.invasions.some(row=>row.vsInfestation));
});

test('the sortie and Archon Hunt match WarframeStat.us',()=>{
 assert.equal(world.sortie.id,stat.sortie.id);
 assert.equal(world.sortie.boss,stat.sortie.boss);
 assert.deepEqual(world.sortie.variants.map(({node,missionType,modifier})=>({node,missionType,modifier})),stat.sortie.variants.map(({node,missionType,modifier})=>({node,missionType,modifier})));
 assert.equal(world.archonHunt.id,stat.archonHunt.id);
 assert.equal(world.archonHunt.boss,'Archon Amar');
 assert.deepEqual(world.archonHunt.missions.map(({node,type})=>({node,type})),stat.archonHunt.missions);
 assert.equal(world.archonHunt.expiry,'2026-12-07T00:00:00.000Z');
});

test('Nightwave challenges get names, descriptions and standing values',()=>{
 const rows=world.nightwave.activeChallenges;
 const daily=rows.find(row=>row.title==='Topping Off the Tank');
 assert.deepEqual([daily.isDaily,daily.reputation,daily.desc],[true,1000,'Successfully defend an Excavator without allowing it to run out of power']);
 const elite=rows.find(row=>row.title==='Antiquarian');
 assert.deepEqual([elite.isElite,elite.reputation],[true,7000]);
 assert.equal(rows.find(row=>row.title==='Jailer').reputation,4500);
});

test('cycles taken from the feed reproduce WarframeStat.us when it was last running',()=>{
 const then=translateCycles(raw,Date.parse(stat.timestamp));
 for(const key of ['cetusCycle','zarimanCycle','vallisCycle','earthCycle']) assert.deepEqual([then[key].state,then[key].expiry],[stat[key].state,stat[key].expiry],key);
 assert.deepEqual([then.duviriCycle.state,then.duviriCycle.expiry],[stat.duviriCycle.state,stat.duviriCycle.expiry]);
});

test('Cetus is on the bounty reset grid and Cambion Drift follows it',()=>{
 const night=translateCycles(raw,Date.parse('2026-12-01T15:30:00Z'));
 assert.deepEqual([night.cetusCycle.state,night.cetusCycle.expiry,night.cambionCycle.state],['night','2026-12-01T16:05:00.000Z','vome']);
 const day=translateCycles(raw,Date.parse('2026-12-01T14:00:00Z'));
 assert.deepEqual([day.cetusCycle.state,day.cetusCycle.expiry,day.cambionCycle.state],['day','2026-12-01T15:15:00.000Z','fass']);
});

test('fixed-length cycles keep their lengths across boundaries',()=>{
 const a=translateCycles(raw,Date.parse('2026-12-02T03:00:00Z'));
 assert.equal(Date.parse(a.vallisCycle.expiry)>Date.parse('2026-12-02T03:00:00Z'),true);
 assert.equal(Date.parse(a.zarimanCycle.expiry)-Date.parse(a.zarimanCycle.activation),150*60000);
 assert.equal(Date.parse(a.earthCycle.expiry)-Date.parse(a.earthCycle.activation),4*3600000);
 assert.equal(Date.parse(a.duviriCycle.expiry)-Date.parse(a.duviriCycle.activation),2*3600000);
 const moods=[];
 for(let hour=0;hour<10;hour+=2) moods.push(translateCycles(raw,Date.parse('2026-12-01T12:00:00Z')+hour*3600000).duviriCycle.state);
 assert.deepEqual(moods,['joy','anger','envy','sorrow','fear']);
});

test('the Steel Path reward rotates weekly through all eight rewards',()=>{
 assert.equal(translateSteelPath(Date.parse('2026-12-01T12:00:00Z')).currentReward.name,'3x Forma');
 assert.equal(translateSteelPath(Date.parse('2026-12-08T12:00:00Z')).currentReward.name,'Zaw Riven Mod');
 assert.equal(translateSteelPath(Date.parse('2026-12-01T12:00:00Z')).expiry,'2026-12-06T23:59:59.000Z');
 assert.equal(translateSteelPath(Date.parse('2027-01-26T12:00:00Z')).currentReward.name,'3x Forma');
});

test('Baro is described as away or here depending on the time',()=>{
 const lookup=nodeName=>nodeName;
 const away=world.voidTrader;
 assert.deepEqual([away.location,away.active],['Larunda Relay (Mercury)',false]);
 const inside=translateWorldState(raw,tables,Date.parse('2026-12-12T00:00:00Z')).voidTrader;
 assert.equal(inside.active,true);
 const withStock=translateVoidTrader({VoidTraders:[{...raw.VoidTraders[0],Manifest:[{ItemType:'/Lotus/StoreItems/Types/Items/Research/ChemComponent',PrimePrice:10,RegularPrice:1000}]}]},{item:path=>tables.names[path.toLowerCase()]??path,node:key=>({name:key})},Date.parse('2026-12-12T00:00:00Z'));
 assert.deepEqual(withStock.inventory,[{item:'Detonite Injector',ducats:10,credits:1000}]);
});

test('alerts are translated when the feed lists them',()=>{
 const sample={Alerts:[{_id:{$oid:'a1'},Activation:{$date:{$numberLong:'1796130000000'}},Expiry:{$date:{$numberLong:'1796140000000'}},MissionInfo:{location:'SolNode45',missionType:'MT_EXTERMINATION',faction:'FC_GRINEER',descText:'/Lotus/Language/Menu/GrineerInvasionGeneric',missionReward:{credits:10000,countedItems:[{ItemType:'/Lotus/Types/Items/Research/ChemComponent',ItemCount:2}]}}}]};
 const [alert]=translateAlerts(sample,{node:key=>({name:tables.nodes[key].value}),mission:key=>tables.missionTypes[key],item:path=>tables.names[path.toLowerCase()],faction:()=>'Grineer',tables});
 assert.equal(alert.mission.node,'Ara (Mars)');
 assert.equal(alert.mission.type,'Extermination');
 assert.equal(alert.mission.reward.credits,10000);
 assert.deepEqual(alert.mission.reward.countedItems.map(({type,count})=>({type,count})),[{type:'Detonite Injector',count:2}]);
 assert.equal(alert.expiry,'2026-12-01T15:46:40.000Z');
});

test('the page can read the translated shape without help',()=>{
 for(const key of ['fissures','invasions','alerts']) assert.ok(Array.isArray(world[key]),key);
 for(const key of ['sortie','archonHunt','nightwave','voidTrader','steelPath','cetusCycle','vallisCycle','cambionCycle','zarimanCycle','earthCycle','duviriCycle']) assert.ok(world[key],key);
 assert.ok(world.steelPath.currentReward.name&&world.steelPath.currentReward.cost);
 JSON.stringify(world);
});

const cacheStub=()=>{const store=new Map();return{match:async key=>store.get(key.url)?.clone(),put:async(key,value)=>{store.set(key.url,value)}};};
const feed=()=>new Response(JSON.stringify(raw));

test('the Worker answers the published site and local development, and nobody else',async()=>{
 const options={fetchFeed:async()=>feed(),cache:cacheStub(),now:()=>now};
 const site=await handle(new Request('https://w.example/world',{headers:{Origin:'https://iallmost-code.github.io'}}),options);
 assert.equal(site.status,200);
 assert.equal(site.headers.get('Access-Control-Allow-Origin'),'https://iallmost-code.github.io');
 assert.equal((await site.json()).timestamp,world.timestamp);
 const dev=await handle(new Request('https://w.example/',{headers:{Origin:'http://localhost:8080'}}),options);
 assert.equal(dev.headers.get('Access-Control-Allow-Origin'),'http://localhost:8080');
 const other=await handle(new Request('https://w.example/',{headers:{Origin:'https://example.org'}}),options);
 assert.equal(other.headers.get('Access-Control-Allow-Origin'),null);
 const preflight=await handle(new Request('https://w.example/',{method:'OPTIONS',headers:{Origin:'https://iallmost-code.github.io'}}),options);
 assert.equal(preflight.status,204);
 assert.equal((await handle(new Request('https://w.example/other'),options)).status,404);
 assert.equal((await handle(new Request('https://w.example/',{method:'POST'}),options)).status,405);
});

test('the Worker reuses its answer for a short time and reports feed failures',async()=>{
 let calls=0;
 const options={fetchFeed:async()=>{calls++;return feed();},cache:cacheStub(),now:()=>now};
 const first=await handle(new Request('https://w.example/'),options);
 const second=await handle(new Request('https://w.example/'),options);
 assert.deepEqual([first.headers.get('X-World-Cache'),second.headers.get('X-World-Cache'),calls],['miss','hit',1]);
 const failing=await handle(new Request('https://w.example/'),{fetchFeed:async()=>new Response('no',{status:503}),cache:cacheStub()});
 assert.equal(failing.status,502);
 assert.equal(failing.headers.get('Cache-Control'),'no-store');
});

test('the page prefers the newest world state and the earlier source on a tie',()=>{
 const make=(label,timestamp)=>({label,data:{timestamp}});
 const best=freshestWorld([make('worker','2026-12-01T14:00:00Z'),make('stat','2026-12-01T12:41:35Z'),make('bundle','2026-11-30T16:29:26Z')]);
 assert.equal(best.label,'worker');
 assert.equal(freshestWorld([make('stat','2026-12-01T12:41:35Z'),make('bundle','2026-12-01T13:00:00Z')]).label,'bundle');
 assert.equal(freshestWorld([make('first','2026-12-01T14:00:00Z'),make('second','2026-12-01T14:00:00Z')]).label,'first');
 assert.equal(freshestWorld([{label:'broken',data:{timestamp:'nope'}},null,undefined]),undefined);
});
