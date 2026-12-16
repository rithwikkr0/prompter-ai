import { copyFile, cp, rm, stat } from 'node:fs/promises';

const builtAssets = new URL('../dist/assets/', import.meta.url);
const extensionAssets = new URL('../extension/assets/', import.meta.url);

// Validate the popup entrypoints before replacing the previous generated assets.
await Promise.all(['index.js', 'index.css'].map(async name => {
  const entry = await stat(new URL(name, builtAssets));
  if (!entry.isFile() || !entry.size) throw new Error('Empty build entry: ' + name);
}));

await rm(extensionAssets, { recursive: true, force: true });
await cp(builtAssets, extensionAssets, { recursive: true });
await copyFile(new URL('../dist/LICENSE-Inter.txt', import.meta.url), new URL('LICENSE-Inter.txt', extensionAssets));
console.log('Extension assets generated in extension/assets/.');
