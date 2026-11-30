export function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function link(url, label) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return escape(label);
  return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;
}

export function pageHeading(title, text) {
  return `<header class="page-heading"><h1>${escape(title)}</h1><p>${escape(text)}</p></header>`;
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
