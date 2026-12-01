import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';

const directory=new URL('../public/data/',import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL(name,directory),'utf8'));

test('every exported resource has an acquisition route or an explicit availability classification',async()=>{
 const catalog=await read('catalog.json');
 const packs=(await readdir(directory)).filter(name=>name.endsWith('-acquisition.json'));
 const rows=(await Promise.all(packs.map(read))).flat();
 const names=new Set(rows.flatMap(row=>row.names));
 for(const item of catalog.groups.resources)assert.ok(names.has(item.name),item.name);
 const resources=await read('resource-acquisition.json');
 for(const row of resources){
  assert.ok(row.steps.length>=2,row.names.join(', '));
  assert.ok(row.sources.length&&row.sources.every(source=>/^https:\/\//.test(source.url)));
 }
});

test('unknown, removed and internal records are not presented as verified farms',async()=>{
 const rows=await read('resource-acquisition.json');
 const find=name=>rows.find(row=>row.names.includes(name));
 for(const name of ['Cerulean Fungus Extract','Frostcap','Orokin Monitor'])assert.equal(find(name)?.status,'unverified',name);
 for(const name of ['Bracoid','Copernics','DNA Stabilizers'])assert.equal(find(name)?.status,'removed',name);
 for(const name of ['Alertfusionbundlelarge','Dogtag','Elementary, My Dear'])assert.equal(find(name)?.status,'internal',name);
 for(const name of ['Marks Of Valiance','Nightmare Tatters','Volatile Motes'])assert.equal(find(name)?.status,'legacy',name);
 assert.match(find('Frostleaf').steps.join(' '),/hold Collect/i);
 assert.match(find('Synathid Ecosynth Analyzer').steps.join(' '),/400 standing at Solaris United rank 4 Cove/);
});

test('correction routes override ingredient-as-blueprint errors and obsolete vendors',async()=>{
 const rows=await read('resource-acquisition.json');
 for(const name of ['Rubedo','Nano Spores','Polymer Bundle','Titanium','Cubic Diodes','Vitus Essence','Void Traces']){
  const row=rows.find(item=>item.names.includes(name));
  assert.equal(row?.overrides,true,name);
  assert.doesNotMatch(row.summary,/blueprint at the .* Lab/,name);
 }
 const damaged=rows.find(row=>row.names.includes('Damaged Necramech Casing'));
 assert.match(damaged.summary,/Father for 2,000 Entrati standing/);
 const alloy=rows.find(row=>row.names.includes('Adramal Alloy'));
 assert.match(alloy.summary,/Otak.*1,000 standing.*rank 0 Neutral/);
 const research=await read('resource-research.json');
 const catalog=await read('catalog.json');
 assert.equal(research.length,catalog.groups.resources.length);
 for(const row of research)assert.ok(row.acquisitionAudit?.sources?.length,row.name);
 assert.deepEqual(research.filter(row=>row.acquisitionAudit.status==='unverified').map(row=>row.name).sort(),['Cerulean Fungus Extract','Frostcap','Orokin Monitor']);
});
