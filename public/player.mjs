const VERSION = 1;
const STORAGE = 'origin-system-player-v1';
const POLARITIES = {
  none: 'Unpolarized', madurai: 'Madurai (V)', vazarin: 'Vazarin (D)', naramon: 'Naramon (—)',
  zenurik: 'Zenurik', unairu: 'Unairu', penjaga: 'Penjaga', umbra: 'Umbra', omni: 'Omni'
};
const polar = value => {
  const key = String(value || '').toLowerCase();
  if (key === 'aura' || key === 'universal') return 'omni';
  if (key === 'umbra' || key === 'umbra polarity') return 'umbra';
  return Object.hasOwn(POLARITIES, key) ? key : 'none';
};
const normalized = value => String(value ?? '').trim().toLowerCase();
const integer = (value, max, min = 0) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const number = (...values) => values.find(value => typeof value === 'number' && Number.isFinite(value));
const isFrame = item => normalized(item?.type) === 'warframe' || (normalized(item?.category) === 'warframes' && normalized(item?.type) !== 'necramech');
const isMelee = item => /^(melee|arch-melee)$/.test(normalized(item?.category));
const canMaster = item => item.exalted !== true && (item.masterable === true ||
  item.masterable !== false && !/component|resource|parts/i.test(item.type || ''));
const overlevel = item => Number(item.maxRank) === 40 || item.type === 'Necramech' ||
  (/^(kuva|tenet|coda) /i.test(item.name || '') && !isFrame(item)) || item.name === 'Paracesis';
const masteryCap = item => overlevel(item) ? 40 : 30;
const masteryRate = item => isFrame(item) || /^(necramech|companion|pets?|sentinel|archwing|vehicle)$/i.test(item.type || '') ? 200 : 100;
const masteryName = item => item.masteryDisplayName || item.name;
const supportsExilus = item => isFrame(item) || /^(primary|secondary|melee)$/i.test(item.category || '');
const supportsBuild = item => isFrame(item) || /^necramech$/i.test(item.type || '') ||
  /^(primary|secondary|melee|arch-gun|arch-melee)$/i.test(item.category || '') && !/component/i.test(item.type || '');
const unique = items => [...new Map(items.map(item => [item.id, item])).values()];
const sorted = items => [...items].sort((a, b) => a.name.localeCompare(b.name));
const format = new Intl.NumberFormat('en', {maximumFractionDigits: 2});
const num = value => value == null ? '—' : format.format(value);

function equipment(catalog) {
  const groups = catalog.groups || {};
  return unique([...(groups.warframes || []), ...(groups.weapons || [])]);
}

function masteryEquipment(catalog) {
  const groups = catalog.groups || {};
  const extras = ['companions','archwing','archwings','vehicles','sentinels','necramechs','amps','modular','kitguns','zaws'];
  return unique([...equipment(catalog), ...extras.flatMap(key => groups[key] || [])]).filter(canMaster);
}

export function buildRankCap(item, forma = 0) {
  return overlevel(item) ? 30 + 2 * integer(forma, 5) : 30;
}

export function baseCapacity({rank = 30, mastery = 0, doubled = false, rankCap = 30} = {}) {
  const normalizedRank = integer(rank, rankCap);
  const masteryRank = integer(mastery, 40);
  const fromRank = normalizedRank > 30 ? normalizedRank : 15 + Math.floor(normalizedRank / 2);
  const fromMastery = masteryRank > 30 ? masteryRank : 15 + Math.floor(masteryRank / 2);
  return Math.min(rankCap, Math.max(fromRank, fromMastery)) * (doubled ? 2 : 1);
}

function maxModRank(mod) {
  return integer(mod.fusionLimit ?? (Array.isArray(mod.levelStats) ? mod.levelStats.length - 1 : 0), 20);
}

export function modDrain(mod, rank, slotPolarity, bonus = false) {
  if (!mod) return 0;
  const base = Number(mod.baseDrain ?? mod.stats?.baseDrain ?? 0);
  const drain = Math.abs(base) + integer(rank, maxModRank(mod));
  const slot = polar(slotPolarity);
  const modPolarity = polar(mod.polarity);
  const matched = slot !== 'none' && (slot === modPolarity || (slot === 'omni' && modPolarity !== 'umbra' && modPolarity !== 'none'));
  if (bonus) return -(matched ? 2 * drain : slot === 'none' ? drain : Math.floor(drain * 0.8));
  return matched ? Math.ceil(drain / 2) : slot === 'none' || modPolarity === 'none' ? drain : Math.round(drain * 1.25);
}

function inferModSlot(mod) {
  const type = normalized(mod.type);
  const family = normalized(mod.compatName);
  if (family === 'aura' || type.includes('aura')) return 'aura';
  if (type.includes('stance')) return 'stance';
  if (type.includes('posture')) return 'posture';
  return 'regular';
}

