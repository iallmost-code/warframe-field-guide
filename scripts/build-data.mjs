import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({ options: { ref: { type: 'string' }, cache: { type: 'string' } } });
const categories = ['Warframes', 'Primary', 'Secondary', 'Melee', 'Arch-Gun', 'Arch-Melee', 'Mods', 'Relics', 'Resources', 'Arcanes', 'Archwing', 'Pets', 'Sentinels', 'SentinelWeapons', 'Components', 'Misc', 'Fish', 'Gear', 'Railjack'];
const githubApi = 'https://api.github.com/repos/WFCD/warframe-items';
const repository = 'https://github.com/WFCD/warframe-items';
const officialUrl = 'https://www.warframe.com/droptables';
const output = new URL('../public/data/', import.meta.url);

async function remote(url) {
  const headers = process.env.GITHUB_TOKEN && url.startsWith('https://api.github.com/') ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response.text();
}

async function sourceFile(filename, download) {
  if (!options.cache) return download();
  const path = resolve(options.cache, filename);
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const body = await download();
    await writeFile(path, body, 'utf8');
    return body;
  }
}

// The public export leaves |PLACEHOLDER| codes in Warframe passives. These are the finished sentences from the wiki.
// It also lists only half of Sirius & Orion's abilities and leaves out the Zid-An Arcanes.
const { passives, abilities: extraAbilities, arcanes: extraArcanes } = JSON.parse(await readFile(new URL('./passives.json', import.meta.url), 'utf8'));
const withPassive = (item) => /\|[A-Z_]+\|/.test(item.passiveDescription ?? '') && passives[item.uniqueName]
  ? { ...item, passiveDescription: passives[item.uniqueName].text } : item;
const withAbilities = (item) => {
  const extra = (extraAbilities[item.uniqueName] ?? []).filter(({ name }) => !item.abilities?.some((ability) => ability.name === name));
  return extra.length ? [...item.abilities ?? [], ...extra] : item.abilities;
};
const readable = (text) => text?.replace(/\|[A-Z]+_TYPE\| /g, '').replace('|LEFT_ATTACK|', 'Left attack:').replace('|RIGHT_ATTACK|', 'Right attack:');
// The community catalog repeats some Requiem rows under a relic it could not name.
const namedDrops = (drops) => drops?.filter(({ location }) => !/undefined Relic/.test(location ?? ''));

const dropText = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const dropKey = (name) => name.normalize('NFKC').toLowerCase().trim();
const statsKeys = ['health', 'shield', 'armor', 'power', 'sprintSpeed', 'strength', 'range', 'totalDamage', 'criticalChance', 'criticalMultiplier', 'procChance', 'statusChance', 'fireRate', 'accuracy', 'reloadTime', 'magazineSize', 'multishot', 'followThrough', 'comboDuration', 'blockingAngle', 'slamAttack', 'heavyAttackDamage', 'baseDrain', 'fusionLimit', 'disposition'];
const infoKeys = [...statsKeys, 'masteryReq', 'productCategory', 'slot', 'trigger', 'noise', 'rarity', 'polarity', 'polarities', 'aura', 'auraPolarity', 'stancePolarity', 'exilusPolarity', 'compatName', 'isAugment', 'isUtility', 'isPrime', 'vaulted', 'tradable', 'masterable', 'codexSecret', 'introduced', 'releaseDate', 'estimatedVaultDate', 'vaultDate', 'buildPrice', 'buildTime', 'buildQuantity', 'marketCost', 'bpCost', 'tags', 'sex', 'levelStats', 'damage', 'attacks', 'passiveDescription', 'exalted'];
const select = (source, keys) => Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));

