// Lentera Post hand-in program (Node 22, standard library only).
// Copies the static game and its screenshots beside this file into the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR locally),
// then writes dossier.json with the kit's vendored buildDossier library.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer: dossier text, screenshot count/size, and the
// game tree's entry count, byte total and per-path length.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Lentera Post: dossier.json written (${Buffer.byteLength(dossier)} bytes) to ${out}`);
} catch (err) {
  console.error(`Lentera Post: dossier refused: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