export function canEquipMod(item, mod, slot = 'regular') {
  if (!item || !mod || mod.codexSecret || /riven|conclave|\/pvpmods\//i.test([mod.type, mod.uniqueName].join(' ')) ||
      !Number.isFinite(Number(mod.baseDrain ?? mod.stats?.baseDrain))) return false;
  const category = normalized(item.category);
  const itemType = normalized(item.type);
  const itemClass = normalized(item.weaponClass || item.stanceClass || item.meleeClass);
  const type = normalized(mod.type);
  const modClass = normalized(mod.compatName ?? type.replace(/ mod$/, '').replace(/ stance$/, '')).replace(/\s+mod$/, '');
  const kind = inferModSlot(mod);
  if (slot === 'aura') return kind === 'aura' && isFrame(item);
  if (slot === 'stance') return kind === 'stance' && category === 'melee' &&
    (!itemClass && ['melee','rifle'].includes(itemType) || [itemClass, itemType].some(name => name && name.replace(/s$/, '') === modClass.replace(/s$/, '')));
  if (kind !== 'regular' || slot === 'exilus' && !mod.isUtility) return false;
  const itemName = normalized(item.name);
  if (modClass === itemName || modClass === itemName.replace(/ (prime|umbra)$/, '')) return true;
  if (modClass === 'any') return !/transmutation|peculiar/.test(type) || isFrame(item) && type.includes('peculiar');
  if (isFrame(item)) return modClass === 'warframe';
  if (itemType === 'necramech') return modClass === 'necramech';
  const families = {
    primary: ['primary','primary weapon', ...(itemType === 'shotgun' ? ['shotgun'] : ['rifle', itemType])],
    secondary: ['secondary','secondary weapon','pistol', ...(itemType === 'throwing' ? ['thrown','throwing'] : [])],
    melee: ['melee', itemType, itemClass, itemClass.endsWith('s') ? itemClass.slice(0,-1) : `${itemClass}s`],
    'arch-gun': ['archgun','arch-gun','arch gun'],
    'arch-melee': ['archmelee','arch-melee','arch melee']
  };
  return !!modClass && (families[category] || [itemType]).includes(modClass);
}

// Variants of these mods occupy the same in-game mod family.
const exclusiveFamilies = new Map([
  ['galvanized chamber','split chamber'], ['galvanized hell',"hell's chamber"],
  ['galvanized diffusion','barrel diffusion'], ['galvanized scope','argon scope'],
  ['galvanized crosshairs','hydraulic crosshairs'], ['galvanized aptitude','rifle aptitude'],
  ['galvanized savvy','shotgun savvy'], ['galvanized shot','sure shot'],
  ['sacrificial pressure','pressure point'], ['sacrificial steel','true steel'],
  ['umbral fiber','steel fiber'], ['precision intensify','intensify'],
]);
function modFamily(mod) {
  const name = normalized(mod?.name);
  return exclusiveFamilies.get(name) || name.replace(/^(primed|amalgam|archon|umbral) /, '');
}

function slotKinds(item) {
  const specials = isFrame(item) ? (Array.isArray(item.aura) || item.name === 'Jade' ? ['aura','aura'] : ['aura']) :
    normalized(item.category) === 'melee' ? ['stance'] : [];
  return [...Array(normalized(item.type) === 'necramech' ? 12 : 8).fill('regular'), ...specials];
}

function defaultPolarity(item, kind, index) {
  if (kind === 'regular') return polar(item.polarities?.[index]);
  if (kind === 'aura') return polar(Array.isArray(item.aura) ? item.aura[index - 8] : item.aura);
  if (kind === 'exilus') return polar(item.exilusPolarity);
  return polar(item.stancePolarity);
}

function cleanBuild(raw, item, mods) {
  const forma = integer(raw.forma, 99);
  const exilus = raw.exilus === true && supportsExilus(item);
  const kinds = slotKinds(item);
  if (exilus) kinds.push('exilus');
  const used = new Set();
  const slots = kinds.map((kind, index) => {
    const stored = raw.slots?.[index] || {};
    const candidate = mods.get(stored.modId);
    const mod = candidate && !used.has(modFamily(candidate)) && canEquipMod(item, candidate, kind) ? candidate : null;
    if (mod) used.add(modFamily(mod));
    return {
      modId: mod?.id || '',
      rank: mod ? integer(stored.rank, maxModRank(mod)) : 0,
      polarity: stored.polarity === undefined ? defaultPolarity(item, kind, index) : polar(stored.polarity)
    };
  });
  return {
    name: String(raw.name || '').trim().slice(0, 80),
    itemId: item.id,
    rank: integer(raw.rank ?? 30, buildRankCap(item, forma)),
    mastery: integer(raw.mastery, 40),
    forma,
    doubled: raw.doubled === true,
    exilus,
    slots
  };
}

