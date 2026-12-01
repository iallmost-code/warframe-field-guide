import {test} from 'node:test';
import assert from 'node:assert/strict';
import {missionRegion,worldActivities} from '../public/world-chart.mjs';
const now=Date.parse('2026-11-30T12:00:00Z');
test('Star Chart uses exact region labels and suppresses expired or completed activities',()=>{
 assert.equal(missionRegion('Earthward Station (Europa)'),'Europa');
 const expiry='2026-11-30T13:00:00Z';
 const past='2026-11-30T11:00:00Z';
 const rows=worldActivities({fissures:[{node:'Earthward Station (Europa)',tier:'Neo',missionType:'Defense',expiry},{node:'Old (Earth)',expiry:past}],invasions:[{node:'Complete (Mars)',completed:true}],sortie:{expiry:past,variants:[{node:'Old Sortie (Earth)'}]},archonHunt:{expiry,missions:[{node:'Hunt (Mars)',type:'Archon'}]}},now);
 assert.deepEqual(rows.map(row=>[row.region,row.kind]),[['Europa','fissure'],['Mars','archon']]);
});
