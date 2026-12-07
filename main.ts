// Striker's Dawn — best-soccer-game-20261207-1600 entry (Node 22, standard library only).
// The game is this directory's game/ folder: plain static files a desktop browser loads
// offline (game/index.html and its ES modules, no library, no network request). This program
// hands it in: it copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Deterministic: no clock, no randomness, no environment reading beyond the output-dir
// override. Running it twice over the same tree produces byte-identical output.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the
// others refuse an entry the scorer would refuse (more than 4 screenshots or one over
// 256 KiB; more than 993 files in game/ or 48 MiB of game files in all, or a path under
// game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// ---- stage the output tree: a clean copy, so a stale file from an earlier run can never
// ride along into the dossier ----

mkdirSync(out, { recursive: true });
for (const dir of ['game', 'screenshots']) {
  const target = join(out, dir);
  rmSync(target, { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// ---- preflight: cheap checks that fail fast with a plain message, before buildDossier ----

const problems: string[] = [];
const gameDir = join(out, 'game');
if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
const shotsDir = join(out, 'screenshots');
let shotNames: string[] = [];
if (!existsSync(shotsDir)) {
  problems.push('screenshots/ is missing');
} else {
  shotNames = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
  if (shotNames.length < 3 || shotNames.length > 4) {
    problems.push(`screenshots/ holds ${shotNames.length} images (need 3 or 4)`);
  }
  for (const name of shotNames) {
    const shotPath = join(shotsDir, name);
    const bytes = lstatSync(shotPath).size;
    if (bytes > 262144) problems.push(`screenshots/${name} is ${bytes} bytes (max 262144)`);
    const head = new Uint8Array(8);
    const fd = openSync(shotPath, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
  }
}
let gameEntries = 0;
let gameBytes = 0;
let indexBytes = -1;
const walk = (dir: string, rel: string): void => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    gameEntries++;
    const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      walk(join(dir, entry.name), childRel);
    } else if (entry.isFile()) {
      const bytes = lstatSync(join(dir, entry.name)).size;
      gameBytes += bytes;
      if (childRel === 'index.html') indexBytes = bytes;
    }
  }
};
if (existsSync(gameDir)) walk(gameDir, '');
if (gameEntries > 993) problems.push(`game/ holds ${gameEntries} files and directories (max 993)`);
if (gameBytes > 50331648) problems.push(`game/ files come to ${gameBytes} bytes (max 50331648)`);
if (indexBytes > 1048576) problems.push(`game/index.html is ${indexBytes} bytes (max 1048576)`);
if (problems.length > 0) {
  console.error(`main.ts: refusing to build the dossier (${problems.length} problem${problems.length === 1 ? '' : 's'}):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exitCode = 1;
  process.exit(1);
}

// ---- dossier: buildDossier writes the exact bytes the scorer expects ----

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
  process.exitCode = 1;
}

console.log(
  `main.ts: wrote ${join(out, 'dossier.json')} for Striker's Dawn ` +
  `(${gameEntries} game entries, ${shotNames.length} screenshots: ${shotNames.join(', ')})`,
);
