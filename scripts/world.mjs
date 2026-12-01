import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const worldEndpoint = 'https://api.warframestat.us/pc';

export async function fetchWorldState() {
  const response = await fetch(worldEndpoint, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`World state returned ${response.status}`);
  const data = await response.json();
  if (!Number.isFinite(Date.parse(data.timestamp))) throw new Error('World state is missing its timestamp');
  return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await fetchWorldState();
  await writeFile(new URL('../public/data/world.json', import.meta.url), JSON.stringify(data));
  console.log(`Saved world state ${data.timestamp}`);
}
