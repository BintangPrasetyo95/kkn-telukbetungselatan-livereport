// Tests stay offline: requests the page makes to the three.js CDN are answered from node_modules/three
// (same version, pinned in package.json and in the import map of index.html).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'three');

/** @param {import('playwright').BrowserContext | import('playwright').Page} target */
export async function routeThree(target) {
  await target.route('https://cdn.jsdelivr.net/npm/three@*/**', (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//, '');
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT)) return route.abort();
    return route.fulfill({ path: file, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
  });
}