function parseOfficial(html) {
  const sections = [];
  const byItem = Object.create(null);
  const extractedDate = /<b>Last Update:<\/b>\s*([^<\r\n]+)/.exec(html)?.[1].trim();
  const updatedAt = new Date(`${extractedDate} UTC`).toISOString().slice(0, 10);
  for (const [, id, title, body] of html.matchAll(/<h3 id="([^"]+)">([^<]+)<\/h3>([\s\S]*?)(?=<h3 id=|<\/body>)/g)) {
    const section = { id, name: dropText(title).replace(/:$/, ''), rows: [] };
    const reverse = id.endsWith('ByDrop');
    const enemySection = id.endsWith('ByAvatar');
    let location, rotation, stage, tableChance, itemHeading;

    for (const [, markup] of body.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)) {
      const cells = [...markup.matchAll(/<(td|th)\b[^>]*>(.*?)<\/\1>/gs)].map(([, kind, text]) => ({ kind, value: dropText(text) }));
      const [first, second, third] = cells.map(({ value }) => value);
      if (cells[0]?.kind === 'th') {
        if (first === 'Source') continue;
        if (first.startsWith('Rotation ')) {
          rotation = first.slice('Rotation '.length);
          stage = undefined;
        } else if (reverse) {
          itemHeading = first;
        } else {
          location = first;
          rotation = stage = undefined;
          tableChance = enemySection ? Number(/([\d.]+)%$/.exec(second)?.[1]) : undefined;
          if (enemySection && !Number.isFinite(tableChance)) throw new Error(`Missing table chance in ${id}: ${first}`);
        }
        continue;
      }
      if (cells[1]?.kind === 'th') {
        stage = second;
        continue;
      }
      if (cells.length < 2) continue;
      const outcome = third ?? second;
      const probability = /^(.*?)\s*\(([\d.]+)%\)$/.exec(outcome);
      if (!probability) throw new Error(`Unrecognized probability in ${id}: ${JSON.stringify(cells)}`);
      const chance = Number(probability[2]);
      const rollChance = reverse ? Number(/([\d.]+)%$/.exec(second)?.[1]) : tableChance;
      if (reverse && !Number.isFinite(rollChance)) throw new Error(`Missing table chance in ${id}: ${JSON.stringify(cells)}`);
      const row = {
        item: reverse ? itemHeading : third === undefined ? first : second,
        location: reverse ? first : location,
        rotation,
        stage,
        rarity: probability[1].trim(),
        chance,
        tableChance: rollChance,
        overallChance: rollChance <= 100 ? Number((rollChance * chance / 100).toFixed(6)) : undefined,
      };
      if (!row.item || !row.location) throw new Error(`Missing an item or location in ${id}`);
      section.rows.push(row);
      if (!reverse) {
        const { item, ...source } = row;
        (byItem[dropKey(item)] ??= []).push({ section: section.name, sectionId: id, ...source });
      }
    }
    sections.push(section);
  }
  if (sections.length < 18 || sections.reduce((count, { rows }) => count + rows.length, 0) < 40_000) {
    throw new Error('The official drop export has fewer tables or rows than expected. Check its structure before publishing.');
  }
  for (const section of sections.filter(({ id }) => id.endsWith('ByDrop'))) {
    for (const { item, ...row } of section.rows) {
      const entries = byItem[dropKey(item)] ??= [];
      const alreadyIndexed = entries.some((candidate) => candidate.location === row.location && candidate.chance === row.chance && candidate.tableChance === row.tableChance);
      if (!alreadyIndexed) entries.push({ section: section.name, sectionId: section.id, ...row });
    }
  }
  return { source: { name: 'Digital Extremes · Warframe PC Drops', url: officialUrl }, updatedAt, sections, byItem };
}