export function masteryTotals(items, records) {
  const total = {earned:0, available:0, mastered:0, total:0, owned:0};
  for (const item of items.filter(canMaster)) {
    const entry = records[item.id] || {};
    const cap = masteryCap(item);
    const rank = integer(entry.rank, cap);
    const points = masteryRate(item);
    total.earned += rank * points;
    total.available += cap * points;
    total.mastered += Number(rank === cap);
    total.total += 1;
    total.owned += Number(entry.owned === true);
  }
  return total;
}

export function parseBackup(source, kind, catalog) {
  if (typeof source !== 'string' || source.length > 3_000_000) throw new Error('Backup file is too large.');
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error('This file is not valid JSON.'); }
  if (!object(data) || data.kind !== kind) throw new Error('Backup format does not match this tool.');
  if (data.version !== VERSION) throw new Error('This backup version is not supported.');
  if (kind === 'mastery') {
    if (!object(data.records)) throw new Error('Invalid mastery backup format.');
    const entries = Object.create(null);
    for (const item of masteryEquipment(catalog)) {
      const record = data.records[item.id];
      if (!object(record) || !Number.isFinite(record.rank) || typeof record.owned !== 'boolean') continue;
      entries[item.id] = {rank: integer(record.rank, masteryCap(item)), owned: record.owned};
    }
    return {version:VERSION, kind, records:entries};
  }
  if (!Array.isArray(data.builds)) throw new Error('Invalid build backup format.');
  const items = new Map(equipment(catalog).filter(supportsBuild).map(item => [item.id, item]));
  const mods = new Map((catalog.groups?.mods || []).map(mod => [mod.id, mod]));
  const builds = data.builds.slice(0, 250)
    .filter(build => object(build) && items.has(build.itemId) && typeof build.name === 'string' && Array.isArray(build.slots))
    .map(build => cleanBuild(build, items.get(build.itemId), mods))
    .filter(build => build.name);
  return {version:VERSION, kind, builds};
}

const effectNames = new Map([
  ['damage','damage'], ['melee damage','damage'], ['critical chance','criticalChance'], ['critical damage','criticalMultiplier'],
  ['status chance','statusChance'], ['multishot','multishot'], ['fire rate','rate'], ['attack speed','rate'],
  ['heat','elemental'], ['cold','elemental'], ['electricity','elemental'], ['toxin','elemental'],
  ['blast','elemental'], ['radiation','elemental'], ['gas','elemental'], ['magnetic','elemental'],
  ['viral','elemental'], ['corrosive','elemental'], ['impact','impact'], ['slash','slash'], ['puncture','puncture'],
  ['ability strength','strength'], ['ability range','range'], ['ability duration','duration'], ['ability efficiency','efficiency'],
  ['strength','strength'], ['range','range'], ['duration','duration'], ['efficiency','efficiency'],
  ['armor','armor'], ['sprint speed','sprintSpeed']
]);

function modEffects(effects) {
  const totals = Object.create(null);
  for (const value of effects) {
    const match = String(value).replace(/<[^<>]+>/g, '').trim().match(/^([+-]\s*\d+(?:\.\d+)?)%\s+(.+)$/);
    if (!match) continue;
    const raw = normalized(match[2]);
    const bowRate = raw === 'fire rate (x2 for bows)';
    const key = bowRate ? 'bowRate' : effectNames.get(raw);
    if (key) totals[key] = (totals[key] || 0) + Number(match[1].replace(/\s/g, '')) / 100;
  }
  return totals;
}

export function estimateWeapon(item, effects = []) {
  const bonuses = modEffects(effects);
  const stats = item.stats || {};
  const byType = item.damageByType || item.damage || {};
  const baseDamage = number(item.totalDamage, stats.totalDamage, byType.total, item.baseDamage);
  const baseCrit = number(item.criticalChance, stats.criticalChance);
  const baseMultiplier = number(item.criticalMultiplier, stats.criticalMultiplier);
  const baseStatus = number(item.procChance, item.statusChance, stats.statusChance, stats.procChance);
  const baseMultishot = number(item.multishot, stats.multishot, 1);
  const baseRate = number(item.fireRate, item.attackSpeed, stats.fireRate);
  const scale = (base, key) => base == null ? null : base * Math.max(0, 1 + (bonuses[key] || 0));
  const physical = ['impact','puncture','slash'].reduce((sum, type) => sum + (number(byType[type], 0) * (bonuses[type] || 0)), 0);
  const damage = baseDamage == null ? null : Math.max(0, baseDamage * (1 + (bonuses.elemental || 0)) + physical) * Math.max(0, 1 + (bonuses.damage || 0));
  const criticalChance = scale(baseCrit, 'criticalChance');
  const criticalMultiplier = scale(baseMultiplier, 'criticalMultiplier');
  const multishot = scale(baseMultishot, 'multishot');
  const rate = baseRate == null ? null : baseRate * Math.max(0, 1 + (bonuses.rate || 0) +
    (bonuses.bowRate || 0) * (normalized(item.type) === 'bow' && !item.name?.includes('Crossbow') ? 2 : 1));
  const average = damage == null || criticalChance == null || criticalMultiplier == null ? null :
    damage * multishot * (1 + criticalChance * (criticalMultiplier - 1));
  return {damage, criticalChance, criticalMultiplier, statusChance: scale(baseStatus, 'statusChance'), multishot, rate, average};
}

