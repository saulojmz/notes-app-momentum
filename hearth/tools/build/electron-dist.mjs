// Fetches Electron's release zips and checks each one against the checksums that ship inside the official npm package.
// The binaries come from a mirror, so a mismatch aborts the build.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const pkg = JSON.parse(readFileSync(join(root, 'node_modules/electron/package.json'), 'utf8'));
const sums = JSON.parse(readFileSync(join(root, 'node_modules/electron/checksums.json'), 'utf8'));
const mirror = (process.env.ELECTRON_MIRROR || 'https://cdn.npmmirror.com/binaries/electron/').replace(/\/?$/, '/');

export const electronVersion = pkg.version;
export const electronZipDir = join(root, '.cache/electron');

const sha256 = file => new Promise((ok, fail) => {
  const h = createHash('sha256');
  createReadStream(file).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', fail);
});

export async function ensureElectron(platform, arch) {
  const name = `electron-v${electronVersion}-${platform}-${arch}.zip`;
  const expected = sums[name];
  if (!expected) throw new Error(`No official checksum for ${name}`);
  mkdirSync(electronZipDir, { recursive: true });
  const file = join(electronZipDir, name);
  if (!existsSync(file)) {
    // GitHub tags carry a "v"; npmmirror's directories do not.
    const dir = /github\.com/.test(mirror) ? `v${electronVersion}` : electronVersion;
    const url = `${mirror}${dir}/${name}`;
    console.log(`  downloading ${url}`);
    const part = `${file}.part`;
    execFileSync('curl', ['-fsSL', '--retry', '4', '--retry-all-errors', '-o', part, url], { stdio: 'inherit' });
    renameSync(part, file);
  }
  const actual = await sha256(file);
  if (actual !== expected) {
    rmSync(file, { force: true });
    throw new Error(`Checksum mismatch for ${name}\n  expected ${expected}\n  got      ${actual}\nThe download was deleted; nothing was built from it.`);
  }
  console.log(`  ${name}: sha256 matches the npm package`);
  return file;
}

if (process.argv[1] === import.meta.filename) {
  for (const t of ['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64']) await ensureElectron(...t.split('-'));
}
