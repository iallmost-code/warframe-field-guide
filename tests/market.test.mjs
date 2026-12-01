import test from 'node:test';
import assert from 'node:assert/strict';
import { marketSampleFreshness } from '../public/live.mjs';

test('market samples disclose stale per-item age even when the publication is newer', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  assert.deepEqual(marketSampleFreshness('2026-12-01T11:30:00Z', now), {stale:false,label:'Sample · less than an hour old'});
  assert.deepEqual(marketSampleFreshness('2026-12-01T04:00:00Z', now), {stale:true,label:'Stale sample · 8 hours old'});
  assert.deepEqual(marketSampleFreshness('2026-10-22T12:00:00Z', now), {stale:true,label:'Stale sample · 40 days old'});
  assert.deepEqual(marketSampleFreshness('invalid', now), {stale:true,label:'Sample time unknown'});
});

import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

test('blocked market refresh preserves a newer published snapshot before contacting provider', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'wf-market-test-'));
  t.after(async () => {
    assert.ok(resolve(folder).startsWith(resolve(tmpdir()) + sep));
    await rm(folder, {recursive:true,force:true});
  });
  await mkdir(join(folder,'scripts'));
  await mkdir(join(folder,'public','data'),{recursive:true});
  await writeFile(join(folder,'scripts','market.mjs'),await readFile(new URL('../scripts/market.mjs',import.meta.url)));
  const old = {updatedAt:'2026-10-22T12:00:00Z',items:[{slug:'ash_prime_set',sampledAt:'2026-10-22T12:00:00Z',ask:99}]};
  const remote = {updatedAt:'2026-12-01T12:00:00Z',items:[{slug:'ash_prime_set',sampledAt:'2026-12-01T12:00:00Z',ask:50}]};
  const file = join(folder,'public','data','market.json');
  await writeFile(file,JSON.stringify(old));
  const mock = `globalThis.fetch = async url => String(url).startsWith('https://previous.invalid/') ? new Response(${JSON.stringify(JSON.stringify(remote))},{status:200}) : new Response('blocked',{status:403});`;
  const result = spawnSync(process.execPath,['--import','data:text/javascript,' + encodeURIComponent(mock),join(folder,'scripts','market.mjs')],{env:{...process.env,PREVIOUS_MARKET_URL:'https://previous.invalid/market.json'},encoding:'utf8'});
  assert.equal(result.status,1);
  assert.match(result.stderr,/Market returned 403/);
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),remote);
});
