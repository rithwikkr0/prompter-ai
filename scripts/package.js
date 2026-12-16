import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../release/package.ps1', import.meta.url));
const shells = process.platform === 'win32' ? ['pwsh', 'powershell.exe'] : ['pwsh'];

for (const shell of shells) {
  const result = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-File', script, ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  if (result.error?.code === 'ENOENT') continue;
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
throw new Error('PowerShell was not found. Install PowerShell 7 or use Windows PowerShell.');
