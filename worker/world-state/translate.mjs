// Turns Warframe's own world-state feed (https://api.warframe.com/cdn/worldState.php) into the shape the World page reads.
// Internal ids become names through the data-only tables in WFCD/warframe-worldstate-data. No dependencies, so the same
// file runs in the Cloudflare Worker and in the tests.

const factions = {
  FC_GRINEER: 'Grineer', FC_CORPUS: 'Corpus', FC_INFESTATION: 'Infested', FC_OROKIN: 'Orokin', FC_CORRUPTED: 'Corrupted',
  FC_NARMER: 'Narmer', FC_SENTIENT: 'Sentient', FC_MURMUR: 'Murmur', FC_SCALDRA: 'Scaldra', FC_TECHROT: 'Techrot',
};

const toDate = value => {
  const ms = Number(value?.$date?.$numberLong ?? value?.$date ?? value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
};

const words = text => String(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim();
const humanize = path => words(String(path).split('/').pop());

export function translateWorldState(raw, tables = {}, now = Date.now()) {
  const { solNodes = {}, missionTypes = {}, fissureModifiers = {}, sortieData = {}, languages = {} } = tables;
  // The language table mixes upper and lower case keys, so index it by lower case once.
  const names = new Map(Object.entries(languages).map(([key, entry]) => [key.toLowerCase(), entry?.value]));
  const name = path => (path ? names.get(String(path).toLowerCase()) : undefined);
  const node = key => solNodes[key]?.value ?? humanize(key ?? 'Unknown');
  const mission = key => missionTypes[key]?.value ?? words(String(key ?? '').replace(/^MT_/, '').toLowerCase().replace(/(^|_)(\w)/g, (_, space, letter) => (space ? ' ' : '') + letter.toUpperCase()));
  const running = entry => {
    const start = Date.parse(toDate(entry.Activation));
    const end = Date.parse(toDate(entry.Expiry));
    return (!Number.isFinite(start) || start <= now) && (!Number.isFinite(end) || end > now);
  };
  const reward = value => {
    if (!value || Array.isArray(value)) return undefined;
    const out = {};
    if (value.credits) out.credits = value.credits;
    const items = (value.items ?? []).map(path => name(path) ?? humanize(path));
    if (items.length) out.items = items;
    const counted = (value.countedItems ?? []).map(entry => ({ count: entry.ItemCount, type: name(entry.ItemType) ?? humanize(entry.ItemType) }));
    if (counted.length) out.countedItems = counted;
    return Object.keys(out).length ? out : undefined;
  };

  const fissures = [];
  for (const entry of raw.ActiveMissions ?? []) {
    if (!running(entry)) continue;
    const tier = fissureModifiers[entry.Modifier];
    fissures.push({
      id: entry._id?.$oid, node: node(entry.Node), missionType: mission(entry.MissionType), tier: tier?.value ?? entry.Modifier, tierNum: tier?.num,
      isHard: Boolean(entry.Hard), isStorm: false, enemy: solNodes[entry.Node]?.enemy, activation: toDate(entry.Activation), expiry: toDate(entry.Expiry), expired: false,
    });
  }
  for (const entry of raw.VoidStorms ?? []) {
    if (!running(entry)) continue;
    const tier = fissureModifiers[entry.ActiveMissionTier];
    fissures.push({
      id: entry._id?.$oid, node: node(entry.Node), missionType: solNodes[entry.Node]?.type ?? 'Skirmish', tier: tier?.value ?? entry.ActiveMissionTier, tierNum: tier?.num,
      isHard: false, isStorm: true, enemy: solNodes[entry.Node]?.enemy, activation: toDate(entry.Activation), expiry: toDate(entry.Expiry), expired: false,
    });
  }
  fissures.sort((a, b) => (a.tierNum ?? 9) - (b.tierNum ?? 9) || Date.parse(a.expiry) - Date.parse(b.expiry));

  const invasions = (raw.Invasions ?? []).filter(entry => !entry.Completed).map(entry => ({
    id: entry._id?.$oid, node: node(entry.Node), desc: name(entry.LocTag) ?? `${factions[entry.Faction] ?? 'Unknown'} Offensive`,
    attacker: { faction: factions[entry.Faction] ?? entry.Faction, reward: reward(entry.AttackerReward) },
    defender: { faction: factions[entry.DefenderFaction] ?? entry.DefenderFaction, reward: reward(entry.DefenderReward) },
    vsInfestation: entry.Faction === 'FC_INFESTATION', count: entry.Count, requiredRuns: entry.Goal, completed: false, activation: toDate(entry.Activation),
  }));

  const alerts = (raw.Alerts ?? []).filter(running).map(entry => ({
    id: entry._id?.$oid, activation: toDate(entry.Activation), expiry: toDate(entry.Expiry),
    mission: {
      node: node(entry.MissionInfo?.location), type: mission(entry.MissionInfo?.missionType), faction: factions[entry.MissionInfo?.faction] ?? entry.MissionInfo?.faction,
      description: name(entry.MissionInfo?.descText), reward: reward(entry.MissionInfo?.missionReward),
    },
  }));

  const boss = key => ({ name: sortieData.bosses?.[key]?.name ?? humanize(key ?? 'Unknown'), faction: sortieData.bosses?.[key]?.faction });
  const sortieEntry = (raw.Sorties ?? []).find(running);
  const sortie = sortieEntry ? {
    id: sortieEntry._id?.$oid, activation: toDate(sortieEntry.Activation), expiry: toDate(sortieEntry.Expiry), boss: boss(sortieEntry.Boss).name, faction: boss(sortieEntry.Boss).faction,
    variants: (sortieEntry.Variants ?? []).map(variant => ({
      node: node(variant.node), missionType: mission(variant.missionType), modifier: sortieData.modifierTypes?.[variant.modifierType] ?? humanize(variant.modifierType),
      modifierDescription: sortieData.modifierDescriptions?.[variant.modifierType],
    })),
  } : null;
  const archonEntry = (raw.LiteSorties ?? []).find(running);
  const archonHunt = archonEntry ? {
    id: archonEntry._id?.$oid, activation: toDate(archonEntry.Activation), expiry: toDate(archonEntry.Expiry), boss: boss(archonEntry.Boss).name, faction: boss(archonEntry.Boss).faction,
    missions: (archonEntry.Missions ?? []).map(entry => ({ node: node(entry.node), type: mission(entry.missionType) })),
  } : null;

  const traderEntry = (raw.VoidTraders ?? []).find(entry => Date.parse(toDate(entry.Expiry)) > now) ?? (raw.VoidTraders ?? [])[0];
  const voidTrader = traderEntry ? {
    id: traderEntry._id?.$oid, character: traderEntry.Character, location: node(traderEntry.Node), activation: toDate(traderEntry.Activation), expiry: toDate(traderEntry.Expiry),
    active: running(traderEntry),
    inventory: (traderEntry.Manifest ?? []).map(item => ({ item: name(item.ItemType) ?? humanize(item.ItemType), ducats: item.PrimePrice, credits: item.RegularPrice })),
  } : null;

  return {
    source: 'api.warframe.com', timestamp: new Date(Number(raw.Time) * 1000).toISOString(), buildLabel: raw.BuildLabel,
    fissures, invasions, alerts, sortie, archonHunt, voidTrader,
  };
}