function node(tag, options = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(options)) {
    if (key === 'class') element.className = value;
    else if (value === true) element.setAttribute(key, '');
    else if (value !== false && value != null) element.setAttribute(key, String(value));
  }
  element.append(...children);
  return element;
}

const field = (label, control) => node('label', {class:'field'}, node('span', {}, label), control);
const section = (title, ...children) => node('section', {class:'tool-panel'}, node('h3', {}, title), ...children);
const option = (value, label) => node('option', {value}, label);
const choice = (options, initial, attributes = {}) => {
  const target = node('select', attributes, ...options.map(([value,label]) => option(value,label)));
  target.value = String(initial);
  return target;
};
const input = (type, value, attributes = {}) => {
  const target = node('input', {type, ...attributes});
  target.value = value;
  return target;
};
const checkbox = (label, checked) => node('label', {class:'tool-check'}, node('input',{type:'checkbox',checked}), node('span',{},label));
const button = (label, action, primary = false) => {
  const result = node('button', {type:'button',class:primary ? 'primary-button' : 'secondary-button'}, label);
  result.addEventListener('click', action);
  return result;
};
const metric = (label, value) => node('div',{class:'tool-metric'},node('strong',{},String(value)),node('span',{},label));
const note = (...content) => node('p',{class:'tool-note'},...content);
const row = (...cells) => node('tr',{},...cells);
const table = (headers, body) => node('div',{class:'tool-table-scroll'},node('table',{class:'data-table'},
  node('thead',{},row(...headers.map(title => node('th',{scope:'col'},title)))),body));
const statusArea = () => node('p', {class:'tool-status',role:'status','aria-live':'polite'});

function readStorage(kind, catalog) {
  try {
    const saved = localStorage.getItem(`${STORAGE}-${kind}`);
    return saved ? parseBackup(saved, kind, catalog) : null;
  } catch { return null; }
}

function saveStorage(kind, data) {
  try {
    localStorage.setItem(`${STORAGE}-${kind}`, JSON.stringify(data));
    return true;
  } catch { return false; }
}

function transferControls(kind, status, read, apply) {
  const fileControl = node('input',{type:'file',accept:'.json,application/json',hidden:true});
  fileControl.addEventListener('change', async () => {
    const file = fileControl.files[0];
    fileControl.value = '';
    if (!file) return;
    try {
      if (file.size > 3_000_000) throw new Error('Backup file is too large.');
      apply(await file.text());
    } catch (error) { status.textContent = error.message; }
  });
  return node('div',{class:'tool-controls'},
    button('Export JSON', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(read(), null, 2)], {type:'application/json'}));
      const link = node('a',{href:url,download:`warframe-${kind}.json`});
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'Backup downloaded.';
    }),
    button('Import JSON', () => fileControl.click()), fileControl);
}

function effectsAtRank(mod, rank) {
  return mod?.levelStats?.[rank]?.stats || [];
}

