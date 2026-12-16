import { copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const site = new URL('site-dist/', root);
await rm(site, { recursive: true, force: true });
await mkdir(site, { recursive: true });

for (const name of ['index.html', 'demo.js', 'site.css']) {
  await copyFile(new URL('docs/' + name, root), new URL(name, site));
}
await copyFile(new URL('public/favicon.svg', root), new URL('favicon.svg', site));
await cp(new URL('docs/assets/', root), new URL('assets/', site), { recursive: true });
await cp(new URL('dist/', root), new URL('app/', site), { recursive: true });
await writeFile(new URL('.nojekyll', site), '');
console.log('Public site staged in site-dist/.');
