// Builds the desktop apps: npm run build:desktop [-- --only darwin-arm64,linux-x64] [--no-starter] [--keep]
// Runs on Linux or macOS. Needs dist/ (npm run build:web), curl, zip, and rcodesign for the macOS builds.
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { packager } from '@electron/packager';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import plist from 'plist';
import { electronVersion, electronZipDir, ensureElectron } from './electron-dist.mjs';
import { rcodesignPath, signApp, verifyApp } from './mac-sign.mjs';

const root = resolve(import.meta.dirname, '../..');
const release = join(root, 'release');
const work = join(root, '.cache/desktop');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : ['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64'];
const LABEL = { 'darwin-arm64': 'macOS-AppleSilicon', 'darwin-x64': 'macOS-Intel', 'win32-x64': 'Windows-x64', 'linux-x64': 'Linux-x64' };

if (!existsSync(join(root, 'dist/index.html'))) throw new Error('dist/ is missing: run npm run build:web first');
if (only.some(t => t.startsWith('darwin'))) rcodesignPath();

/* ---------- staging: only what the app needs goes into the asar ---------- */
const stage = join(work, 'app');
rmSync(work, { recursive: true, force: true });
mkdirSync(join(stage, 'electron'), { recursive: true });
cpSync(join(root, 'dist'), join(stage, 'dist'), { recursive: true });
for (const f of ['main.cjs', 'preload.cjs']) copyFileSync(join(root, 'electron', f), join(stage, 'electron', f));
copyFileSync(join(root, 'build/icon.png'), join(stage, 'electron/icon.png'));
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: pkg.name, productName: pkg.productName, version: pkg.version, description: pkg.description, author: 'Hearth', main: 'electron/main.cjs' }, null, 2));

const starterSrc = join(root, 'starter');
const starters = args.includes('--no-starter') || !existsSync(starterSrc) ? [] : readdirSync(starterSrc).filter(n => /\.pdf$/i.test(n) && !n.startsWith('.'));
const starterDir = join(work, 'starter');
mkdirSync(starterDir);
for (const n of starters) copyFileSync(join(starterSrc, n), join(starterDir, n));
console.log(starters.length ? `Including ${starters.length} starter PDF(s): these builds are for private use, not for publishing.` : 'No starter PDFs included.');

const sizeOf = p => { const s = lstatSync(p); return s.isDirectory() ? readdirSync(p).reduce((n, f) => n + sizeOf(join(p, f)), 0) : s.size; };
const mb = n => `${(n / 2 ** 20).toFixed(1)} MB`;

function stripLocales(dir, platform) {
  if (platform !== 'darwin') {
    const locales = join(dir, 'locales');
    for (const f of readdirSync(locales)) if (!/^en-US\.pak/.test(f)) rmSync(join(locales, f));
    return;
  }
  const app = join(dir, 'Hearth.app/Contents');
  for (const res of [join(app, 'Resources'), join(app, 'Frameworks/Electron Framework.framework/Versions/A/Resources')]) {
    for (const f of readdirSync(res)) if (f.endsWith('.lproj') && f !== 'en.lproj') rmSync(join(res, f), { recursive: true });
  }
}

function tidyPlist(app) {
  const file = join(app, 'Contents/Info.plist');
  const p = plist.parse(readFileSync(file, 'utf8'));
  // Electron's template asks for hardware Hearth never touches.
  for (const k of Object.keys(p)) if (/UsageDescription$/.test(k)) delete p[k];
  delete p.NSAppTransportSecurity;
  writeFileSync(file, plist.build(p));
}

const LINUX_NOTE = `Hearth for Linux

Run ./hearth from this folder.

If it stops with a message about the "SUID sandbox helper" (Ubuntu 23.10 and later, and some
other distributions, restrict the sandbox Chromium normally uses), run ./setup.sh once. It asks
for your password to give chrome-sandbox the permissions it needs, and adds Hearth to your
applications menu.
`;
const LINUX_SETUP = `#!/bin/sh
# Lets Chromium's sandbox work on distributions that restrict user namespaces, and adds a menu entry.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
sudo chown root:root "$here/chrome-sandbox"
sudo chmod 4755 "$here/chrome-sandbox"
apps="\${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$apps"
cat > "$apps/hearth.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Hearth
Comment=A fireside reading room for your PDFs
Exec="$here/hearth" %F
Icon=$here/hearth.png
Categories=Office;Viewer;
MimeType=application/pdf;
StartupWMClass=Hearth
EOF
echo "Done. Hearth is in your applications menu."
`;

