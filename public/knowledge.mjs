import { normalize } from './core.mjs?v=4';

export const contentPacks = ['adversary', 'zariman', 'system', 'foundation', 'advanced', 'quest', 'frame'];
export const acquisitionPacks = [...contentPacks, 'procurement', 'equipment', 'catalog', 'resource'];

export function acquisitionIndex(records) {
  const index = new Map();
  for (const record of records) {
    for (const name of record.names ?? []) {
      const key = normalize(name);
      if (!key) continue;
      if (!index.has(key) || record.overrides) index.set(key, []);
      index.get(key).push(record);
    }
  }
  return index;
}

export function sourceCoverage(items, index) {
  const result = { detailed: [], classified: [], sourceOnly: [], missing: [] };
  for (const item of items) {
    const methods = index.get(normalize(item.name)) ?? [];
    if (methods.some(method => !method.status || ['verified', 'conditional', 'limited', 'event'].includes(method.status))) result.detailed.push(item);
    else if (methods.some(method => ['internal', 'legacy', 'removed', 'unreleased'].includes(method.status))) result.classified.push(item);
    else if (item.drops?.length || item.components?.some(part => part.drops?.length)) result.sourceOnly.push(item);
    else result.missing.push(item);
  }
  return result;
}

export const subjects = [
  { id: 'kuva', title: 'Kuva Liches & weapons', art: 'endgame', description: 'Create a Lich, choose its weapon, solve Requiems, and claim the reward.', match: /kuva|requiem|progenitor|valence|lich/i },
  { id: 'sisters', title: 'Sisters & Tenet weapons', art: 'endgame', description: 'Candidates, the Granum Void, Hounds, and Ergo Glast’s separate weapon shop.', match: /sister|tenet|granum|holokey|hound|requiem|progenitor|valence/i },
  { id: 'coda', title: 'Technocyte Coda', art: 'live', description: 'Start an infection, use Antivirus mods, defeat On-lyne, and spend Heartcells.', match: /coda|antivirus|heartcell/i },
  { id: 'zariman', title: 'The Zariman', art: 'syndicates', description: 'Bounties, Holdfasts, Voidplumes, mission modes, Incarnons, Gyre, and Narin.', match: /zariman|holdfast|voidplume|cavalero|gyre|aeolak|hespar|narin|angel|lanthorn|melica|thrax plasm/i },
  { id: 'warframes', title: 'Warframe acquisition', art: 'hero', description: 'Bosses, quests, research, component drops, and alternate currency purchases.', match: /warframe|rhino|citrine|voruna|jade|dante|dagath|koumei|protea|kullervo|gauss|quest|simaris|nightwave|granum|uriel|follie|temple|oraxia|nokko|khora|nidus|harrow|octavia|caliban|lavos|xaku|gara|garuda|revenant|mesa|saryn|atlas|trinity|yareli|equinox|ivara/i },
  { id: 'primes', title: 'Relics & Prime Vault', art: 'vault', description: 'Pick a relic, improve its odds, find Prime parts, and check Varzia.', match: /prime|relic|ducat|forma/i },
  { id: 'duviri', title: 'Duviri & the Circuit', art: 'quest', description: 'Orowyrms, Pathos Clamps, Kullervo, and Incarnon Genesis adapters.', match: /duviri|circuit|kullervo|genesis|orowyrm|isleweaver/i },
  { id: 'cetus', title: 'Cetus & Eidolons', art: 'progression', description: 'Ostron, Quills, Amps, Eidolons, fishing, mining, and conservation.', match: /ostron|quill|amp|eidolon|cetus|fishing|mining|conservation/i },
  { id: 'fortuna', title: 'Fortuna & the Orbs', art: 'syndicates', description: 'Solaris, Vox Solaris, Profit-Taker, Exploiter, modular gear, and bonds.', match: /solaris|fortuna|profit|exploiter|ventkid|kitgun|moa|debt/i },
  { id: 'deimos', title: 'Deimos & Necramechs', art: 'farming', description: 'Entrati, Isolation Vaults, Necraloid, companion revivification, and Dragon Keys.', match: /entrati|deimos|necraloid|isolation|necramech|orokin vault|dragon key|revivification/i },
  { id: 'sanctum', title: 'Sanctum Anatomica', art: 'syndicates', description: 'Cavia, Qorvex, Dante, Netracells, Archimedea, and Arcane Dissolution.', match: /sanctum|cavia|dante|qorvex|netracell|archimedea|whispers|dissolution|stela/i },
  { id: 'hollvania', title: 'Höllvania & The Hex', art: 'live', description: 'Bounties, chemistry, calendar, Hex ranks, Cyte-09, Temple, and Coda.', match: /höllvania|hollvania|hex|chemistry|calendar|cyte|temple|coda|antivirus|heartcell/i },
  { id: 'railjack', title: 'Railjack & Archwing', art: 'endgame', description: 'Ships, intrinsics, crew, equipment, Void Storms, and space missions.', match: /railjack|archwing|holokey|sevagoth|tempestarii|sirius|intrinsics/i },
  { id: 'companions', title: 'Companions & modular gear', art: 'hero', description: 'Kubrows, Kavats, Sentinels, Hounds, MOAs, Amps, Zaws, and Kitguns.', match: /companion|kubrow|kavat|sentinel|hound|moa|modular|kitgun|zaw|amp/i },
  { id: 'combat', title: 'Combat, mods & builds', art: 'endgame', description: 'Damage, status, survivability, mod sources, Arcanes, and gear investment.', match: /modding|damage|status|survival|combat|crowd|arcane|helminth|corrupted|forma|parazon|riven/i },
  { id: 'operator', title: 'Operator, Focus & Amps', art: 'quest', description: 'Focus lenses, schools, amp construction, and Operator upgrades.', match: /focus|operator|amp|quill|eidolon|void angel|madurai|narmer/i },
  { id: 'economy', title: 'Resources, trading & crafting', art: 'farming', description: 'Credits, Endo, Platinum, Foundry projects, research, and resource farms.', match: /credit|endo|platinum|trading|foundry|market|clan|research|resource|forma|ducat|baro|nightwave|invasion/i },
  { id: 'quests', title: 'Quests & progression', art: 'quest', description: 'The main story, side quests, Junctions, unlocks, and returning-player routes.', match: /quest|junction|first hours|returning|progression|foundry/i },
  { id: 'endgame', title: 'Endgame & weekly rewards', art: 'endgame', description: 'Steel Path, Arbitrations, Shards, Sorties, Hunts, and advanced activities.', match: /steel path|arbitration|archon|sortie|netracell|archimedea|helminth|riven|kahl|descendia/i },
  { id: 'updates', title: 'Recent systems & updates', art: 'live', description: 'The Old Peace, Narin, Descendia, and newly added farming routes.', match: /old peace|narin|descendia|perita|roathe|follie|oraxia|nokko|sirius|constellations/i },
];

export function subjectGuides(guides, subject) {
  return guides.filter(item => subject.match.test([item.id, item.name].join(' ')) || item.topics?.includes(subject.id));
}

export function weaponFamily(item) {
  if (/^Kuva /i.test(item.name)) return 'Kuva weapons';
  if (/^Tenet /i.test(item.name)) return 'Tenet weapons';
  if (/\bCoda\b/i.test(item.name)) return 'Coda weapons';
  if (['Phenmor', 'Laetum', 'Felarx', 'Praedos', 'Innodem', 'Aeolak', 'Hespar'].includes(item.name)) return 'Zariman weapons';
  if (item.isPrime) return 'Prime weapons';
  if (item.category === 'Exalted') return 'Exalted weapons';
  return 'Other weapons';
}
