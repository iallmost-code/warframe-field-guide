// Translates Warframe's raw world state (https://api.warframe.com/cdn/worldState.php) into the shape the site reads
// (the WarframeStat.us shape used by public/live.mjs). Pure functions with no I/O, so tests can run them directly.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WEEK = 7 * 24 * HOUR;

const factions = {
  FC_GRINEER: 'Grineer', FC_CORPUS: 'Corpus', FC_INFESTATION: 'Infested', FC_OROKIN: 'Orokin', FC_SENTIENT: 'Sentient',
  FC_NARMER: 'Narmer', FC_MURMUR: 'Murmur', FC_SCALDRA: 'Scaldra', FC_TECHROT: 'Techrot', FC_DUVIRI: 'Duviri', FC_ORPHIX: 'Orphix',
};

// Raw feeds wrap numbers and dates ({ $date: { $numberLong } }, { $oid }). These unwrap them.
const millis = value => {
  const raw = value?.$date?.$numberLong ?? value?.$date ?? value?.$numberLong ?? value;
  const result = Number(raw);
  return Number.isFinite(result) ? result : NaN;
};
const iso = value => {
  const ms = millis(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
};
const idOf = value => value?.$oid ?? (typeof value === 'string' ? value : undefined);
const humanize = text => String(text ?? '').replace(/^.*[/_]/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();

function makeLookup(tables) {
  const node = key => {
    const entry = tables.nodes[key];
    return { name: entry?.value ?? String(key ?? 'Unknown'), enemy: entry?.enemy, type: entry?.type };
  };
  const mission = key => tables.missionTypes[key] ?? humanize(String(key ?? '').replace(/^MT_/, '').toLowerCase().replace(/(^|_)(\w)/g, (_, __, c) => c.toUpperCase()));
  const item = path => {
    const hit = tables.names[String(path).toLowerCase()];
    return (typeof hit === 'string' ? hit : hit?.value) ?? humanize(path);
  };
  const faction = key => factions[key] ?? humanize(String(key ?? '').replace(/^FC_/, '').toLowerCase().replace(/^./, c => c.toUpperCase()));
  return { node, mission, item, faction, tables };
}

export function translateFissures(raw, lookup) {
  const rows = [];
  for (const entry of raw.ActiveMissions ?? []) {
    const tier = lookup.tables.tiers[entry.Modifier];
    const node = lookup.node(entry.Node);
    const mission = lookup.mission(entry.MissionType);
    rows.push({
      id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry),
      node: node.name, missionType: mission, missionTypeKey: mission, enemy: node.enemy, enemyKey: node.enemy, nodeKey: node.name,
      tier: tier?.name ?? entry.Modifier, tierNum: tier?.num ?? 0, isStorm: false, isHard: Boolean(entry.Hard),
    });
  }
  // Railjack Void Storms carry their tier in ActiveMissionTier; the mission type comes from the node itself.
  for (const entry of raw.VoidStorms ?? []) {
    const tier = lookup.tables.tiers[entry.ActiveMissionTier];
    const node = lookup.node(entry.Node);
    rows.push({
      id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry),
      node: node.name, missionType: node.type, missionTypeKey: node.type, enemy: node.enemy, enemyKey: node.enemy, nodeKey: node.name,
      tier: tier?.name ?? entry.ActiveMissionTier, tierNum: tier?.num ?? 0, isStorm: true, isHard: false,
    });
  }
  return rows.sort((a, b) => a.tierNum - b.tierNum || Date.parse(a.expiry) - Date.parse(b.expiry));
}

function reward(value, lookup) {
  const source = Array.isArray(value) ? {} : value ?? {};
  return {
    items: (source.items ?? []).map(path => lookup.item(path)),
    countedItems: (source.countedItems ?? []).map(entry => {
      const name = lookup.item(entry.ItemType);
      return { uniqueName: entry.ItemType, type: name, key: name, count: entry.ItemCount ?? 1 };
    }),
    credits: source.credits ?? 0,
  };
}

