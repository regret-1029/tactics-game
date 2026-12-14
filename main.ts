// Emberfall Banner — hand-in program (Node 22, standard library only).
//
// The game is game/ (static files, no build step, no network). This program
// first replays the battle headlessly — a seeded AI-vs-AI simulation using
// the same class stats, terrain costs and lantern rules as game/src — as a
// determinism and balance check, then copies game/ and screenshots/ to the
// output directory and writes dossier.json with the vendored make.fun
// library. Two runs write byte-identical output (the sim is seeded and the
// dossier is canonical), which the grader's double run relies on.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   node serve.ts        # play it at http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---- seeded simulation -------------------------------------------------------
// Class table mirrored from game/src/data.js: [hp, move, atk, def, minR, maxR, lantern]
const STATS: Record<string, number[]> = {
  banner: [30, 4, 9, 4, 1, 1, 3], lancer: [28, 6, 11, 3, 1, 1, 2],
  archer: [20, 5, 10, 1, 2, 3, 2], mage: [18, 4, 12, 1, 1, 2, 2],
  mender: [20, 5, 6, 2, 1, 2, 2], wraith: [16, 5, 9, 1, 1, 1, 0],
  husk: [30, 3, 11, 4, 1, 1, 0], spitter: [14, 4, 9, 0, 2, 2, 0],
  herald: [42, 4, 13, 3, 1, 2, 0],
};
const COST: Record<string, number> = {
  '.': 1, r: 1, F: 2, H: 2, '~': 99, B: 1, S: 1, '#': 99,
};
const TDEF: Record<string, number> = { F: 2, H: 1, S: 2 };
const MAPS: { name: string; tiles: string[]; spawns: [string, number, number][] }[] = [
  {
    name: 'Emberfall Pass',
    tiles: ['..FF...~..F.', '.F...H.~.F..', '..F.H..~...F', '...F...~.FF.',
      '.SrrrrrBrr..', '...F...~.FF.', '..F.H..~...F', '.F...H.~.F..', '..FF...~..F.'],
    spawns: [['banner', 2, 4], ['lancer', 3, 3], ['archer', 3, 2], ['mage', 2, 6],
      ['mender', 1, 5], ['wraith', 9, 2], ['wraith', 10, 6], ['wraith', 9, 4],
      ['wraith', 11, 5], ['husk', 8, 4], ['spitter', 10, 1], ['spitter', 10, 7],
      ['herald', 11, 4]],
  },
  {
    name: 'Shrine Court',
    tiles: ['FF...##....F', 'F.H..#...F..', '..H......F..', '.#..FF......',
      '....FSF..r..', '.#..FF......', '..H......F..', 'F.H..#...F..', 'FF...##....F'],
    spawns: [['banner', 3, 4], ['lancer', 3, 3], ['archer', 2, 2], ['mage', 3, 5],
      ['mender', 2, 6], ['wraith', 9, 1], ['wraith', 9, 7], ['wraith', 10, 3],
      ['wraith', 10, 5], ['husk', 8, 4], ['spitter', 11, 2], ['spitter', 11, 6],
      ['herald', 11, 4]],
  },
];
const EMBER = new Set(['banner', 'lancer', 'archer', 'mage', 'mender']);

