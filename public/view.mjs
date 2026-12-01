export function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function link(url, label) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return escape(label);
  return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;
}

export function sourcesTab(sources = []) {
  const links = sources.filter(source => source?.url).map(source => link(source.url, source.label));
  return links.length ? `<details class="component-source sources-tab"><summary>Sources</summary><p class="footnote">${links.join(' · ')}</p></details>` : '';
}

export function pageHeading(title, text) {
  return `<header class="page-heading"><h1>${escape(title)}</h1><p>${escape(text)}</p></header>`;
}

export function artHeading(art, title, text, options = {}) {
  const { primary, secondary, large = false, label = '', images = [] } = options;
  const action = (item, style) => item ? `<a class="${style}" href="${escape(item[0])}">${escape(item[1])}</a>` : '';
  return `<header class="art-header art-${escape(art)}${large ? ' art-large' : ''}">
    ${images.length ? `<div class="catalog-artwork" aria-hidden="true">${images.filter(item => /^(https:\/\/|\.\/assets\/)/i.test(item.image ?? '')).slice(0, 3).map(item => `<img src="${escape(item.image)}" alt="" loading="eager">`).join('')}</div>` : ''}
    <div class="art-copy">${label ? `<p class="art-label">${escape(label)}</p>` : ''}
      <h1>${escape(title)}</h1><p class="art-intro">${escape(text)}</p>
      ${primary || secondary ? `<div class="buttons">${action(primary, 'primary-button')}${action(secondary, 'secondary-button')}</div>` : ''}
    </div>
  </header>`;
}

export function artCard([art, title, text, route]) {
  return `<a class="art-card art-${escape(art)}" href="${escape(route)}">
    <div><strong>${escape(title)}</strong><span>${escape(text)}</span></div>
  </a>`;
}

export function table(columns, rows) {
  return `<div class="tool-table-scroll"><table class="data-table"><thead><tr>${columns.map(label => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export function localRead(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export function localWrite(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export async function readData(name) {
  const response = await fetch(`./data/${name}.json`, { signal: AbortSignal.timeout(22000) });
  if (!response.ok) throw new Error(`Could not load ${name} (${response.status})`);
  return response.json();
}