function resultsTable(item, lines) {
  const rows = [];
  if (isFrame(item)) {
    const mods = modEffects(lines);
    for (const [key, name] of [['strength','Ability Strength'],['duration','Ability Duration'],['range','Ability Range'],['efficiency','Ability Efficiency']]) {
      const bonus = mods[key] || 0;
      rows.push([name,'100%',`${num((key === 'efficiency' ? Math.min(1.75, 1 + bonus) : Math.max(0, 1 + bonus)) * 100)}%`]);
    }
    for (const [key, name] of [['armor','Armor'],['sprintSpeed','Sprint speed']]) {
      const value = number(item[key], item.stats?.[key]);
      if (value != null) rows.push([name,num(value),num(value * Math.max(0, 1 + (mods[key] || 0)))]);
    }
  } else {
    const base = estimateWeapon(item);
    const built = estimateWeapon(item, lines);
    for (const [key, name, unit] of [
      ['damage','Damage per projectile / strike',''], ['criticalChance','Critical chance','%'],
      ['criticalMultiplier','Critical multiplier','×'], ['statusChance','Status chance','%'],
      ['multishot','Projectiles per shot',''], ['rate',isMelee(item) ? 'Attack speed' : 'Fire rate',''],
      ['average','Expected damage per shot / strike','']
    ]) {
      if ((key === 'multishot' && isMelee(item)) || base[key] == null) continue;
      const shown = stat => `${num(stat[key] * (unit === '%' ? 100 : 1))}${unit}`;
      rows.push([name,shown(base),shown(built)]);
    }
  }
  if (!rows.length) return note('This item has no base combat stats in the catalog.');
  return table(['Stat','Base','With mods'],node('tbody',{},...rows.map(([label,base,built]) =>
    row(node('th',{scope:'row'},label),node('td',{},base),node('td',{},built)))));
}

