import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeWorldEntries} from '../public/live.mjs';
const now=Date.parse('2026-11-30T12:00:00Z');
test('the world page hides entries that have ended, finished or not started',()=>{
 const rows=[
  {id:'running',activation:'2026-11-30T11:00:00Z',expiry:'2026-11-30T13:00:00Z'},
  {id:'ended',expiry:'2026-11-30T11:00:00Z'},
  {id:'done',completed:true,expiry:'2026-11-30T13:00:00Z'},
  {id:'later',activation:'2026-11-30T12:30:00Z',expiry:'2026-11-30T14:00:00Z'},
  {id:'open-ended'},
 ];
 assert.deepEqual(activeWorldEntries(rows,now).map(row=>row.id),['running','open-ended']);
 assert.deepEqual(activeWorldEntries(undefined,now),[]);
});
