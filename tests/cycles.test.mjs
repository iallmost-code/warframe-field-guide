import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectCycle,projectCambion,worldCycles} from '../public/cycles.mjs';
const at=text=>Date.parse(text);

test('a running cycle is left exactly as the provider reported it',()=>{
 const cycle={state:'Day',expiry:'2026-12-01T14:00:00.000Z'};
 assert.deepEqual(projectCycle('cetus',cycle,at('2026-12-01T13:00:00Z')),{state:'day',expiry:cycle.expiry,projected:false});
});

test('Cetus rolls forward through its 100 minute day and 50 minute night',()=>{
 const stalled={state:'day',expiry:'2026-12-01T12:45:00.000Z'};
 assert.deepEqual(projectCycle('cetus',stalled,at('2026-12-01T13:00:00Z')),{state:'night',expiry:'2026-12-01T13:35:00.000Z',projected:true});
 assert.deepEqual(projectCycle('cetus',stalled,at('2026-12-01T14:00:00Z')),{state:'day',expiry:'2026-12-01T15:15:00.000Z',projected:true});
});

test('Orb Vallis rolls forward through 6m40s warm and 20m cold using the stalled feed from 12:46:48',()=>{
 const stalled={state:'warm',expiry:'2026-12-01T12:46:48.000Z'};
 assert.deepEqual(projectCycle('vallis',stalled,at('2026-12-01T13:34:46Z')),{state:'warm',expiry:'2026-12-01T13:40:08.000Z',projected:true});
 assert.equal(projectCycle('vallis',stalled,at('2026-12-01T13:20:00Z')).state,'cold');
});

test('Cambion Drift follows the Plains of Eidolon',()=>{
 const now=at('2026-12-01T13:00:00Z');
 const cetus=projectCycle('cetus',{state:'day',expiry:'2026-12-01T12:45:00.000Z'},now);
 const cambion=projectCambion({state:'fass',expiry:'2026-12-01T12:45:00.000Z'},cetus,now);
 assert.deepEqual(cambion,{state:'vome',expiry:cetus.expiry,projected:true});
 assert.equal(projectCambion({state:'vome',expiry:'2026-12-01T12:45:00.000Z'},projectCycle('cetus',{state:'night',expiry:'2026-12-01T12:45:00.000Z'},now),now).state,'fass');
});

test('Zariman swaps factions every 150 minutes',()=>{
 const stalled={state:'grineer',isCorpus:false,expiry:'2026-12-01T13:35:00.000Z'};
 assert.deepEqual(projectCycle('zariman',stalled,at('2026-12-01T13:40:00Z')),{state:'corpus',expiry:'2026-12-01T16:05:00.000Z',projected:true});
});

test('cycles with no fixed loop, unknown states and very old data are reported as pending, never guessed',()=>{
 const now=at('2026-12-01T13:00:00Z');
 assert.equal(projectCycle('duviri',{state:'joy',expiry:'2026-12-01T12:00:00Z'},now).pending,true);
 assert.equal(projectCycle('cetus',{state:'dusk',expiry:'2026-12-01T12:00:00Z'},now).pending,true);
 assert.equal(projectCycle('cetus',{state:'day',expiry:'2026-11-29T12:00:00Z'},now).pending,true);
 assert.equal(projectCycle('cetus',{state:'day',expiry:'not a date'},now),null);
});

test('worldCycles lists Earth, the open worlds, Duviri and Zariman in a fixed order',()=>{
 const now=at('2026-12-01T13:00:00Z');
 const rows=worldCycles({earthCycle:{state:'night',expiry:'2026-12-01T16:00:00Z'},cetusCycle:{state:'day',expiry:'2026-12-01T12:45:00Z'},vallisCycle:{state:'warm',expiry:'2026-12-01T12:46:48Z'},cambionCycle:{state:'fass',expiry:'2026-12-01T12:45:00Z'},duviriCycle:{state:'joy',expiry:'2026-12-01T14:00:00Z'},zarimanCycle:{state:'grineer',expiry:'2026-12-01T13:35:00Z'}},now);
 assert.deepEqual(rows.map(row=>row.label),['Earth','Cetus','Orb Vallis','Cambion Drift','Duviri','Zariman']);
 assert.ok(rows.every(row=>!row.pending),'nothing should be left pending in this case');
});
