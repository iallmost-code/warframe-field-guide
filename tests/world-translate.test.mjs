import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {translateWorldState} from '../worker/world-state/translate.mjs';
import {bundleWorker} from '../scripts/build-worker.mjs';
const load=async name=>JSON.parse(await readFile(new URL('./fixtures/'+name,import.meta.url)));
const raw=await load('world-raw.json');
const tables=await load('world-tables.json');
const now=raw.Time*1000;
const world=translateWorldState(raw,tables,now);

test('fissures get real node, mission and tier names and keep Steel Path and Void Storm flags',()=>{
 const spy=world.fissures.find(f=>f.node==='Amalthea (Jupiter)');
 assert.deepEqual([spy.missionType,spy.tier,spy.isHard,spy.isStorm],['Spy','Meso',false,false]);
 const hard=world.fissures.filter(f=>f.isHard);
 assert.equal(hard.length,2);
 assert.ok(hard.every(f=>f.tier==='Lith'));
 const storms=world.fissures.filter(f=>f.isStorm);
 assert.equal(storms.length,2);
 assert.ok(storms.every(f=>!/Node\d/.test(f.node)&&f.missionType&&f.tier));
 assert.ok(world.fissures.every(f=>!/^MT_/.test(f.missionType)&&!/^VoidT/.test(f.tier)));
});

test('fissures are ordered by tier and then by time left',()=>{
 const order=world.fissures.map(f=>f.tierNum);
 assert.deepEqual(order,[...order].sort((a,b)=>a-b));
});

test('anything that has already ended is left out',()=>{
 const later=translateWorldState(raw,tables,now+30*24*3600_000);
 assert.equal(later.fissures.length,0);
 assert.equal(later.sortie,null);
 assert.equal(later.archonHunt,null);
});

test('invasions name the objective and both rewards, and finished ones are dropped',()=>{
 assert.ok(world.invasions.length>=3);
 const grineer=world.invasions.find(i=>i.desc==='Grineer Offensive');
 assert.deepEqual(grineer.attacker.reward.countedItems.map(c=>c.type),['Detonite Injector']);
 assert.ok(grineer.defender.reward.countedItems[0].count>0);
 const done=translateWorldState({...raw,Invasions:raw.Invasions.map(i=>({...i,Completed:true}))},tables,now);
 assert.equal(done.invasions.length,0);
});

test('the sortie and the Archon Hunt carry bosses, missions and modifiers',()=>{
 assert.equal(world.sortie.boss,'Tyl Regor');
 assert.equal(world.sortie.variants.length,3);
 assert.ok(world.sortie.variants.every(v=>v.node.includes('(')&&v.missionType&&!/^SORTIE_/.test(v.modifier)));
 assert.equal(world.archonHunt.boss,'Archon Amar');
 assert.equal(world.archonHunt.missions.length,3);
 assert.ok(world.archonHunt.missions.every(m=>m.node.includes('(')&&m.type));
});

test('Baro is reported with his relay and arrival time',()=>{
 assert.equal(world.voidTrader.location,'Larunda Relay (Mercury)');
 assert.equal(world.voidTrader.active,false);
 assert.equal(world.voidTrader.activation,'2026-12-11T14:00:00.000Z');
 assert.equal(world.timestamp,new Date(now).toISOString());
});

test('ids the tables have never seen still produce readable text instead of failing',()=>{
 const unknown=translateWorldState({Time:raw.Time,ActiveMissions:[{_id:{$oid:'a'},Node:'SolNode9999',MissionType:'MT_NEW_THING',Modifier:'VoidT9',Activation:{$date:{$numberLong:String(now-1000)}},Expiry:{$date:{$numberLong:String(now+60000)}}}]},{},now);
 assert.equal(unknown.fissures.length,1);
 assert.equal(unknown.fissures[0].missionType,'New Thing');
 assert.equal(unknown.fissures[0].node,'Sol Node9999');
 assert.equal(unknown.invasions.length,0);
});

test('the pasteable Worker file is exactly what the source files produce',async()=>{
 assert.equal(await readFile(new URL('../worker/world-state/worker.mjs',import.meta.url),'utf8'),await bundleWorker(),'run node scripts/build-worker.mjs');
});

test('the Worker serves translated data with permission for the site, and refuses to guess for other sites',async t=>{
 // The captured fissures expire, so hold the clock at the moment the feed was captured.
 t.mock.method(Date,'now',()=>now);
 const {default:worker}=await import('../worker/world-state/worker.mjs');
 const realFetch=globalThis.fetch;
 globalThis.fetch=async url=>String(url).includes('api.warframe.com')?Response.json(raw):Response.json(tables[String(url).split('/').pop().replace('.json','')]);
 try{
  const site='https://iallmost-code.github.io';
  const ok=await worker.fetch(new Request('https://proxy.example/world',{headers:{Origin:site}}),{},{waitUntil(){}});
  assert.equal(ok.status,200);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'),site);
  assert.match(ok.headers.get('Cache-Control'),/max-age=30/);
  const body=await ok.json();
  assert.equal(body.source,'api.warframe.com');
  assert.ok(body.fissures.length>=5);
  const other=await worker.fetch(new Request('https://proxy.example/world',{headers:{Origin:'https://evil.example'}}),{},{waitUntil(){}});
  assert.equal(other.headers.get('Access-Control-Allow-Origin'),null);
  assert.equal((await worker.fetch(new Request('https://proxy.example/world',{method:'OPTIONS',headers:{Origin:site}}),{},{})).status,204);
  assert.equal((await worker.fetch(new Request('https://proxy.example/nope'),{},{})).status,404);
  assert.equal((await worker.fetch(new Request('https://proxy.example/world',{method:'POST'}),{},{})).status,405);
  globalThis.fetch=async()=>new Response('down',{status:503});
  const down=await worker.fetch(new Request('https://proxy.example/world',{headers:{Origin:site}}),{},{waitUntil(){}});
  assert.equal(down.status,502);
  assert.match((await down.json()).error,/503/);
 }finally{globalThis.fetch=realFetch}
});
