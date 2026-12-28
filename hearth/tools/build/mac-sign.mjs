// Ad-hoc signs a macOS bundle from any OS, then checks the result independently of the tool that signed it.
// Apple Silicon kills unsigned or wrongly signed code at launch, and we can't run the app here, so the check recomputes
// every hash the kernel and Gatekeeper look at: code pages, Info.plist, entitlements, CodeResources and the files it lists.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, lstatSync, openSync, readFileSync, readlinkSync, readSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, join, relative, resolve } from 'node:path';
import plist from 'plist';

const cached = resolve(import.meta.dirname, '../../.cache/bin/rcodesign');

export function rcodesignPath() {
  for (const p of [process.env.RCODESIGN, cached, 'rcodesign']) if (p && spawnSync(p, ['--version']).status === 0) return p;
  throw new Error('rcodesign is needed to sign the macOS apps. Install it with:\n  cargo install apple-codesign --locked --no-default-features --root .cache');
}

export function signApp(app) {
  execFileSync(rcodesignPath(), ['sign', app], { stdio: ['ignore', 'ignore', 'pipe'] });
}

const hash = (algo, buf) => createHash(algo).update(buf).digest();
const MACHO = new Set([0xfeedfacf, 0xfeedface]);

function isMachO(file) {
  const fd = openSync(file, 'r'), b = Buffer.alloc(4);
  const n = readSync(fd, b, 0, 4, 0);
  closeSync(fd);
  return n === 4 && (MACHO.has(b.readUInt32LE(0)) || b.readUInt32BE(0) === 0xcafebabe);
}

/** Parses LC_CODE_SIGNATURE and recomputes the page hashes. */
function readSignature(file) {
  const b = readFileSync(file);
  if (!MACHO.has(b.readUInt32LE(0))) throw new Error(`${file}: only thin Mach-O files are expected`);
  let off = 32, sig = null;
  for (let i = 0, n = b.readUInt32LE(16); i < n; i++) {
    if (b.readUInt32LE(off) === 0x1d) {
      const at = b.readUInt32LE(off + 8), len = b.readUInt32LE(off + 12);
      if (at + len !== b.length || at % 16) throw new Error(`${file}: the signature is not the last thing in the file`);
      sig = b.subarray(at, at + len);
    }
    off += b.readUInt32LE(off + 4);
  }
  if (!sig) throw new Error(`${file}: no code signature`);
  if (sig.readUInt32BE(0) !== 0xfade0cc0) throw new Error(`${file}: bad signature blob`);
  const blobs = new Map();
  for (let i = 0; i < sig.readUInt32BE(8); i++) {
    const at = sig.readUInt32BE(16 + i * 8);
    blobs.set(sig.readUInt32BE(12 + i * 8), sig.subarray(at, at + sig.readUInt32BE(at + 4)));
  }
  let best = null;
  for (const [slot, cd] of blobs) {
    if (slot !== 0 && (slot < 0x1000 || slot > 0x1005)) continue;
    if (cd.readUInt32BE(0) !== 0xfade0c02) throw new Error(`${file}: bad code directory`);
    const u = o => cd.readUInt32BE(o);
    const flags = u(12), hashOffset = u(16), identOffset = u(20), nSpecial = u(24), nCode = u(28), limit = u(32), size = cd[36], type = cd[37], page = 1 << cd[39];
    const algo = type === 1 ? 'sha1' : type === 2 ? 'sha256' : null;
    if (!algo) throw new Error(`${file}: unknown hash type ${type}`);
    if (nCode !== Math.ceil(limit / page)) throw new Error(`${file}: page count mismatch`);
    for (let i = 0; i < nCode; i++) {
      const want = cd.subarray(hashOffset + i * size, hashOffset + (i + 1) * size);
      if (!hash(algo, b.subarray(i * page, Math.min(limit, (i + 1) * page))).equals(want)) throw new Error(`${file}: page ${i} does not match its signature`);
    }
    const special = i => i <= nSpecial ? cd.subarray(hashOffset - i * size, hashOffset - (i - 1) * size) : null;
    if (algo === 'sha256') best = { cdhash: hash('sha256', cd).subarray(0, 20), flags, special, pages: nCode, id: cd.subarray(identOffset, cd.indexOf(0, identOffset)).toString() };
  }
  if (!best) throw new Error(`${file}: no SHA-256 code directory`);
  for (const [slot, name] of [[2, 'requirements'], [5, 'entitlements'], [7, 'DER entitlements']]) {
    const blob = blobs.get(slot), want = best.special(slot);
    if (blob && !(want && hash('sha256', blob).equals(want))) throw new Error(`${file}: ${name} do not match`);
  }
  return { ...best, adhoc: !!(best.flags & 2) && !(blobs.get(0x10000)?.length > 8), cpu: b.readUInt32LE(4) === 0x100000c ? 'arm64' : 'x86_64', runtime: !!(best.flags & 0x10000) };
}

