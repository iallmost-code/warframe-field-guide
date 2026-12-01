export const normalize = value => String(value ?? '').normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function searchEntries(entries, query, type = '') {
  query = normalize(query);
  const tokens = query.split(' ').filter(Boolean);
  return entries.flatMap(entry => {
    if (type && entry.type !== type && entry.group !== type && entry.family !== type) return [];
    if (!query) return [{ entry, score: 0 }];
    const name = normalize(entry.name);
    const haystack = entry.searchText ?? normalize([entry.name, entry.type, entry.category, entry.description, ...entry.keywords ?? []].join(' '));
    if (!tokens.every(token => haystack.includes(token))) return [];
    return [{ entry, score: name === query ? 4 : name.startsWith(query) ? 3 : name.includes(query) ? 2 : 1 }];
  }).sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name)).map(({ entry }) => entry);
}

export function findGuides(guides, query, type = '') {
  if (normalize(query)) return searchEntries(guides, query, type);
  return type ? guides.filter(guide => guide.type === type) : guides.slice();
}

export function matchDrops(rows, query, section = '') {
  const tokens = normalize(query).split(' ').filter(Boolean);
  return rows.filter(row => {
    if (section && row.section !== section) return false;
    const haystack = normalize([row.name, row.location, row.rotation, row.section].join(' '));
    return tokens.every(token => haystack.includes(token));
  });
}

export function timeLeft(timestamp, now = Date.now()) {
  const diff = Date.parse(timestamp) - now;
  if (!Number.isFinite(diff)) return 'Time unavailable';
  if (diff <= 0) return 'Ended';
  const minutes = Math.max(1, Math.ceil(diff / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  return [days ? `${days}d` : '', hours ? `${hours}h` : '', `${minutes % 60}m`].filter(Boolean).join(' ');
}