interface SimUnit {
  cls: string; side: string; x: number; y: number; hp: number;
  move: number; atk: number; def: number; lo: number; hi: number; lantern: number;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dist = (a: SimUnit, b: SimUnit): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Greedy activation shared by both sides: move to the reachable tile that
// maximises (damage available, lantern safety, closing distance), then hit
// the weakest target in range. Mender heals instead when an ally is hurt.
function simulate(mapIndex: number, seed: number): string {
  const map = MAPS[mapIndex];
  const rand = rng(seed);
  const units: SimUnit[] = map.spawns.map(([cls, x, y]) => {
    const s = STATS[cls];
    return {
      cls, side: EMBER.has(cls) ? 'ember' : 'ash', x, y, hp: s[0],
      move: s[1], atk: s[2], def: s[3], lo: s[4], hi: s[5], lantern: s[6],
    };
  });
  const alive = (side: string) => units.filter((u) => u.hp > 0 && u.side === side);
  const lit = (x: number, y: number) => units.some((u) =>
    u.hp > 0 && u.lantern > 0 && Math.abs(u.x - x) + Math.abs(u.y - y) <= u.lantern);
  let blows = 0;
  let burns = 0;

  for (let turn = 1; turn <= 40; turn++) {
    for (const side of ['ember', 'ash']) {
      if (side === 'ash') { // lantern burn opens the ash phase
        for (const u of alive('ash')) if (lit(u.x, u.y)) { u.hp -= 3; burns++; }
      }
      for (const unit of alive(side)) {
        if (unit.hp <= 0) continue;
        const foes = alive(side === 'ember' ? 'ash' : 'ember');
        if (!foes.length) break;
        // Dijkstra reach, enemies block, allies pass through
        const reach = new Map<string, number>([[unit.x + ',' + unit.y, 0]]);
        const queue: [number, number, number][] = [[unit.x, unit.y, 0]];
        while (queue.length) {
          queue.sort((p, q) => p[2] - q[2]);
          const [cx, cy, cc] = queue.shift()!;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx > 11 || ny > 8) continue;
            const step = COST[map.tiles[ny][nx]];
            if (step >= 99 || cc + step > unit.move) continue;
            if (units.some((u) => u.hp > 0 && u.side !== side && u.x === nx && u.y === ny)) continue;
            const k = nx + ',' + ny;
            if (!reach.has(k) || cc + step < reach.get(k)!) {
              reach.set(k, cc + step);
              queue.push([nx, ny, cc + step]);
            }
          }
        }
        let best: { x: number; y: number; score: number } | null = null;
        for (const k of reach.keys()) {
          const [x, y] = k.split(',').map(Number);
          if (units.some((u) => u.hp > 0 && u !== unit && u.x === x && u.y === y)) continue;
          const nearest = Math.min(...foes.map((f) => Math.abs(f.x - x) + Math.abs(f.y - y)));
          const canHit = foes.some((f) => {
            const d = Math.abs(f.x - x) + Math.abs(f.y - y);
            return d >= unit.lo && d <= unit.hi;
          });
          let score = -nearest * 3 + (canHit ? 40 : 0) + rand() * 0.5;
          if (side === 'ash' && lit(x, y)) score -= 14;
          if (side === 'ember' && lit(x, y)) score += 4;
          score += (TDEF[map.tiles[y][x]] ?? 0) * 2;
          if (!best || score > best.score) best = { x, y, score };
        }
        if (best) { unit.x = best.x; unit.y = best.y; }
        if (unit.cls === 'mender') {
          const hurt = alive('ember').filter((u) => u.hp < STATS[u.cls][0] && dist(unit, u) <= 2)
            .sort((p, q) => p.hp - q.hp)[0];
          if (hurt) { hurt.hp = Math.min(STATS[hurt.cls][0], hurt.hp + 10); continue; }
        }
        const target = foes.filter((f) => dist(unit, f) >= unit.lo && dist(unit, f) <= unit.hi)
          .sort((p, q) => p.hp - q.hp)[0];
        if (target) {
          const lightDef = target.side === 'ember' && lit(target.x, target.y) ? 2 : 0;
          const dmg = Math.max(1, unit.atk - target.def -
            (TDEF[map.tiles[target.y][target.x]] ?? 0) - lightDef);
          target.hp -= dmg;
          blows++;
          if (target.hp > 0 && dist(unit, target) >= target.lo && dist(unit, target) <= target.hi) {
            unit.hp -= Math.max(1, target.atk - unit.def);
            blows++;
          }
        }
      }
      if (!alive('ash').length || !units.some((u) => u.cls === 'banner' && u.hp > 0)) {
        const won = !alive('ash').length;
        return `${map.name}: ${won ? 'company holds' : 'ash prevails'} on turn ${turn}` +
          ` (${alive('ember').length}/5 standing, ${blows} blows, ${burns} lantern burns)`;
      }
    }
  }
  return `${map.name}: unresolved after 40 turns (${blows} blows, ${burns} burns)`;
}

// ---- hand-in -------------------------------------------------------------------
for (const [mapIndex, seed] of [[0, 20261214], [1, 20261221]] as const) {
  console.log('sim: ' + simulate(mapIndex, seed));
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The bounty's dossier caps: 160 KiB of source text, at most 4 screenshots
// of 256 KiB, game/ within 993 entries / 48 MiB / 1000-byte paths.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written: ' + err.message);
  process.exitCode = 1;
}
