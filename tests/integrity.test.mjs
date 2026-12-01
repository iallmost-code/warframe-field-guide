import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {normalize} from '../public/core.mjs';
const dir=new URL('../public/data/',import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL(name+'.json',dir)));
const files=(await readdir(dir)).map(f=>f.replace('.json',''));
const guidePacks=files.filter(f=>f==='guides'||f.endsWith('-guides'));
const routePacks=files.filter(f=>f.endsWith('-acquisition'));
const guides=(await Promise.all(guidePacks.map(read))).flat();
const routes=(await Promise.all(routePacks.map(read))).flat();

test('catalog names are readable item names, never raw game ids',async()=>{
 const catalog=await read('catalog');
 for(const [group,items] of Object.entries(catalog.groups))for(const item of items){
  const tail=String(item.uniqueName??'').split('/').pop();
  const camel=(tail.match(/[A-Z]/g)??[]).length>=2;
  assert.ok(!(camel&&!/\s/.test(item.name)&&item.name.toLowerCase()===tail.toLowerCase()),`${group}: "${item.name}" looks like the raw id ${tail}`);
  assert.notEqual(item.type,'Mod Set Mod',`${item.name} is an internal set-bonus placeholder`);
 }
});

test('guide ids are unique and every guide link and route points at a real guide',()=>{
 const ids=guides.map(g=>g.id);
 assert.equal(new Set(ids).size,ids.length,'duplicate guide ids');
 const known=new Set(ids);
 for(const route of routes)if(route.guideId)assert.ok(known.has(route.guideId),`${route.names[0]} points at missing guide ${route.guideId}`);
});

test('every guide and route keeps its sources, which the page shows in a hidden Sources tab',()=>{
 for(const entry of [...guides,...routes]){
  const label=entry.id??entry.names[0];
  assert.ok(entry.sources?.length>0,`${label} has no sources`);
  for(const source of entry.sources){
   assert.match(source.url,/^https:\/\//,`${label} has a bad source url`);
   assert.ok(source.label?.trim(),`${label} has an unlabeled source`);
  }
 }
});

test('drop chances quoted in routes match the official drop tables',async()=>{
 const drops=await read('drops');
 const chances=new Map(Object.entries(drops.byItem).map(([name,rows])=>[normalize(name),rows.map(r=>r.chance)]));
 let checked=0;
 for(const route of routes){
  const own=route.names.flatMap(n=>chances.get(normalize(n))??[]);
  if(!own.length)continue;
  for(const text of [route.summary,...route.steps])for(const m of text.matchAll(/(?:Stage|Stage \d(?: of \d)?):\s*([\d.]+)%/g)){
   checked++;
   assert.ok(own.some(c=>Math.abs(c-Number(m[1]))<0.051),`${route.names[0]} quotes ${m[1]}% but the official tables do not`);
  }
 }
 assert.ok(checked>0);
});

test('guides and routes never tell the reader to leave for a link',()=>{
 for(const entry of [...guides,...routes]){
  const text=JSON.stringify([entry.summary,entry.steps,entry.sections,entry.description]);
  assert.doesNotMatch(text,/https?:\/\//,`${entry.id??entry.names[0]} has an inline url`);
  assert.doesNotMatch(text,/under review|still being researched/i,`${entry.id??entry.names[0]} admits to being unfinished`);
 }
});

test('purchases from syndicates and vendors are never described as mission drops',()=>{
 const vendors=/^Target (Steel Meridian|Red Veil|New Loka|Arbiters of Hexis|The Perrin Sequence|Cephalon Suda|Cephalon Simaris|Ventkids|Solaris United|NecraLoid|Entrati \(|Ostron \(|Operational Supply|The Quills|Vox Solaris|The Holdfasts)/;
 for(const route of routes)for(const step of route.steps??[])
  assert.doesNotMatch(step,vendors,`${route.names[0]} describes a syndicate purchase as a mission target`);
});

test('every per-roll chance in a generated route matches the official drop tables',async()=>{
 const drops=await read('drops');
 const values=new Map(Object.entries(drops.byItem).map(([name,rows])=>[normalize(name),rows.flatMap(r=>[r.chance,r.overallChance].filter(v=>v!==undefined))]));
 let checked=0;
 for(const route of routes)for(const step of route.steps??[])
  for(const m of step.matchAll(/Target [^·]+? · ([^()]+?(?: \([^)]*\))?) \(([\d.]+)% per listed roll\)/g)){
   const own=values.get(normalize(m[1].trim()))??values.get(normalize(route.names[0]));
   if(!own)continue;
   checked++;
   assert.ok(own.some(v=>Math.abs(v-Number(m[2]))<0.011),`${route.names[0]} quotes ${m[2]}% for ${m[1]}`);
  }
 assert.ok(checked>3000,'expected thousands of checked chances');
});