const slug = (name) => name.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function buildCatalog(items, official, metadata, imageManifest) {
  const revision = metadata.sha;
  const imageUrl = `https://raw.githubusercontent.com/WFCD/warframe-items/${revision}/data/img/`;
  const masteryUrl = 'https://wiki.warframe.com/w/Mastery_Rank';
  const source = { name: 'Warframe Community Developers · Warframe Items', url: repository, revision, imageUrl, dropUrl: officialUrl, dropUpdatedAt: official.updatedAt, masteryUrl };
  const existingImages = new Set(imageManifest.tree.filter(({ type }) => type === 'blob').map(({ path }) => path));
  const idCount = new Set();
  const rawCatalog = new Map(categories.flatMap((category) => items[category].map((item) => [item.uniqueName, item])));
  const primaryRelics = new Map();

  function image(item) {
    if (item.imageName && existingImages.has(item.imageName)) {
      return { image: imageUrl + encodeURIComponent(item.imageName), imageName: item.imageName, imageSource: repository };
    }
    return {};
  }

  function idFor(group, name, uniqueName) {
    const base = `${group}-${slug(name)}`;
    const id = idCount.has(base) ? `${base}-${createHash('sha256').update(uniqueName).digest('hex').slice(0, 10)}` : base;
    if (idCount.has(id)) throw new Error(`Duplicate catalog item: ${uniqueName}`);
    idCount.add(id);
    return id;
  }

  function component(reference, parent) {
    const found = rawCatalog.get(reference.uniqueName);
    if (!found) return { uniqueName: reference.uniqueName, itemCount: reference.itemCount };
    const sources = found.drops?.map(({ type }) => type).filter((type) => type?.toLowerCase().startsWith(parent.name.toLowerCase()));
    const name = sources?.[0] ?? (found.category === 'Components' ? `${parent.name} ${found.name}` : found.name);
    return {
      uniqueName: found.uniqueName,
      name,
      part: found.name,
      itemCount: reference.itemCount,
      ...image(found),
      drops: found.category === 'Components' ? namedDrops(found.drops) : undefined,
    };
  }

  function entry(source, group, extra = {}) {
    const item = withPassive(source);
    const description = item.description ?? item.levelStats?.at(-1)?.stats?.join('\n') ?? '';
    const statusChance = item.procChance;
    const damageByType = item.damage && Object.fromEntries(Object.entries(item.damage).filter(([key, value]) => key !== 'total' && value > 0));
    return {
      id: idFor(group, item.name, item.uniqueName),
      uniqueName: item.uniqueName,
      name: item.name,
      type: item.type ?? item.category,
      description,
      category: item.category,
      ...image(item),
      ...select(item, infoKeys),
      wiki: item.wikiaUrl,
      wikiUrl: item.wikiaUrl,
      stats: select({ ...item, statusChance }, statsKeys),
      statusChance,
      damageByType,
      abilities: withAbilities(item)?.map(({ uniqueName, name, description, imageName }) => ({ uniqueName, name, description: readable(description), ...image({ imageName }) })),
      components: item.components?.map((part) => component(part, item)),
      drops: namedDrops(item.drops),
      ...extra,
    };
  }

  const officialRelicRows = official.sections.find(({ id }) => id === 'relicRewards').rows;
  const officialRelics = Object.groupBy(officialRelicRows, ({ location }) => dropKey(location));
  const relicName = (name) => name.replace(/^Requiem (i|ii|iii|iv) Relic$/i, (_, numeral) => `Requiem ${numeral.toUpperCase()} Relic`);
  for (const raw of items.Relics.filter(({ excludeFromCodex }) => !excludeFromCodex)) {
    const [, stem, refinement] = /^(.*?)\s+(Intact|Exceptional|Flawless|Radiant)$/.exec(raw.name) ?? [];
    const name = relicName(stem ? `${stem} Relic` : raw.name);
    if (!primaryRelics.has(name)) primaryRelics.set(name, { variants: new Map() });
    const relic = primaryRelics.get(name);
    const key = refinement ?? 'Intact';
    if (!relic.variants.has(key)) relic.variants.set(key, raw);
  }
  for (const [row] of Object.values(officialRelics)) {
    const [, label] = /^(.*? Relic) \((?:Intact|Exceptional|Flawless|Radiant)\)$/.exec(row.location) ?? [];
    if (!label) continue;
    const name = relicName(label);
    if (!primaryRelics.has(name)) primaryRelics.set(name, { variants: new Map() });
  }

  const refinements = ['Intact', 'Exceptional', 'Flawless', 'Radiant'];
  const relics = [...primaryRelics].map(([name, { variants }]) => {
    const tier = name.split(' ')[0];
    const base = variants.get('Intact') ?? variants.values().next().value ?? {
      uniqueName: `official-relic:${name}`,
      type: 'Relic',
      category: 'Relics',
      imageName: items.Relics.find((item) => item.name.startsWith(`${tier} `) && item.name.endsWith(' Intact'))?.imageName,
    };
    const rewardsByRefinement = {};
    for (const refinement of refinements) {
      const gameRows = officialRelics[dropKey(`${name} (${refinement})`)];
      const communityRows = variants.get(refinement)?.rewards;
      if (gameRows?.length) {
        const partByName = Object.groupBy(communityRows ?? [], ({ item }) => dropKey(item.name));
        rewardsByRefinement[refinement] = gameRows.map(({ item, chance, rarity }) => ({
          name: item,
          item,
          chance,
          rarity,
          uniqueName: partByName[dropKey(item)]?.[0]?.item.uniqueName,
          source: officialUrl,
        }));
      } else if (communityRows?.length) {
        rewardsByRefinement[refinement] = communityRows.map(({ item, chance, rarity }) => ({ name: item.name, item: item.name, uniqueName: item.uniqueName, chance, rarity, source: repository }));
      }
    }
    const baseDrops = official.byItem[dropKey(name)] ?? [];
    const drops = [...baseDrops, ...refinements.flatMap((quality) => (official.byItem[dropKey(`${name} (${quality})`)] ?? []).map((drop) => ({ ...drop, refinement: quality })))];
    return entry({ ...base, name, drops }, 'relic', { tier, rewards: rewardsByRefinement.Intact ?? [], refinements: rewardsByRefinement });
  });

  function modVariant(item) {
    if (item.wikiaUrl?.includes('/Flawed_') || /\/Beginner\/|ModBeginner$/i.test(item.uniqueName)) return 'Flawed';
    if (/\/Intermediate\/|ModIntermediate$/i.test(item.uniqueName)) return 'Intermediate';
    if (/\/Expert\/|ModExpert$/i.test(item.uniqueName)) return 'Expert';
    return undefined;
  }

  const compareName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
  const named = (category, group) => items[category].filter((item) => !item.excludeFromCodex).map((item) => entry(item, group));
  // 'Mod Set Mod' entries are empty set-bonus placeholders, not mods a player can acquire.
  const modAvailable = (item) => item.type !== 'Mod Set Mod' && (!item.excludeFromCodex || (item.wikiAvailable && !!item.releaseDate && item.type !== 'Focus Way'));
  const mods = items.Mods.filter(modAvailable)
    .sort((a, b) => compareName(a, b) || Number(!!modVariant(a)) - Number(!!modVariant(b)) || (b.fusionLimit ?? 0) - (a.fusionLimit ?? 0))
    .map((item) => entry(item, 'mod', { variant: modVariant(item) }));
  const specialWeaponTypes = { 'Exalted Weapon': 'Exalted', Amp: 'Amp', 'Kitgun Component': 'Kitgun Components' };
  const chambers = new Set(['Catchmoon', 'Gaze', 'Rattleguts', 'Sporelacer', 'Tombfinger', 'Vermisplicer']);
  const specialWeapons = items.Misc.flatMap((item) => {
    const isChamber = chambers.has(item.name);
    const category = isChamber ? 'Kitgun Components' : specialWeaponTypes[item.type];
    if (!category || (item.excludeFromCodex && item.type !== 'Exalted Weapon')) return [];
    const countsForMastery = isChamber || (category === 'Amp' && item.name.endsWith(' Prism'));
    const masteryDisplayName = item.name === 'Mote Prism' ? 'Mote Amp' : undefined;
    const stats = countsForMastery ? { masterable: true, masteryItem: true, masteryDisplayName, masterySource: masteryUrl } : {};
    return [entry(item, 'weapon', { category, sourceCategory: item.category, ...stats })];
  });
  const materialTypes = new Set(['Resource', 'Fish Part', 'Alloy', 'Medallion', 'Ayatan Star', 'Ayatan Sculpture', 'Eidolon Shard', 'Cut Gem', 'Pet Resource', 'Equipment Adapter']);
  // Reward bundles, dog tags, pigments and challenge strings are game-internal items, not materials a player can farm or hold.
  const internalMaterial = (item) => /FusionBundle|EndoJackpotBundle|EndoTier|Endo(Common|Uncommon)$|AvionicsEndo$|(AutoShared|EntratiLab|HexSyndicate|Zariman)DogTag$|SyndicateDogTags\/DogTag$|DojoColorPigment$|\/Seasons\/|\/Plants\/MiscItems\/PlantItem$/.test(item.uniqueName);
  const materialName = (item) => item.name === 'Dna Stabilizers' ? { ...item, name: 'DNA Stabilizers' } : item;
  const additionalMaterials = items.Misc.filter((item) => materialTypes.has(item.type) && !item.excludeFromCodex && !item.uniqueName.startsWith('/Lotus/StoreItems/') && !internalMaterial(item)).map(materialName);
  const groups = {
    warframes: items.Warframes.filter(({ masterable, excludeFromCodex }) => masterable && !excludeFromCodex).map((item) => entry(item, 'warframe')),
    weapons: [
      ...['Primary', 'Secondary', 'Melee', 'Arch-Gun', 'Arch-Melee'].flatMap((category) => named(category, 'weapon')).map((item) => item.name === 'Sirocco' ? { ...item, category: 'Amp', sourceCategory: item.category, masteryItem: true, masterySource: masteryUrl } : item),
      ...specialWeapons,
      ...items.SentinelWeapons.filter(({ masterable }) => masterable).map((item) => entry(item, 'weapon', { category: 'Companion Weapons', sourceCategory: item.category })),
    ],
    mods,
    relics,
    resources: [...named('Resources', 'resource').filter((item) => !internalMaterial(item)), ...additionalMaterials.map((item) => entry(item, 'resource', { category: 'Resources', sourceCategory: item.category }))],
    arcanes: [...named('Arcanes', 'arcane'), ...extraArcanes.filter(({ uniqueName }) => !items.Arcanes.some((item) => item.uniqueName === uniqueName))
      .map((item) => entry({ ...item, drops: official.byItem[dropKey(item.name)]?.map(({ location, rotation, chance, rarity }) => ({ location: rotation ? `${location}, Rotation ${rotation}` : location, type: item.name, chance, rarity })) }, 'arcane'))],
    archwing: named('Archwing', 'archwing'),
    companions: [...named('Sentinels', 'companion'), ...named('Pets', 'companion')],
    railjack: items.Railjack.map(item => entry(item, 'railjack', { category: 'Railjack weapons', masterable: false })),
  };
  for (const group of Object.values(groups)) group.sort(compareName);
  return { source, updatedAt: metadata.commit.committer.date, groups };
}