export function mountBuild(container, catalog, preferredItem) {
  const items = sorted(equipment(catalog).filter(supportsBuild));
  const byId = new Map(items.map(item => [item.id,item]));
  const mods = sorted(catalog.groups?.mods || []);
  const modsById = new Map(mods.map(mod => [mod.id,mod]));
  const status = statusArea();
  if (!items.length) {
    container.replaceChildren(section('Build calculator',note('Equipment data is unavailable.')));
    return;
  }
  const preferredId = typeof preferredItem === 'object' ? preferredItem?.id : preferredItem;
  let item = byId.get(preferredId) || items.find(item => item.name === preferredId) || items.find(item => item.name === 'Braton') || items[0];
  let state = cleanBuild({doubled:true},item,modsById);
  let saves = readStorage('builds', catalog)?.builds || [];
  let activeName = '';
  const root = node('div',{class:'player-tools'});
  const search = input('search','',{placeholder:'Search equipment'});
  const equipmentSelect = node('select');
  const rank = input('number',state.rank,{min:0,max:30,step:1});
  const mastery = input('number',state.mastery,{min:0,max:40,step:1});
  const forma = input('number',state.forma,{min:0,max:99,step:1});
  const doubled = checkbox('Orokin Catalyst / Reactor',state.doubled);
  const exilus = checkbox('Unlock Exilus slot',state.exilus);
  const setup = section('Equipment',
    node('div',{class:'tool-controls'},field('Find equipment',search),field('Equipment',equipmentSelect)),
    node('div',{class:'tool-controls'},field('Item rank',rank),field('Mastery Rank',mastery),field('Forma used',forma),doubled,exilus),
    note('Plan Warframe, Necramech and standard weapon loadouts. Enter 31 for Legendary 1, 32 for Legendary 2, and so on. Slot polarities can be adjusted directly. Common variant conflicts are blocked; verify special weapon restrictions and interactions in the in-game Arsenal.'));
  const slotGrid = node('div',{class:'tool-slots'});
  const slotNote = note();
  const capacity = node('div',{class:'tool-summary','aria-live':'polite'});
  const statResults = node('div');
  const modSearch = input('search','',{placeholder:'Filter compatible mods'});
  const statPanel = section('Stat preview', statResults, note(
    'Weapon stats use the catalog’s base attack profile and unconditional effects for damage, element totals, critical stats, status, multishot and speed. ',
    'Conditional buffs, alternate fire, enemy defenses, status damage, set bonuses and stance combos are outside this preview. ',
    'Warframe estimates cover common ability, armor and sprint modifiers. Necramechs provide capacity planning only. Unsupported effect text is shown on each mod but does not change this estimate. This is not a DPS simulation.'));
  const modPanel = section('Mod slots',capacity,field('Filter mod choices',modSearch),slotGrid,slotNote);

  const selectedSave = node('select');
  const saveName = input('text','',{maxlength:80,placeholder:'Example: Steel Path Braton'});
  const savePayload = () => ({version: VERSION, kind:'builds', builds:saves});
  const refreshSaves = () => {
    selectedSave.replaceChildren(option('','Choose a saved build'), ...saves.map(({name}) => option(name,name)));
    selectedSave.value = activeName;
  };
  const persist = message => { status.textContent = saveStorage('builds', savePayload()) ? message : `${message} Browser storage is unavailable. Export a backup to keep it.`; };
  const savePanel = section('Saved builds',
    note('Builds are stored in this browser. Import merges by build name.'),
    node('div',{class:'tool-controls'},field('Build name',saveName),button('Save build',() => {
      const name = saveName.value.trim().slice(0,80);
      if (!name) { status.textContent = 'Enter a build name.'; saveName.focus(); return; }
      if (saves.length >= 250 && !saves.some(build => build.name === name)) {
        status.textContent = 'You can save up to 250 builds.'; return;
      }
      saves = [...saves.filter(build => build.name !== name), cleanBuild({...state,name},item,modsById)];
      activeName = name;
      refreshSaves();
      persist('Build saved.');
    },true)),
    node('div',{class:'tool-controls'},field('Saved build',selectedSave),
      button('Load',() => {
        const entry = saves.find(build => build.name === selectedSave.value);
        if (!entry) {status.textContent = 'Choose a saved build.'; return;}
        item = byId.get(entry.itemId);
        if (!item) {status.textContent = 'This build’s equipment is unavailable.'; return;}
        activeName = entry.name;
        state = cleanBuild(entry,item,modsById);
        search.value = '';
        modSearch.value = '';
        saveName.value = entry.name;
        renderEquipment();
        renderSetup();
        renderSlots();
        updateResults();
        status.textContent = 'Saved build loaded.';
      }),
      button('Delete',() => {
        const name = selectedSave.value;
        if (!name) {status.textContent = 'Choose a saved build.'; return;}
        saves = saves.filter(build => build.name !== name);
        activeName = '';
        refreshSaves();
        persist('Saved build deleted.');
      })),
    transferControls('builds',status,savePayload,source => {
      const imported = parseBackup(source,'builds',catalog);
      const merged = new Map([...saves, ...imported.builds].map(build => [build.name, build]));
      saves = [...merged.values()].slice(0,250);
      refreshSaves();
      persist(`${imported.builds.length} valid build(s) read from backup.`);
    }),status);

  function renderEquipment() {
    const query = normalized(search.value);
    const matches = items.filter(candidate => candidate === item || normalized(`${candidate.name} ${candidate.category}`).includes(query));
    equipmentSelect.replaceChildren(...matches.map(candidate => option(candidate.id, `${candidate.name} · ${candidate.category || candidate.type}`)));
    equipmentSelect.value = item.id;
  }

  function renderSetup() {
    rank.max = buildRankCap(item,state.forma);
    rank.value = state.rank;
    mastery.value = state.mastery;
    forma.value = state.forma;
    doubled.querySelector('input').checked = state.doubled;
    exilus.querySelector('input').checked = state.exilus;
    exilus.hidden = !supportsExilus(item);
  }

  function updateResults() {
    const kinds = slotKinds(item);
    const base = baseCapacity({...state,rankCap:buildRankCap(item,state.forma)});
    let add = 0;
    let used = 0;
    const sections = slotGrid.querySelectorAll('output');
    const lines = state.slots.flatMap((slot,index) => {
      const mod = modsById.get(slot.modId);
      const isBonus = kinds[index] === 'aura' || kinds[index] === 'stance';
      const drain = modDrain(mod,slot.rank,slot.polarity,isBonus);
      if (isBonus) add -= drain;
      else used += drain;
      sections[index].textContent = mod ? (isBonus ? `+${-drain} capacity` : `${drain} drain`) : 'Empty';
      return effectsAtRank(mod,slot.rank);
    });
    const remaining = base + add - used;
    capacity.dataset.state = remaining < 0 ? 'over' : 'fits';
    capacity.replaceChildren(metric('Total capacity',base + add),metric('Used',used),
      metric(remaining < 0 ? 'Over capacity' : 'Remaining',Math.abs(remaining)));
    statResults.replaceChildren(resultsTable(item,lines));
  }

  function renderSlots() {
    const kinds = slotKinds(item);
    const seen = new Set();
    const query = normalized(modSearch.value);
    const selected = new Set(state.slots.map(slot => modFamily(modsById.get(slot.modId))));
    const candidatesByKind = new Map();
    if (state.exilus) kinds.push('exilus');
    for (const kind of new Set(kinds)) {
      const candidates = mods.filter(mod => canEquipMod(item,mod,kind));
      const counts = new Map();
      for (const mod of candidates) counts.set(mod.name,(counts.get(mod.name) || 0) + 1);
      candidatesByKind.set(kind,{candidates,counts});
    }
    slotGrid.replaceChildren(...state.slots.map((slot,index) => {
      const kind = kinds[index];
      const {candidates,counts} = candidatesByKind.get(kind);
      const selectedMod = modsById.get(slot.modId);
      const select = choice([['','Empty slot'],...candidates
        .filter(mod => mod === selectedMod || !selected.has(modFamily(mod)) && normalized(mod.name).includes(query))
        .map(mod => {
          const duplicate = counts.get(mod.name) > 1;
          return [mod.id,duplicate ? `${mod.name} · ${mod.variant || 'max rank ' + maxModRank(mod)}` : mod.name];
        })],slot.modId);
      const polarSelect = choice(Object.entries(POLARITIES),slot.polarity);
      const modRank = input('number',slot.rank,{min:0,max:selectedMod ? maxModRank(selectedMod) : 0,step:1,disabled:!selectedMod});
      const description = note(effectsAtRank(selectedMod,slot.rank).map(value => value.replace(/<[^<>]+>/g,'')).join(' · '));
      const output = node('output');
      const nth = kind === 'regular' ? index + 1 : (seen.has(kind) ? 2 : 1);
      const label = {regular:`Slot ${nth}`,aura:nth > 1 ? 'Aura 2' : 'Aura',stance:'Stance',exilus:'Exilus'}[kind];
      seen.add(kind);
      select.addEventListener('change',() => {
        const selected = modsById.get(select.value);
        slot.modId = select.value;
        slot.rank = selected ? maxModRank(selected) : 0;
        renderSlots();
        slotGrid.children[index].querySelector('select').focus();
        updateResults();
      });
      polarSelect.addEventListener('change',() => { slot.polarity = polarSelect.value; updateResults(); });
      modRank.addEventListener('input',() => {
        slot.rank = integer(modRank.value,maxModRank(selectedMod));
        description.textContent = effectsAtRank(selectedMod,slot.rank).map(value => value.replace(/<[^<>]+>/g,'')).join(' · ');
        updateResults();
      });
      modRank.addEventListener('change',() => { modRank.value = slot.rank; });
      return node('fieldset',{class:'tool-slot'},node('legend',{},label),field('Mod',select),
        node('div',{class:'tool-slot-controls'},field('Rank',modRank),field('Slot polarity',polarSelect)),output,description);
    }));
    slotNote.textContent = normalized(item.category) === 'melee' && !item.weaponClass && ['melee','rifle'].includes(normalized(item.type)) ?
      'The catalog lacks this weapon’s melee class. Match its Stance in the in-game Arsenal.' : '';
  }

  function updateSetup() {
    state = cleanBuild({...state,rank:rank.value,mastery:mastery.value,forma:forma.value,
      doubled:doubled.querySelector('input').checked,exilus:exilus.querySelector('input').checked},item,modsById);
    renderSetup();
    renderSlots();
    updateResults();
  }

  search.addEventListener('input',renderEquipment);
  modSearch.addEventListener('input',() => {renderSlots(); updateResults();});
  rank.addEventListener('change',updateSetup);
  mastery.addEventListener('change',updateSetup);
  forma.addEventListener('change',updateSetup);
  doubled.addEventListener('change',updateSetup);
  exilus.addEventListener('change',updateSetup);
  equipmentSelect.addEventListener('change',() => {
    item = byId.get(equipmentSelect.value);
    state = cleanBuild({mastery:state.mastery,doubled:state.doubled},item,modsById);
    modSearch.value = '';
    activeName = '';
    saveName.value = '';
    refreshSaves();
    renderSetup();
    renderSlots();
    updateResults();
  });
  renderEquipment();
  renderSetup();
  renderSlots();
  updateResults();
  refreshSaves();
  root.append(setup,node('div',{class:'tool-grid'},modPanel,statPanel),savePanel);
  container.replaceChildren(root);
}