mkdirSync(release, { recursive: true });
const built = [];
for (const target of only) {
  const [platform, arch] = target.split('-');
  if (!LABEL[target]) throw new Error(`unknown target ${target}`);
  console.log(`\n${target}`);
  await ensureElectron(platform, arch);
  const [dir] = await packager({
    dir: stage, out: join(work, 'out'), platform, arch, electronVersion, electronZipDir,
    name: 'Hearth', executableName: platform === 'linux' ? 'hearth' : 'Hearth',
    appBundleId: 'app.hearth.reader', appVersion: pkg.version, buildVersion: pkg.version,
    appCopyright: 'Hearth', appCategoryType: 'public.app-category.reference',
    icon: join(root, 'build', platform === 'darwin' ? 'icon.icns' : platform === 'win32' ? 'icon.ico' : 'icon.png'),
    asar: true, prune: false, overwrite: true, quiet: true, darwinDarkModeSupport: true, tmpdir: join(work, 'tmp'),
    extraResource: [starterDir],
    win32metadata: { CompanyName: 'Hearth', FileDescription: 'Hearth', ProductName: 'Hearth', InternalName: 'Hearth', OriginalFilename: 'Hearth.exe' },
    extendInfo: {
      CFBundleDocumentTypes: [{ CFBundleTypeName: 'PDF document', CFBundleTypeRole: 'Viewer', LSHandlerRank: 'Alternate', LSItemContentTypes: ['com.adobe.pdf'], CFBundleTypeExtensions: ['pdf'] }],
      NSRequiresAquaSystemAppearance: false,
    },
  });
  stripLocales(dir, platform);

  const exe = join(dir, platform === 'darwin' ? 'Hearth.app' : platform === 'win32' ? 'Hearth.exe' : 'hearth');
  await flipFuses(exe, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: false,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: platform !== 'linux',
  });

  chmodSync(dir, 0o755);
  chmodSync(exe, 0o755);
  if (platform === 'darwin') {
    // Outside the bundle these would not survive the zip, and Chromium's licences have to travel with it.
    const licences = join(exe, 'Contents/Resources/licenses');
    mkdirSync(licences);
    for (const f of ['LICENSE', 'LICENSES.chromium.html']) copyFileSync(join(dir, f), join(licences, f));
    tidyPlist(exe);
    signApp(exe);
    verifyApp(exe);
  }
  if (platform === 'linux') {
    copyFileSync(join(root, 'build/icon.png'), join(dir, 'hearth.png'));
    writeFileSync(join(dir, 'README.txt'), LINUX_NOTE);
    writeFileSync(join(dir, 'setup.sh'), LINUX_SETUP);
    chmodSync(join(dir, 'setup.sh'), 0o755);
  }

  // macOS zips hold just Hearth.app; the others unpack to a "Hearth" folder. -y keeps the framework symlinks.
  const zip = join(release, `Hearth-${pkg.version}-${LABEL[target]}.zip`);
  rmSync(zip, { force: true });
  let cwd = dir, top = 'Hearth.app';
  if (platform !== 'darwin') { cwd = join(work, 'zip', target); top = 'Hearth'; mkdirSync(cwd, { recursive: true }); renameSync(dir, join(cwd, top)); }
  const unpacked = sizeOf(join(cwd, top));
  execFileSync('zip', ['-q', '-r', '-y', '-X', '-9', zip, top], { cwd, stdio: 'inherit' });
  built.push([zip, statSync(zip).size, unpacked]);
  if (platform === 'win32') {
    const setup = join(release, `Hearth-Setup-${pkg.version}.exe`), win = join(root, 'build/windows');
    try {
      execFileSync('makensis', ['-V2', `-DVERSION=${pkg.version}`, `-DAPP=${join(cwd, top)}`, `-DOUT=${setup}`, `-DART=${join(win, 'installer.bmp')}`, `-DICON=${join(root, 'build/icon.ico')}`, join(win, 'installer.nsi')], { stdio: 'inherit' });
      built.push([setup, statSync(setup).size, unpacked]);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      console.log('  makensis is not installed (apt install nsis), so only the zip was made.');
    }
  }
  if (args.includes('--keep')) { rmSync(join(release, target), { recursive: true, force: true }); mkdirSync(join(release, target)); renameSync(join(cwd, top), join(release, target, top)); }
}
rmSync(work, { recursive: true, force: true });
console.log('');
for (const [zip, size, un] of built) console.log(`${zip.slice(root.length + 1)}  ${mb(size)}  (${mb(un)} unpacked)`);
