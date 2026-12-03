// Comet Circuit — the hand-in program (Node 22, standard library only).
//
// It copies this repository's game/ and screenshots/ into the output
// directory and writes /output/dossier.json with the vendored make.fun
// library, exactly as the bounty rules require. Outside the grader's
// container, MAKEFUN_OUTPUT_DIR stands in for /output:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Before it writes the dossier it runs its own pre-flight checks (the same
// caps the gate enforces) so a broken entry fails loudly here, on this
// machine, instead of silently on the server.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps, as the rules state them.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const fmt = (n: number): string => n.toLocaleString('en-US');

// Walk a directory tree and return every entry (files, directories, anything
// else) as paths relative to the tree root, with file sizes.
function walkTree(root: string): { rel: string; bytes: number; isDir: boolean; isFile: boolean }[] {
  const found: { rel: string; bytes: number; isDir: boolean; isFile: boolean }[] = [];
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const abs = rel === '' ? root : join(root, rel);
    let entries;
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      found.push({ rel, bytes: 0, isDir: false, isFile: false });
      continue;
    }
    for (const e of entries) {
      const child = rel === '' ? e.name : `${rel}${sep}${e.name}`;
      const st = lstatSync(join(root, child));
      found.push({ rel: child, bytes: st.size, isDir: st.isDirectory(), isFile: st.isFile() });
      if (st.isDirectory()) stack.push(child);
    }
  }
  return found;
}

// Image dimensions without a decoder: PNG reads them from the IHDR chunk,
// JPEG from its first start-of-frame marker.
function imageDimensions(buf: Buffer): { w: number; h: number } | null {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return null;
}

// Pre-flight: every refusal the gate would make of game/ and screenshots/,
// one line each, so the failure is readable before anything is submitted.
function preflightChecks(out: string): string[] {
  const problems: string[] = [];

  const gameRoot = join(out, 'game');
  if (!existsSync(gameRoot) || !lstatSync(gameRoot).isDirectory()) {
    problems.push('game/ is missing or not a directory (it holds the playable game, index.html at its root)');
    return problems;
  }
  const entries = walkTree(gameRoot);
  if (entries.length > CAPS.game_max_files) {
    problems.push(`game/ has ${fmt(entries.length)} files and directories (max ${fmt(CAPS.game_max_files)})`);
  }
  const files = entries.filter((e) => e.isFile);
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  if (totalBytes > CAPS.game_max_bytes) {
    problems.push(`game/ files total ${fmt(totalBytes)} bytes (max ${fmt(CAPS.game_max_bytes)})`);
  }
  for (const e of entries) {
    if (!e.isDir && !e.isFile) problems.push(`game/${e.rel} is a symlink or special file (game/ holds plain files and directories only)`);
    if (Buffer.byteLength(e.rel) > CAPS.game_path_max_bytes) {
      problems.push(`game/${e.rel} is a path of ${fmt(Buffer.byteLength(e.rel))} bytes (max ${fmt(CAPS.game_path_max_bytes)})`);
    }
  }
  const index = files.find((f) => f.rel === 'index.html');
  if (!index) problems.push('game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    problems.push(`game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
  }

  const shotsRoot = join(out, 'screenshots');
  if (!existsSync(shotsRoot) || !lstatSync(shotsRoot).isDirectory()) {
    problems.push('screenshots/ is missing or not a directory (it holds 3 or 4 screenshots of the game)');
    return problems;
  }
  const shots = readdirSync(shotsRoot, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length < 3) problems.push(`screenshots/ holds ${shots.length} images (at least 3)`);
  if (shots.length > DOSSIER_MAX_IMAGES) problems.push(`screenshots/ holds ${shots.length} images (max ${DOSSIER_MAX_IMAGES})`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const abs = join(shotsRoot, name);
    const bytes = lstatSync(abs).size;
    if (bytes > DOSSIER_MAX_BYTES) {
      problems.push(`screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(DOSSIER_MAX_BYTES)})`);
    }
    const head = readFileSync(abs);
    const isPng = head.subarray(0, 8).equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
    const dims = imageDimensions(head);
    if (dims) {
      const long = Math.max(dims.w, dims.h);
      const short = Math.min(dims.w, dims.h);
      if (long > 1280) problems.push(`screenshots/${name} is ${dims.w}x${dims.h} (long side max 1280)`);
      if (short < 480) problems.push(`screenshots/${name} is ${dims.w}x${dims.h} (short side min 480)`);
    } else if (isPng || isJpeg) {
      problems.push(`screenshots/${name}: could not read its dimensions`);
    }
  }
  return problems;
}

// ---- the hand-in ----------------------------------------------------------

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

const problems = preflightChecks(outDir);
if (problems.length > 0) {
  console.error(`main.ts: refusing to write a dossier (${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exitCode = 1;
} else {
  try {
    const dossier = buildDossier(outDir, CAPS);
    // The grader runs this program twice and requires byte-identical output,
    // so prove determinism here: build the dossier a second time from the
    // same files and refuse to ship a dossier that does not reproduce.
    // (buildDossier returns a fresh Uint8Array each call, so compare bytes,
    // not object identity.)
    const dossierAgain = buildDossier(outDir, CAPS);
    const sameBytes = dossier.length === dossierAgain.length
      && dossier.every((byte, i) => byte === dossierAgain[i]);
    if (!sameBytes) {
      console.error('main.ts: refusing to write a dossier: buildDossier is not deterministic on this entry (two builds differ)');
      process.exitCode = 1;
    } else {
      writeFileSync(join(outDir, 'dossier.json'), dossier);
      const gameFiles = walkTree(join(outDir, 'game')).filter((e) => e.isFile);
      const shotCount = readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.')).length;
      console.log(
        `main.ts: wrote ${relative(process.cwd(), outDir) || outDir}/dossier.json ` +
          `(${fmt(Buffer.byteLength(dossier))} bytes) for ${gameFiles.length} game files and ${shotCount} screenshots.`,
      );
    }
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
      const extra = preflightChecks(outDir);
      for (const p of extra) console.error(`  ${p}`);
      process.exitCode = 1;
    } else {
      throw err;
    }
  }
}