function masteryCategory(item) {
  if (isFrame(item)) return 'Warframes';
  if (normalized(item.type) === 'necramech') return 'Necramechs';
  if (['pets','sentinels','companions'].includes(normalized(item.category))) return 'Companions';
  return item.category || item.type || 'Equipment';
}

export function mountMastery(container, catalog) {
  const items = masteryEquipment(catalog).sort((a,b) => masteryName(a).localeCompare(masteryName(b)));
  const pageSize = 24;
  let page = 0;
  let records = readStorage('mastery',catalog)?.records || Object.create(null);
  const root = node('div',{class:'player-tools'});
  const totals = node('div',{class:'tool-summary','aria-live':'polite'});
  const status = statusArea();
  const search = input('search','',{placeholder:'Search by equipment name'});
  const category = choice([['','All categories'], ...[...new Set(items.map(masteryCategory))]
    .sort().map(value => [value,value])],'');
  const progress = choice([['','All equipment'],['wanted','Unowned'],['owned','Owned'],['unfinished','Incomplete'],['complete','Mastered']],'');
  const body = node('tbody');
  const resultCount = node('p',{class:'tool-note','aria-live':'polite'});
  const previous = button('Previous',() => {page -= 1; render();});
  const next = button('Next',() => {page += 1; render();});
  const payload = () => ({version:VERSION,kind:'mastery',records});

  function persist(message = '') {
    const saved = saveStorage('mastery',payload());
    status.textContent = saved ? message : 'Browser storage is unavailable. Export a backup to keep these changes.';
  }

  const controls = section('Equipment progress',
    totals,
    note('Track the highest rank each item has ever reached. You can keep its Mastery progress after selling it. Points cover equipment listed here.'),
    node('div',{class:'tool-controls'},field('Search equipment',search),field('Category',category),field('Progress',progress)),
    table(['Equipment','Owned','Highest rank','Mastered','Points'],body),
    node('div',{class:'tool-controls'},previous,resultCount,next));

  const backup = section('Tracker backup',
    note('Progress is stored in this browser. Import merges records using the higher rank and keeps marked ownership.'),
    transferControls('mastery',status,payload,source => {
      const result = parseBackup(source,'mastery',catalog);
      for (const [id,entry] of Object.entries(result.records)) {
        const existing = records[id] || {};
        records[id] = {rank:Math.max(entry.rank,existing.rank || 0),owned:entry.owned || existing.owned === true};
      }
      persist(`${Object.keys(result.records).length} valid equipment record(s) imported.`);
      render();
    }),status);

  function recordFor(item) {
    return records[item.id] || {owned:false,rank:0};
  }

  function updateProgress(item, entry, control, related) {
    if (entry.rank || entry.owned) records[item.id] = entry;
    else delete records[item.id];
    related(entry);
    persist();
    updateTotals();
    if (progress.value) {
      const row = control.closest('tr');
      if (!passesProgress(item)) {
        const index = [...body.rows].indexOf(row);
        render();
        body.rows[Math.min(index,body.rows.length - 1)]?.querySelector('input')?.focus();
      }
    }
  }

  function passesProgress(item) {
    const entry = recordFor(item);
    const mastered = entry.rank === masteryCap(item);
    return ({
      owned:entry.owned,
      wanted:!entry.owned,
      complete:mastered,
      unfinished:!mastered
    })[progress.value] ?? true;
  }

  function renderRow(item) {
    const cap = masteryCap(item);
    const rowEntry = recordFor(item);
    const name = masteryName(item);
    const title = node('strong',{},name);
    const meta = node('small',{class:'tool-note'},[masteryCategory(item),item.masteryReq ? `MR ${item.masteryReq}` : ''].filter(Boolean).join(' · '));
    const nameCell = node('th',{scope:'row'}, title,node('br'),meta);
    const owned = node('input',{type:'checkbox',checked:rowEntry.owned,'aria-label':`Own ${name}`});
    const maxed = node('input',{type:'checkbox',checked:rowEntry.rank === cap,'aria-label':`Mastered ${name}`});
    const rank = input('number',rowEntry.rank,{min:0,max:cap,step:1,'aria-label':`Highest rank for ${name}`});
    const points = node('td',{},num(rowEntry.rank * masteryRate(item)));
    const sync = entry => {
      owned.checked = entry.owned;
      maxed.checked = entry.rank === cap;
      rank.value = entry.rank;
      points.textContent = num(entry.rank * masteryRate(item));
    };
    owned.addEventListener('change',() => updateProgress(item,{...recordFor(item),owned:owned.checked},owned,sync));
    rank.addEventListener('change',() => updateProgress(item,{...recordFor(item),rank:integer(rank.value,cap)},rank,sync));
    maxed.addEventListener('change',() => updateProgress(item,{...recordFor(item),rank:maxed.checked ? cap : 0},maxed,sync));
    return row(nameCell,node('td',{},owned),node('td',{},rank),node('td',{},maxed),points);
  }

  function updateTotals() {
    const counts = masteryTotals(items,records);
    totals.replaceChildren(metric('Mastered',`${num(counts.mastered)} / ${num(counts.total)}`),
      metric('Owned',num(counts.owned)),metric('Equipment mastery points',`${num(counts.earned)} / ${num(counts.available)}`));
  }

  function render() {
    const query = normalized(search.value);
    const results = items.filter(item => [item.name,masteryName(item)].some(name => normalized(name).includes(query)) &&
      (!category.value || masteryCategory(item) === category.value) && passesProgress(item));
    page = integer(page,Math.max(0,Math.ceil(results.length / pageSize) - 1));
    const start = page * pageSize;
    const shown = results.slice(start,start + pageSize);
    body.replaceChildren(...shown.map(renderRow));
    if (!shown.length) body.append(row(node('td',{colspan:5},'No equipment matches these filters.')));
    resultCount.textContent = shown.length ? `${num(start + 1)}–${num(start + shown.length)} of ${num(results.length)}` : 'No results';
    previous.disabled = page === 0;
    next.disabled = start + pageSize >= results.length;
    updateTotals();
  }

  for (const control of [search,category,progress]) control.addEventListener('input',() => {page = 0; render();});
  render();
  root.append(controls,backup);
  container.replaceChildren(root);
}
