import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {acquisitionPacks,acquisitionIndex} from '../public/knowledge.mjs';
import {normalize} from '../public/core.mjs';
const read=async name=>JSON.parse(await readFile(new URL('../public/data/'+name+'.json',import.meta.url)));
test('Maw feeding and resource processing retain actionable acquisition routes',async()=>{
 const routes=(await Promise.all(acquisitionPacks.map(p=>read(p+'-acquisition')))).flat();
 const index=acquisitionIndex(routes);
 for(const name of ['Maw Fang','Ariette Scale','Nacreous Pebble','Adramalium','Amarast','Fish Oil','Adramal Alloy']){
  const methods=index.get(normalize(name));
  assert.ok(methods?.some(method=>method.steps.length>=3),name);
 }
 assert.match(index.get('maw fang').map(m=>m.steps.join(' ')).join(' '),/The Duviri Experience/);
});
test('every catalog resource has a self-contained route written in the guide itself',async()=>{
 const catalog=await read('catalog');
 const routes=(await Promise.all(acquisitionPacks.map(p=>read(p+'-acquisition')))).flat();
 const index=acquisitionIndex(routes);
 for(const item of catalog.groups.resources){
  const methods=index.get(normalize(item.name));
  assert.ok(methods?.length,`${item.name} has no route`);
  const text=methods.map(m=>[m.summary,...m.steps].join(' ')).join(' ');
  assert.ok(text.split(/\s+/).length>=18,`${item.name} route is too thin`);
  assert.doesNotMatch(text,/under review|read the item/i,item.name);
 }
});
test('resource routes are the current output of the generator and list sources only as hidden-tab links',async()=>{
 const {buildRoutes}=await import('../scripts/build-resource-routes.mjs');
 const files=(await readdir(new URL('../public/data/',import.meta.url))).filter(f=>f.endsWith('-acquisition.json')&&f!=='resource-acquisition.json');
 const written=new Set();
 for(const f of files)for(const r of await read(f.replace('.json','')))for(const n of r.names)written.add(normalize(n));
 const notes=JSON.parse(await readFile(new URL('../scripts/resource-notes.json',import.meta.url)));
 const fresh=await buildRoutes({catalog:await read('catalog'),drops:await read('drops'),research:await read('resource-research'),notes,written});
 assert.deepEqual(fresh,await read('resource-acquisition'),'run node scripts/build-resource-routes.mjs');
 for(const route of fresh){
  assert.ok(route.sources.length>0,route.names[0]);
  for(const step of [route.summary,...route.steps])assert.doesNotMatch(step,/https?:\/\//,route.names[0]);
 }
});