export function translateInvasions(raw, lookup) {
  return (raw.Invasions ?? []).map(entry => {
    const vsInfestation = entry.Faction === 'FC_INFESTATION';
    const goal = Number(entry.Goal) || 0;
    const count = Number(entry.Count) || 0;
    const loc = lookup.tables.names[String(entry.LocTag ?? '').toLowerCase()];
    const node = lookup.node(entry.Node);
    return {
      id: idOf(entry._id), activation: iso(entry.Activation), node: node.name, nodeKey: node.name,
      desc: (typeof loc === 'string' ? loc : loc?.value) ?? 'Invasion',
      attacker: { reward: reward(entry.AttackerReward, lookup), faction: lookup.faction(entry.Faction), factionKey: lookup.faction(entry.Faction) },
      defender: { reward: reward(entry.DefenderReward, lookup), faction: lookup.faction(entry.DefenderFaction), factionKey: lookup.faction(entry.DefenderFaction) },
      vsInfestation, count, requiredRuns: goal,
      completion: goal ? Math.max(0, Math.min(100, vsInfestation ? count / goal * 100 : (1 + count / goal) * 50)) : 0,
      completed: Boolean(entry.Completed),
    };
  });
}

export function translateSortie(raw, lookup) {
  const entry = raw.Sorties?.[0];
  if (!entry) return undefined;
  const { modifierTypes, modifierDescriptions, bosses } = lookup.tables.sortie;
  const boss = bosses[entry.Boss];
  return {
    id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry), rewardPool: 'Sortie Rewards',
    variants: (entry.Variants ?? []).map(variant => {
      const node = lookup.node(variant.node);
      const mission = lookup.mission(variant.missionType);
      return {
        missionType: mission, missionTypeKey: mission, modifier: modifierTypes[variant.modifierType] ?? humanize(variant.modifierType),
        modifierDescription: modifierDescriptions[variant.modifierType] ?? '', node: node.name, nodeKey: node.name,
      };
    }),
    missions: [], boss: boss?.name ?? humanize(entry.Boss), faction: boss?.faction, factionKey: boss?.faction,
  };
}

export function translateArchonHunt(raw, lookup) {
  const entry = raw.LiteSorties?.[0];
  if (!entry) return undefined;
  const boss = lookup.tables.sortie.bosses[entry.Boss];
  return {
    id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry), rewardPool: 'Archon Sortie Rewards', variants: [],
    missions: (entry.Missions ?? []).map(mission => {
      const node = lookup.node(mission.node);
      const type = lookup.mission(mission.missionType);
      return { node: node.name, nodeKey: node.name, type, typeKey: type };
    }),
    boss: boss?.name ?? humanize(entry.Boss), faction: boss?.faction, factionKey: boss?.faction,
  };
}

export function translateAlerts(raw, lookup) {
  return (raw.Alerts ?? []).map(entry => {
    const info = entry.MissionInfo ?? {};
    const node = lookup.node(info.location);
    const type = lookup.mission(info.missionType);
    const description = lookup.tables.names[String(info.descText ?? '').toLowerCase()];
    return {
      id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry),
      mission: {
        description: (typeof description === 'string' ? description : description?.value) ?? 'Alert', node: node.name, nodeKey: node.name,
        type, typeKey: type, faction: lookup.faction(info.faction), reward: reward(info.missionReward, lookup),
        minEnemyLevel: info.minEnemyLevel, maxEnemyLevel: info.maxEnemyLevel,
      },
    };
  });
}

export function translateVoidTrader(raw, lookup, now) {
  const entry = raw.VoidTraders?.[0];
  if (!entry) return undefined;
  const activation = millis(entry.Activation);
  const expiry = millis(entry.Expiry);
  return {
    id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry), character: "Baro Ki'Teer",
    location: lookup.node(entry.Node).name, active: activation <= now && now < expiry,
    inventory: (entry.Manifest ?? []).map(row => ({ item: lookup.item(row.ItemType), ducats: row.PrimePrice ?? 0, credits: row.RegularPrice ?? 0 })),
  };
}