if (options.cache) await mkdir(resolve(options.cache), { recursive: true });
const branch = JSON.parse(await sourceFile('wf-meta.json', () => remote(`${githubApi}/branches/master`)));
const revision = options.ref ?? branch.commit.sha;
const metadata = revision === branch.commit.sha
  ? branch.commit
  : JSON.parse(await sourceFile(`wf-meta-${revision}.json`, () => remote(`${githubApi}/commits/${encodeURIComponent(revision)}`)));

const raw = `https://raw.githubusercontent.com/WFCD/warframe-items/${metadata.sha}/data/json/`;
const cacheName = (name) => revision === branch.commit.sha ? name : `${metadata.sha}-${name}`;
async function getImageManifest() {
  const tree = async (sha) => JSON.parse(await remote(`${githubApi}/git/trees/${sha}`)).tree;
  const root = await tree(metadata.commit.tree.sha);
  const data = await tree(root.find(({ path }) => path === 'data').sha);
  return remote(`${githubApi}/git/trees/${data.find(({ path }) => path === 'img').sha}`);
}

const [itemPairs, imageManifest, officialHtml] = await Promise.all([
  Promise.all(categories.map(async (type) => [type, JSON.parse(await sourceFile(cacheName(`${type}.json`), () => remote(`${raw}${type}.json`)))])),
  sourceFile(cacheName('wf-images.json'), getImageManifest).then(JSON.parse),
  sourceFile('official-drops.html', () => remote(officialUrl)),
]);
if (imageManifest.truncated) throw new Error('The image tree is incomplete.');
const official = parseOfficial(officialHtml);
const catalog = buildCatalog(Object.fromEntries(itemPairs), official, metadata, imageManifest);

await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(new URL('catalog.json', output), JSON.stringify(catalog) + '\n'),
  writeFile(new URL('drops.json', output), JSON.stringify(official) + '\n'),
]);
console.log('Warframe catalog:', Object.fromEntries(Object.entries(catalog.groups).map(([group, entries]) => [group, entries.length])));
console.log(`Official PC drops (${official.updatedAt}): ${official.sections.length} sections and ${official.sections.reduce((n, { rows }) => n + rows.length, 0)} rows`);
