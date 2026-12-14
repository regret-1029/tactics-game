// Emberfall Banner — the rules engine. Pure functions over a plain state
// object: no DOM, no timers, no randomness except the seeded rng in state.
// main.js drives it with clicks; main.ts replays it headlessly for the dossier.

import { COLS, ROWS, TERRAIN, CLASSES, MAPS, DIFFICULTIES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

// Small seeded rng (mulberry32) so a battle can be replayed exactly.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build a fresh battle. phase: 'player' | 'enemy' | 'won' | 'lost'.
export function newBattle(mapIndex, difficultyIndex, seed) {
  const map = MAPS[mapIndex];
  const diff = DIFFICULTIES[difficultyIndex];
  const units = map.spawns.map(([cls, x, y, name], i) => {
    const base = CLASSES[cls];
    const isAsh = base.side === 'ash';
    const maxHp = isAsh ? Math.round(base.hp * diff.enemyHp) : base.hp;
    return {
      id: i, cls, name, side: base.side, x, y,
      hp: maxHp, maxHp,
      atk: base.atk + (isAsh ? diff.enemyAtk : 0),
      def: base.def, move: base.move, spd: base.spd,
      range: base.range.slice(), lantern: base.lantern,
      boss: !!base.boss, acted: false, movedTiles: 0, cooldown: 0,
      alive: true,
    };
  });
  const shrine = findShrine(map);
  return {
    mapIndex, difficultyIndex, map, diff, units, shrine,
    turn: 1, phase: 'player', shrineHeldTurns: 0,
    telegraph: [], // tiles the Herald has marked for Ashfall
    rng: makeRng(seed || 20261214),
    log: ['The ash comes down the pass. Hold the shrine, keep the light lit.'],
  };
}

function findShrine(map) {
  for (let y = 0; y < ROWS; y++) {
    const x = map.tiles[y].indexOf('S');
    if (x >= 0) return { x, y };
  }
  return { x: 0, y: 0 };
}

export const terrainAt = (state, x, y) => TERRAIN[state.map.tiles[y][x]];
export const glyphAt = (state, x, y) => state.map.tiles[y][x];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const living = (state, side) =>
  state.units.filter((u) => u.alive && u.side === side);

// Tiles lit by any living lantern-bearer (Manhattan radius). The banner's
// radius 3 is the great light; if she falls every radius shrinks by 1.
export function litTiles(state) {
  const bannerAlive = state.units.some((u) => u.alive && u.cls === 'banner');
  const lit = new Set();
  for (const u of state.units) {
    if (!u.alive || u.lantern <= 0) continue;
    const radius = bannerAlive ? u.lantern : Math.max(1, u.lantern - 1);
    for (let y = u.y - radius; y <= u.y + radius; y++) {
      for (let x = u.x - radius; x <= u.x + radius; x++) {
        if (inBounds(x, y) && manhattan(x, y, u.x, u.y) <= radius) lit.add(key(x, y));
      }
    }
  }
  return lit;
}

export const isLit = (state, x, y) => litTiles(state).has(key(x, y));

// Effective range from a tile: high ground stretches a ranged unit by 1.
export function rangeFrom(state, unit, x, y) {
  const bonus = unit.range[1] > 1 ? terrainAt(state, x, y).rangeBonus : 0;
  return [unit.range[0], unit.range[1] + bonus];
}

export function inRangeFrom(state, unit, x, y, tx, ty) {
  const [lo, hi] = rangeFrom(state, unit, x, y);
  const d = manhattan(x, y, tx, ty);
  return d >= lo && d <= hi;
}

// Dijkstra over terrain costs. Enemies block passage; allies can be passed
// through but not stopped on. Returns Map key -> {cost, prev} for pathing.
export function reachable(state, unit) {
  const dist = new Map();
  const start = key(unit.x, unit.y);
  dist.set(start, { cost: 0, prev: null, x: unit.x, y: unit.y });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > dist.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(state, nx, ny).cost;
      if (step >= 99) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      if (!dist.has(k) || cost < dist.get(k).cost) {
        dist.set(k, { cost, prev: key(cur.x, cur.y), x: nx, y: ny });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Cannot stop on any occupied tile (own start tile excepted).
  for (const [k, node] of [...dist]) {
    if (k === start) continue;
    if (unitAt(state, node.x, node.y)) dist.delete(k);
  }
  return dist;
}

// Reconstruct the tile path from reachable() output, start..goal inclusive.
export function pathTo(reach, x, y) {
  const path = [];
  let node = reach.get(key(x, y));
  if (!node) return path;
  while (node) {
    path.unshift({ x: node.x, y: node.y });
    node = node.prev ? reach.get(node.prev) : null;
  }
  return path;
}

// All red tiles a unit could strike from where it stands (for the overlay).
export function rangeTiles(state, unit, x, y) {
  const [lo, hi] = rangeFrom(state, unit, x === undefined ? unit.x : x, y === undefined ? unit.y : y);
  const cx = x === undefined ? unit.x : x;
  const cy = y === undefined ? unit.y : y;
  const tiles = [];
  for (let ty = cy - hi; ty <= cy + hi; ty++) {
    for (let tx = cx - hi; tx <= cx + hi; tx++) {
      if (!inBounds(tx, ty)) continue;
      const d = manhattan(cx, cy, tx, ty);
      if (d >= lo && d <= hi) tiles.push({ x: tx, y: ty });
    }
  }
  return tiles;
}

// Enemies this unit can attack from its current tile right now.
export function attackTargets(state, unit) {
  return state.units.filter((u) =>
    u.alive && u.side !== unit.side && inRangeFrom(state, unit, unit.x, unit.y, u.x, u.y));
}

// Allies a mender can heal from her current tile (range 1-2, incl. herself
// at distance 0 only when she is the selected unit and hurt).
export function healTargets(state, unit) {
  return state.units.filter((u) =>
    u.alive && u.side === unit.side && u.hp < u.maxHp &&
    manhattan(unit.x, unit.y, u.x, u.y) <= 2);
}

// The damage forecast the UI shows before confirming: every modifier named,
// so the player always knows why a number is what it is. opts: {skill}.
export function forecast(state, attacker, defender, opts) {
  const useSkill = !!(opts && opts.skill) && attacker.cooldown <= 0;
  const lit = litTiles(state);
  const parts = [];
  let atk = attacker.atk;
  parts.push('ATK ' + atk);
  const highBonus = terrainAt(state, attacker.x, attacker.y).atk;
  if (highBonus) { atk += highBonus; parts.push('high ground +' + highBonus); }
  if (useSkill && attacker.cls === 'lancer' && attacker.movedTiles >= 3) {
    atk += 6; parts.push('Ember Charge +6');
  }
  let def = defender.def;
  const pierce = useSkill && attacker.cls === 'archer';
  const terrDef = terrainAt(state, defender.x, defender.y).def;
  const lightDef = defender.side === 'ember' && lit.has(key(defender.x, defender.y)) ? 2 : 0;
  if (pierce) {
    parts.push('Piercing: ignores +' + (terrDef + lightDef) + ' DEF');
  } else {
    if (terrDef) parts.push(terrainAt(state, defender.x, defender.y).name + ' +' + terrDef + ' DEF');
    if (lightDef) parts.push('lantern light +2 DEF');
    def += terrDef + lightDef;
  }
  const damage = Math.max(1, atk - def);
  // Counter: defender strikes back if attacker stands in defender's range.
  let counter = 0;
  const canCounter = defender.hp - damage > 0 &&
    inRangeFrom(state, defender, defender.x, defender.y, attacker.x, attacker.y);
  if (canCounter) {
    const cAtk = defender.atk + terrainAt(state, defender.x, defender.y).atk;
    const aDef = attacker.def + terrainAt(state, attacker.x, attacker.y).def +
      (attacker.side === 'ember' && lit.has(key(attacker.x, attacker.y)) ? 2 : 0);
    counter = Math.max(1, cAtk - aDef);
  }
  const splash = useSkill && attacker.cls === 'mage'
    ? state.units.filter((u) => u.alive && u.side !== attacker.side &&
        u.id !== defender.id && manhattan(u.x, u.y, defender.x, defender.y) === 1)
    : [];
  return {
    damage, counter, canCounter, parts, splash,
    kills: damage >= defender.hp,
    counterKills: counter >= attacker.hp,
    skillUsed: useSkill && ['lancer', 'archer', 'mage'].includes(attacker.cls),
  };
}

// Apply an attack (and counter/splash). Returns event list for animation:
// {kind:'hit'|'counter'|'splash'|'death', unit, amount}.
export function applyAttack(state, attacker, defender, opts) {
  const fc = forecast(state, attacker, defender, opts);
  const events = [];
  defender.hp -= fc.damage;
  events.push({ kind: 'hit', unit: defender, amount: fc.damage, from: attacker });
  state.log.push(attacker.name + ' hits ' + defender.name + ' for ' + fc.damage + '.');
  for (const extra of fc.splash) {
    extra.hp -= 5;
    events.push({ kind: 'splash', unit: extra, amount: 5, from: attacker });
    state.log.push('Cinder Nova splashes ' + extra.name + ' for 5.');
  }
  if (fc.skillUsed) attacker.cooldown = CLASSES[attacker.cls].skill.cd;
  if (defender.hp > 0 && fc.canCounter) {
    attacker.hp -= fc.counter;
    events.push({ kind: 'counter', unit: attacker, amount: fc.counter, from: defender });
    state.log.push(defender.name + ' counters for ' + fc.counter + '.');
  }
  for (const u of state.units) {
    if (u.alive && u.hp <= 0) {
      u.hp = 0; u.alive = false;
      events.push({ kind: 'death', unit: u, amount: 0 });
      state.log.push(u.name + ' falls' + (u.side === 'ash' ? ' into ash.' : '. The light dims.'));
    }
  }
  attacker.acted = true;
  checkEnd(state);
  return events;
}

export function applyHeal(state, mender, target) {
  const amount = Math.min(10, target.maxHp - target.hp);
  target.hp += amount;
  mender.acted = true;
  state.log.push(mender.name + ' mends ' + target.name + ' for ' + amount + '.');
  return [{ kind: 'heal', unit: target, amount, from: mender }];
}

// Banner skill: heal every ally standing in her light.
export function applyRally(state, banner) {
  const lit = litTiles(state);
  const events = [];
  for (const u of living(state, 'ember')) {
    if (!lit.has(key(u.x, u.y)) || u.hp >= u.maxHp) continue;
    const amount = Math.min(6, u.maxHp - u.hp);
    u.hp += amount;
    events.push({ kind: 'heal', unit: u, amount, from: banner });
  }
  banner.cooldown = CLASSES.banner.skill.cd;
  banner.acted = true;
  state.log.push('Sera raises the banner: Rallying Flame mends the company.');
  return events;
}

// Turn order for the initiative panel: fastest first, both sides mixed,
// dead units drop out. Ties break by side then id so it never flickers.
export function turnOrder(state) {
  return state.units
    .filter((u) => u.alive)
    .slice()
    .sort((a, b) => b.spd - a.spd || (a.side < b.side ? -1 : 1) || a.id - b.id);
}

export function checkEnd(state) {
  if (state.phase === 'won' || state.phase === 'lost') return state.phase;
  if (living(state, 'ash').length === 0) {
    state.phase = 'won';
    state.log.push('The last wraith comes apart. Dawn, and the banner still stands.');
  } else if (!state.units.some((u) => u.alive && u.cls === 'banner')) {
    state.phase = 'lost';
    state.log.push('Sera falls, and the great light goes out.');
  } else if (living(state, 'ember').length === 0) {
    state.phase = 'lost';
    state.log.push('The company is gone. The ash keeps the pass.');
  }
  return state.phase;
}

export function scoreBreakdown(state) {
  const standing = living(state, 'ember').length;
  const hpLeft = living(state, 'ember').reduce((n, u) => n + u.hp, 0);
  const shrineSafe = state.shrineHeldTurns === 0;
  const rows = [
    ['Wraiths destroyed', (8 - living(state, 'ash').length) * 100],
    ['Company standing (' + standing + '/5)', standing * 150],
    ['Health remaining', hpLeft * 2],
    ['Shrine untouched', shrineSafe ? 300 : 0],
    ['Speed (turn ' + state.turn + ')', Math.max(0, 600 - (state.turn - 1) * 60)],
  ];
  return { rows, total: rows.reduce((n, r) => n + r[1], 0) };
}

// Start of the ash phase: lantern burn, then Ashfall lands on marked tiles.
// Returns events for animation. Telegraph tiles were set last ash phase.
export function beginEnemyPhase(state) {
  state.phase = 'enemy';
  const events = [];
  const lit = litTiles(state);
  for (const u of living(state, 'ash')) {
    if (lit.has(key(u.x, u.y))) {
      u.hp -= state.diff.burn;
      events.push({ kind: 'burn', unit: u, amount: state.diff.burn });
      state.log.push(u.name + ' burns in lantern light (-' + state.diff.burn + ').');
    }
  }
  if (state.telegraph.length) {
    const marked = new Set(state.telegraph.map((t) => key(t.x, t.y)));
    for (const u of living(state, 'ember')) {
      if (marked.has(key(u.x, u.y))) {
        u.hp -= 9;
        events.push({ kind: 'ashfall', unit: u, amount: 9 });
        state.log.push('Ashfall catches ' + u.name + ' for 9.');
      }
    }
    state.telegraph = [];
  }
  for (const u of state.units) {
    if (u.alive && u.hp <= 0) {
      u.hp = 0; u.alive = false;
      events.push({ kind: 'death', unit: u, amount: 0 });
      state.log.push(u.name + ' falls.');
    }
  }
  checkEnd(state);
  return events;
}

// One wraith's decision: pick a destination + optional target. Scoring:
// damage dealt (kill, mender and banner bonuses), shrine pressure, lantern
// burn avoided, terrain defense, and distance closed toward the nearest
// lantern-bearer or the shrine, whichever the wraith can hurt sooner. The
// same planner drives the live ash phase; main.ts mirrors it for the sim.
export function planEnemyMove(state, unit) {
  const reach = reachable(state, unit);
  const lit = litTiles(state);
  let best = null;
  for (const node of reach.values()) {
    const targets = living(state, 'ember').filter((t) =>
      inRangeFrom(state, unit, node.x, node.y, t.x, t.y));
    let score = -node.cost * 0.1;
    if (lit.has(key(node.x, node.y))) score -= 14; // standing in light burns
    score += terrainAt(state, node.x, node.y).def * 2;
    if (node.x === state.shrine.x && node.y === state.shrine.y) score += 26;
    const nearest = Math.min(
      ...living(state, 'ember').map((t) => manhattan(node.x, node.y, t.x, t.y)),
      manhattan(node.x, node.y, state.shrine.x, state.shrine.y) + 1);
    score -= nearest * 3;
    let target = null;
    for (const t of targets) {
      const ghost = { ...unit, x: node.x, y: node.y };
      const fc = forecast(state, ghost, t, {});
      let value = fc.damage * 4 - fc.counter * 2;
      if (fc.kills) value += 60;
      if (t.cls === 'mender') value += 18;
      if (t.cls === 'banner') value += 22;
      value += (t.maxHp - t.hp) * 0.6; // finish the wounded
      if (!target || value > target.value) target = { unit: t, value };
    }
    if (target) score += target.value;
    score += state.rng() * 0.5; // deterministic tie-break jitter
    if (!best || score > best.score) {
      best = { x: node.x, y: node.y, target: target ? target.unit : null, score,
               path: pathTo(reach, node.x, node.y) };
    }
  }
  return best;
}

// Herald telegraph: mark a cross centred on the densest cluster of company
// units (or the shrine approach). Called on its skill turns.
export function planTelegraph(state, herald) {
  let best = null;
  for (const u of living(state, 'ember')) {
    const tiles = crossTiles(u.x, u.y);
    const hits = living(state, 'ember')
      .filter((t) => tiles.some((p) => p.x === t.x && p.y === t.y)).length;
    if (!best || hits > best.hits) best = { tiles, hits };
  }
  state.telegraph = best ? best.tiles : [];
  herald.cooldown = CLASSES.herald.skill.cd;
  state.log.push('The Cinder Herald raises its arms — ash will fall on the marked tiles!');
  return state.telegraph;
}

export function crossTiles(cx, cy) {
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }))
    .filter((p) => inBounds(p.x, p.y));
}

// End of the ash phase: shrine occupation check, then a fresh player turn.
export function endEnemyPhase(state) {
  const holder = unitAt(state, state.shrine.x, state.shrine.y);
  if (holder && holder.side === 'ash') {
    state.shrineHeldTurns += 1;
    state.log.push('A wraith holds the shrine (' + state.shrineHeldTurns + '/2). Drive it off!');
    if (state.shrineHeldTurns >= 2) {
      state.phase = 'lost';
      state.log.push('The shrine goes cold. The pass belongs to the ash.');
      return;
    }
  } else {
    state.shrineHeldTurns = 0;
  }
  state.turn += 1;
  state.phase = 'player';
  for (const u of state.units) {
    u.acted = false;
    u.movedTiles = 0;
    if (u.cooldown > 0) u.cooldown -= 1;
  }
  state.log.push('— Turn ' + state.turn + ': the company moves. —');
}