// Nightwave standing values: dailies 1,000, weeklies 4,500 and Elite weeklies 7,000.
export function translateNightwave(raw, lookup) {
  const season = raw.SeasonInfo;
  if (!season) return undefined;
  return {
    id: 'nightwave' + millis(season.Expiry), activation: iso(season.Activation), expiry: iso(season.Expiry), season: season.Season, phase: season.Phase,
    activeChallenges: (season.ActiveChallenges ?? []).map(entry => {
      const hit = lookup.tables.names[String(entry.Challenge ?? '').toLowerCase()];
      const isElite = /\/WeeklyHard\//i.test(entry.Challenge);
      const fallback = humanize(entry.Challenge).replace(/^Season (Daily|Weekly Hard|Weekly)\s*/i, '');
      return {
        id: idOf(entry._id), activation: iso(entry.Activation), expiry: iso(entry.Expiry), isDaily: Boolean(entry.Daily), isElite, isPermanent: false,
        title: (typeof hit === 'string' ? hit : hit?.value) ?? fallback, desc: hit?.desc ?? '', reputation: entry.Daily ? 1000 : isElite ? 7000 : 4500,
      };
    }),
  };
}

// --- Cycles -----------------------------------------------------------------------------------------------------
// Cetus, Cambion Drift and Zariman follow the 150-minute grid that the Cetus bounty reset sits on. The feed's bounty
// expiry runs a few seconds past the cycle boundary, so it is floored to the minute (what WarframeStat.us reports too).
// Cycles with no feed field are computed from a fixed anchor taken from observed boundaries.
const CETUS_CYCLE = 150 * MINUTE;
const CETUS_DAY = 100 * MINUTE;
const ZARIMAN_ANCHOR = Date.parse('2026-12-01T13:35:00Z'); // a Grineer period ended here
const VALLIS_ANCHOR = Date.parse('2026-11-30T16:40:08Z'); // a cold period ended (warm began) here
const VALLIS_CYCLE = 1600_000;
const VALLIS_WARM = 400_000;
const EARTH_ANCHOR = Date.parse('2026-12-01T12:00:00.366Z'); // night began here
const DUVIRI_MOODS = ['sorrow', 'fear', 'joy', 'anger', 'envy'];
const DUVIRI_ANCHOR = Date.parse('2026-12-01T12:00:00Z'); // joy began here
const STEEL_ANCHOR = Date.parse('2026-11-30T00:00:00Z'); // the week when the reward was 3x Forma
const STEEL_ANCHOR_INDEX = 3;

const STEEL_ROTATION = [
  { name: 'Umbra Forma Blueprint', cost: 150 }, { name: '50,000 Kuva', cost: 55 }, { name: 'Kitgun Riven Mod', cost: 75 }, { name: '3x Forma', cost: 75 },
  { name: 'Zaw Riven Mod', cost: 75 }, { name: '30,000 Endo', cost: 150 }, { name: 'Rifle Riven Mod', cost: 75 }, { name: 'Shotgun Riven Mod', cost: 75 },
];

const mod = (value, size) => ((value % size) + size) % size;
const stamp = ms => new Date(ms).toISOString();

