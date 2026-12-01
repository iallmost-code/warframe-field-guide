import test from 'node:test';
import assert from 'node:assert/strict';
import * as player from '../public/player.mjs';

const frame = { id: 'volt', name: 'Volt', category: 'Warframes' };
const weapon = { id: 'braton', name: 'Braton', category: 'Primary', type: 'Rifle', masteryReq: 0 };
const kuva = { id: 'kuva-karak', name: 'Kuva Karak', category: 'Primary', type: 'Rifle' };
const serration = { id: 'serration', name: 'Serration', polarity: 'madurai', baseDrain: 4, fusionLimit: 10, type: 'Rifle Mod', levelStats: [{ stats: ['+15% Damage'] }] };
const stance = { id: 'iron-phoenix', name: 'Iron Phoenix', baseDrain: 2, fusionLimit: 3, type: 'Sword Stance', polarity: 'madurai' };
const catalog = {groups: {warframes: [frame], weapons: [weapon, kuva], mods: [serration, stance]}};

test('capacity follows doubled item or Mastery capacity and rank-40 Forma limits', () => {
  assert.equal(player.baseCapacity({ rank: 0, mastery: 4, doubled: false }), 17);
  assert.equal(player.baseCapacity({ rank: 20, mastery: 4, doubled: false }), 25);
  assert.equal(player.baseCapacity({ rank: 5, mastery: 36, doubled: true }), 60);
  assert.equal(player.baseCapacity({ rank: 31, mastery: 36, doubled: true, rankCap: 34 }), 68);
  assert.equal(player.baseCapacity({ rank: 40, mastery: 0, doubled: true, rankCap: 40 }), 80);
  assert.equal(player.buildRankCap(kuva, 2), 34);
  assert.equal(player.buildRankCap(frame, 5), 30);
});

test('normal drain and capacity-adding Aura or Stance use their own polarity rules', () => {
  assert.equal(player.modDrain(serration, 10, 'madurai'), 7);
  assert.equal(player.modDrain(serration, 10, 'vazarin'), 18);
  assert.equal(player.modDrain(serration, 0, 'none'), 4);
  assert.equal(player.modDrain(serration, 0, 'omni'), 2);
  assert.equal(player.modDrain(stance, 3, 'madurai', true), -10);
  assert.equal(player.modDrain(stance, 3, 'vazarin', true), -4);
});

test('compatibility distinguishes rifle, shotgun, and weapon-specific mods', () => {
  assert.equal(player.canEquipMod(weapon, serration, 'regular'), true);
  assert.equal(player.canEquipMod({...weapon, type: 'Shotgun'}, serration, 'regular'), false);
  assert.equal(player.canEquipMod({...weapon, category: 'Secondary'}, serration, 'regular'), false);
  assert.equal(player.canEquipMod(weapon, {...serration, type: 'Braton'}, 'regular'), true);
  assert.equal(player.canEquipMod(weapon, {...serration, type: 'Boltor'}, 'regular'), false);
  assert.equal(player.canEquipMod({...weapon, category: 'Melee', type: 'Sword'}, stance, 'stance'), true);
});

test('weapon estimate stacks same-stat bonuses additively, then scales damage and crit separately', () => {
  const base = { totalDamage: 40, criticalChance: 0.2, criticalMultiplier: 2, statusChance: 0.1, fireRate: 2 };
  const result = player.estimateWeapon(base, ['+100% Damage','+50% Damage','+50% Critical Chance','+100% Critical Damage','+25% Status Chance','+100% Multishot','+50% Heat','+50% Fire Rate','On Kill: +600% Damage']);
  assert.equal(result.damage, 150);
  assert.equal(result.multishot, 2);
  assert.equal(result.criticalMultiplier, 4);
  assert.equal(result.statusChance, 0.125);
  assert.equal(result.rate, 3);
  assert.ok(Math.abs(result.average - 570) < 1e-10);
});

test('mastery uses the highest rank and excludes exalted weapons', () => {
  const exalted = {id:'exalted', name:'Exalted Blade', category:'Melee', exalted:true};
  const result = player.masteryTotals([frame, weapon, kuva, exalted], {
    volt: {rank:30, owned:false}, braton:{rank:12, owned:true}, 'kuva-karak':{rank:48, owned:true}, exalted:{rank:30, owned:true}
  });
  assert.deepEqual(result, { earned: 11200, available: 13000, mastered: 2, total: 3, owned: 2 });
});

