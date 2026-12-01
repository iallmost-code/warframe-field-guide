import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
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
test('resource source audit covers every catalog resource without excessive source quotation',async()=>{
 const catalog=await read('catalog');const research=await read('resource-research');
 assert.equal(new Set(research.map(r=>r.name)).size,catalog.groups.resources.length);
 for(const item of catalog.groups.resources)assert.ok(research.some(r=>r.name===item.name),item.name);
 for(const row of research)assert.ok((row.excerpt??'').replace(/ …$/,'').split(/\s+/).filter(Boolean).length<=25,row.name);
});