/** Works for nested .app and .framework bundles. */
function bundleOf(dir) {
  const fw = dir.endsWith('.framework');
  const contents = fw ? join(dir, 'Versions', readlinkSync(join(dir, 'Versions/Current'))) : join(dir, 'Contents');
  const infoFile = join(contents, fw ? 'Resources/Info.plist' : 'Info.plist');
  const info = plist.parse(readFileSync(infoFile, 'utf8'));
  return { contents, infoFile, info, exe: join(contents, fw ? '' : 'MacOS', info.CFBundleExecutable) };
}

function checkBundle(contents, exe, infoFile) {
  const sig = readSignature(exe);
  const none = Buffer.alloc(32);
  if (!hash('sha256', readFileSync(infoFile)).equals(sig.special(1) ?? none)) throw new Error(`${exe}: Info.plist does not match`);
  const resFile = join(contents, '_CodeSignature/CodeResources');
  const res = readFileSync(resFile);
  if (!hash('sha256', res).equals(sig.special(3) ?? none)) throw new Error(`${exe}: CodeResources does not match`);
  const listed = plist.parse(res.toString('utf8')).files2;
  let n = 0;
  for (const [name, rule] of Object.entries(listed)) {
    const p = join(contents, name);
    if (rule.optional && !existsSync(p)) continue;
    const st = lstatSync(p);
    if (rule.symlink !== undefined) { if (!st.isSymbolicLink() || readlinkSync(p) !== rule.symlink) throw new Error(`${name}: symlink differs`); }
    else if (rule.cdhash) {
      if (!readSignature(st.isDirectory() ? bundleOf(p).exe : p).cdhash.equals(Buffer.from(rule.cdhash, 'base64'))) throw new Error(`${name}: nested code was changed after the app was sealed`);
    }
    else if (!hash('sha256', readFileSync(p)).equals(Buffer.from(rule.hash2, 'base64'))) throw new Error(`${name}: sealed file differs`);
    n++;
  }
  // Anything present but unlisted makes `codesign --verify --strict` (and Gatekeeper) reject the bundle.
  const exeName = relative(contents, exe);
  const walk = (d, out = []) => { for (const f of readdirSync(d)) { const p = join(d, f), r = relative(contents, p); if (listed[r]) continue; lstatSync(p).isDirectory() ? walk(p, out) : out.push(r); } return out; };
  const loose = walk(contents).filter(r => r !== exeName && !/^(Info\.plist|PkgInfo|_CodeSignature\/.*)$/.test(r) && !/(^|\/)\.DS_Store$/.test(r) && r !== relative(contents, infoFile));
  if (loose.length) throw new Error(`${contents}: unsealed files: ${loose.slice(0, 5).join(', ')}`);
  return { ...sig, sealed: n };
}

export function verifyApp(app) {
  let machos = 0, bundles = 0, flags = new Set(), cpus = new Set();
  const visit = d => {
    for (const f of readdirSync(d)) {
      const p = join(d, f), st = lstatSync(p);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { visit(p); continue; }
      if (st.size > 4 && isMachO(p)) { const s = readSignature(p); machos++; cpus.add(s.cpu); flags.add(`${s.adhoc ? 'ad-hoc' : 'NOT AD-HOC'}${s.runtime ? '+runtime' : ''}`); }
    }
  };
  visit(app);
  const bundle = dir => {
    const { contents, infoFile, info, exe } = bundleOf(dir);
    const s = checkBundle(contents, exe, infoFile);
    if (s.id !== info.CFBundleIdentifier) throw new Error(`${exe}: signed as ${s.id}, bundle id is ${info.CFBundleIdentifier}`);
    bundles++;
    return s;
  };
  const main = bundle(app);
  const fw = join(app, 'Contents/Frameworks');
  for (const f of readdirSync(fw)) if (/\.(app|framework)$/.test(f)) bundle(join(fw, f));
  if (cpus.size !== 1 || flags.size !== 1 || ![...flags][0].startsWith('ad-hoc')) throw new Error(`${basename(app)}: mixed signatures (${[...cpus]}; ${[...flags]})`);
  console.log(`  ${basename(app)}: ${main.id}, ${[...cpus]} ${[...flags]}, ${machos} Mach-O files and ${bundles} bundles verified, ${main.sealed} sealed entries in the app`);
}

if (process.argv[1] === import.meta.filename) verifyApp(resolve(process.argv[2]));