test('explicitly rankable modular parts grant points and Necramechs earn 200 per rank', () => {
  const prism = {id:'prism', name:'Mote Prism', type:'Amp Component', masterable:true};
  const grip = {id:'grip', name:'Lovis', type:'Kitgun Component', masterable:false};
  const necramech = {id:'voidrig', name:'Voidrig', category:'Warframes', type:'Necramech', masterable:true};
  assert.deepEqual(player.masteryTotals([prism,grip,necramech], {
    prism:{rank:30,owned:true}, grip:{rank:30,owned:true}, voidrig:{rank:37,owned:true}
  }),{ earned:10400, available:11000, mastered:1, total:2, owned:2 });
});

test('build backup validates equipment, mod compatibility, slot count, and ranks', () => {
  const input = {version:1, kind:'builds', builds:[{
    name:' Steel Path ', itemId:'braton', rank:54, mastery:0, forma:0, doubled:true,
    slots:[{modId:'serration', rank:99, polarity:'madurai'},{modId:'iron-phoenix', rank:3, polarity:'madurai'}]
  }]};
  const result = player.parseBackup(JSON.stringify(input), 'builds', catalog);
  assert.equal(result.builds[0].name, 'Steel Path');
  assert.equal(result.builds[0].rank, 30);
  assert.deepEqual(result.builds[0].slots[0], {modId:'serration', rank:10, polarity:'madurai'});
  assert.equal(result.builds[0].slots[1].modId, '');
  assert.equal(result.builds[0].slots.length, 8);
  assert.throws(() => player.parseBackup(JSON.stringify({...input, version:2}), 'builds', catalog), /version/i);
});

test('mastery backup preserves explicit unowned historical ranks and clamps overlevels', () => {
  const input = {version:1, kind:'mastery', records:{volt:{owned:false,rank:99}, 'kuva-karak':{owned:true,rank:38}, unknown:{owned:true,rank:30}}};
  const result = player.parseBackup(JSON.stringify(input), 'mastery', catalog);
  assert.deepEqual({...result.records}, {volt:{owned:false,rank:30}, 'kuva-karak':{owned:true,rank:38}});
  assert.throws(() => player.parseBackup(JSON.stringify({version:1,kind:'mastery',records:[]}), 'mastery', catalog), /format/i);
});

test('Necramech build backups preserve all twelve regular mod slots', () => {
  const mech = {id:'voidrig',name:'Voidrig',category:'Warframes',type:'Necramech',masterable:true};
  const mechMod = {id:'mech-mod',name:'Necramech Intensify',type:'Necramech Mod',compatName:'Necramech',baseDrain:4,fusionLimit:5};
  const source = {version:1,kind:'builds',builds:[{name:'Mech',itemId:mech.id,slots:Array.from({length:12},(_,i)=>i===11 ? {modId:mechMod.id,rank:5} : {})}]};
  const result = player.parseBackup(JSON.stringify(source),'builds',{groups:{warframes:[mech],mods:[mechMod]}});
  assert.equal(result.builds[0].slots.length,12);
  assert.equal(result.builds[0].slots[11].modId,mechMod.id);
});

test('build imports reject mutually exclusive mod variants while retaining independent bonuses', () => {
  const amalgam = {...serration,id:'amalgam',name:'Amalgam Serration'};
  const split = {...serration,id:'split',name:'Split Chamber'};
  const galvanized = {...serration,id:'galvanized',name:'Galvanized Chamber'};
  const vigilante = {...serration,id:'vigilante',name:'Vigilante Armaments'};
  const source = {version:1,kind:'builds',builds:[{name:'Rifle',itemId:weapon.id,slots:[serration,amalgam,split,galvanized,vigilante].map(mod=>({modId:mod.id,rank:1}))}]};
  const result = player.parseBackup(JSON.stringify(source),'builds',{groups:{weapons:[weapon],mods:[serration,amalgam,split,galvanized,vigilante]}});
  assert.deepEqual(result.builds[0].slots.slice(0,5).map(s=>s.modId),['serration','','split','','vigilante']);
});

test('catalog elemental color tags are parsed and conditional bonuses remain excluded', () => {
  const result = player.estimateWeapon({totalDamage:100,criticalChance:0,criticalMultiplier:2},['+90% <DT_ELECTRICITY_COLOR>Electricity','On Kill:\\n+600% Damage','+30% Multishot for 20s.']);
  assert.equal(result.damage,190);
  assert.equal(result.multishot,1);
});