export function translateCycles(raw, now) {
  const syndicates = Object.fromEntries((raw.SyndicateMissions ?? []).map(entry => [entry.Tag, millis(entry.Expiry)]));
  const gridEnd = (expiry, fallbackAnchor) => {
    const reference = Number.isFinite(expiry) ? Math.floor(expiry / MINUTE) * MINUTE : fallbackAnchor;
    return reference + Math.ceil((now - reference) / CETUS_CYCLE) * CETUS_CYCLE;
  };
  const cycles = {};

  const cetusEnd = gridEnd(syndicates.CetusSyndicate, ZARIMAN_ANCHOR);
  const start = cetusEnd - CETUS_CYCLE;
  const isDay = now < start + CETUS_DAY;
  const activation = stamp(isDay ? start : start + CETUS_DAY);
  const expiry = stamp(isDay ? start + CETUS_DAY : cetusEnd);
  cycles.cetusCycle = { id: 'cetusCycle' + Date.parse(expiry), activation, expiry, isDay, state: isDay ? 'day' : 'night', isCetus: true };
  cycles.cambionCycle = { id: 'cambionCycle' + Date.parse(expiry), activation, expiry, state: isDay ? 'fass' : 'vome' };

  const zarimanEnd = gridEnd(syndicates.ZarimanSyndicate, ZARIMAN_ANCHOR);
  const corpus = mod(Math.round((zarimanEnd - ZARIMAN_ANCHOR) / CETUS_CYCLE), 2) === 1;
  cycles.zarimanCycle = { id: 'zarimanCycle' + zarimanEnd, activation: stamp(zarimanEnd - CETUS_CYCLE), expiry: stamp(zarimanEnd), isCorpus: corpus, state: corpus ? 'corpus' : 'grineer' };

  const into = mod(now - VALLIS_ANCHOR, VALLIS_CYCLE);
  const warm = into < VALLIS_WARM;
  const vallisStart = now - into;
  cycles.vallisCycle = {
    id: 'vallisCycle' + (vallisStart + (warm ? VALLIS_WARM : VALLIS_CYCLE)), activation: stamp(warm ? vallisStart : vallisStart + VALLIS_WARM),
    expiry: stamp(warm ? vallisStart + VALLIS_WARM : vallisStart + VALLIS_CYCLE), isWarm: warm, state: warm ? 'warm' : 'cold',
  };

  const earthInto = mod(now - EARTH_ANCHOR, 8 * HOUR);
  const night = earthInto < 4 * HOUR;
  const earthStart = now - earthInto + (night ? 0 : 4 * HOUR);
  cycles.earthCycle = { id: 'earthCycle' + (earthStart + 4 * HOUR), activation: stamp(earthStart), expiry: stamp(earthStart + 4 * HOUR), isDay: !night, state: night ? 'night' : 'day' };

  const slot = Math.floor((now - DUVIRI_ANCHOR) / (2 * HOUR));
  const moodStart = DUVIRI_ANCHOR + slot * 2 * HOUR;
  const mood = DUVIRI_MOODS[mod(slot + 2, DUVIRI_MOODS.length)];
  cycles.duviriCycle = { id: 'duviriCycle' + mood + (moodStart + 2 * HOUR), activation: stamp(moodStart), expiry: stamp(moodStart + 2 * HOUR), state: mood };
  return cycles;
}

export function translateSteelPath(now) {
  const week = Math.floor((now - STEEL_ANCHOR) / WEEK);
  const start = STEEL_ANCHOR + week * WEEK;
  return {
    currentReward: STEEL_ROTATION[mod(STEEL_ANCHOR_INDEX + week, STEEL_ROTATION.length)],
    activation: stamp(start), expiry: stamp(start + WEEK - 1000), rotation: STEEL_ROTATION,
  };
}

export function translateWorldState(raw, tables, now = Date.now()) {
  const timestamp = iso(raw.Time * 1000);
  if (!timestamp) throw new Error('World state is missing its time');
  const lookup = makeLookup(tables);
  return {
    timestamp, buildLabel: raw.BuildLabel, source: 'api.warframe.com',
    fissures: translateFissures(raw, lookup),
    invasions: translateInvasions(raw, lookup),
    alerts: translateAlerts(raw, lookup),
    sortie: translateSortie(raw, lookup),
    archonHunt: translateArchonHunt(raw, lookup),
    nightwave: translateNightwave(raw, lookup),
    voidTrader: translateVoidTrader(raw, lookup, now),
    steelPath: translateSteelPath(now),
    ...translateCycles(raw, now),
  };
}
