// Emberfall Banner — input, turn flow, animation and screenshot staging.
// engine.js owns the rules, render.js owns the pixels; this file owns time.

import { CLASSES, DIFFICULTIES, MAPS } from './data.js';
import {
  newBattle, reachable, pathTo, rangeTiles, attackTargets, healTargets,
  forecast, applyAttack, applyHeal, applyRally, beginEnemyPhase,
  planEnemyMove, planTelegraph, endEnemyPhase, unitAt, living, key,
} from './engine.js';
import { drawScene, pixelToTile, tileCenter, forecastButtons, PANEL } from './render.js';
import { unlockAudio, play, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

let state = newBattle(0, 1, 20261214);
let screen = 'menu'; // menu | battle | help | end
let helpReturn = 'menu';
let menuDiff = 1;
let menuMap = 0;
let courtUnlocked = false;
let busy = false; // an animation or the ash phase is resolving
let selected = null;
let inspect = null;
let reach = null;
let rangeOverlay = null;
let healOverlay = null;
let pathPreview = null;
let forecastOpen = null;
let skillArmed = false;
let undoInfo = null;
let cursor = { x: 2, y: 4 };
let floats = [];
let particles = [];
let anim = {};
let shake = 0;
let phaseBanner = null;
let hint = '';
let startTime = performance.now();
let frozenTime = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => (frozenTime !== null ? frozenTime : (performance.now() - startTime) / 1000);

// ---- selection -------------------------------------------------------------
function clearSelection() {
  selected = null;
  reach = null;
  rangeOverlay = null;
  healOverlay = null;
  pathPreview = null;
  skillArmed = false;
}

function selectUnit(unit) {
  selected = unit;
  inspect = unit;
  skillArmed = false;
  reach = reachable(state, unit);
  rangeOverlay = rangeTiles(state, unit);
  healOverlay = unit.cls === 'mender' ? healTargets(state, unit) : null;
  hint = unit.name + ': blue = move, red = range' +
    (unit.cls === 'mender' ? ', green = heal' : '') + '.';
  play('select');
}

function refreshAfterMove(unit) {
  reach = null;
  rangeOverlay = rangeTiles(state, unit);
  healOverlay = unit.cls === 'mender' ? healTargets(state, unit) : null;
  const targets = attackTargets(state, unit);
  hint = targets.length
    ? 'Click a red-ringed wraith to strike, or Wait.'
    : 'No wraith in range — Wait, Skill, or Undo the move.';
}

async function animateMove(unit, path) {
  busy = true;
  for (let i = 1; i < path.length; i++) {
    unit.x = path[i].x;
    unit.y = path[i].y;
    play('move');
    spawnParticles(unit, 'rgba(255,190,110,0.9)', 3, 26);
    await sleep(105);
  }
  unit.movedTiles = path.length - 1;
  busy = false;
}

function spawnFloat(unit, textValue, color, size) {
  const { px, py } = tileCenter(unit.x, unit.y);
  floats.push({ x: px, y: py - 46, text: textValue, color, size: size || 27, life: 1.15 });
}

function spawnParticles(unit, color, count, speed) {
  const { px, py } = tileCenter(unit.x, unit.y);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * (speed || 60);
    particles.push({
      x: px, y: py, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 34,
      r: 1.8 + Math.random() * 2.6, color, life: 0.55 + Math.random() * 0.5,
    });
  }
}

// Turn engine events into floats, flashes, particles and sounds.
async function showEvents(events) {
  for (const ev of events) {
    const u = ev.unit;
    anim[u.id] = { flash: 0.85 };
    if (ev.kind === 'hit' || ev.kind === 'counter' || ev.kind === 'splash') {
      spawnFloat(u, '-' + ev.amount, ev.kind === 'counter' ? '#ffb0a0' : '#ffe2b8',
        ev.amount >= 10 ? 34 : 27);
      spawnParticles(u, ev.unit.side === 'ash' ? 'rgba(170,200,255,0.95)' : 'rgba(255,150,80,0.95)', 14, 95);
      play(ev.amount >= 11 ? 'crit' : ev.kind === 'counter' ? 'counter' : 'hit');
      if (u.boss) shake = Math.max(shake, 0.55);
    } else if (ev.kind === 'burn') {
      spawnFloat(u, '-' + ev.amount + ' LANTERN', '#ffc46b', 24);
      spawnParticles(u, 'rgba(255,170,70,0.95)', 12, 70);
      play('burn');
    } else if (ev.kind === 'ashfall') {
      spawnFloat(u, '-' + ev.amount + ' ASHFALL', '#e8a0ff', 26);
      spawnParticles(u, 'rgba(200,110,255,0.95)', 18, 110);
      shake = Math.max(shake, 0.8);
      play('ashfall');
    } else if (ev.kind === 'heal') {
      spawnFloat(u, '+' + ev.amount, '#9dffb0', 27);
      spawnParticles(u, 'rgba(140,255,180,0.95)', 12, 55);
      play('heal');
    } else if (ev.kind === 'death') {
      spawnFloat(u, u.side === 'ash' ? 'ASH' : 'FALLEN', u.side === 'ash' ? '#c4d6f5' : '#ff8a7a', 26);
      spawnParticles(u, u.side === 'ash' ? 'rgba(160,185,235,0.95)' : 'rgba(255,170,90,0.95)', 26, 120);
      play('death');
    }
    await sleep(ev.kind === 'death' ? 320 : 240);
    anim[u.id] = {};
  }
}

async function lunge(attacker, defender) {
  const dx = Math.sign(defender.x - attacker.x) * 13;
  const dy = Math.sign(defender.y - attacker.y) * 9;
  anim[attacker.id] = { dx, dy };
  await sleep(130);
  anim[attacker.id] = {};
}

// ---- player actions ----------------------------------------------------------
function afterPlayerAction() {
  clearSelection();
  undoInfo = null;
  if (state.phase === 'won' || state.phase === 'lost') return finishBattle();
  const ready = living(state, 'ember').filter((u) => !u.acted);
  hint = ready.length
    ? ready.length + ' bearer' + (ready.length > 1 ? 's' : '') + ' still to act.'
    : 'All have acted — END TURN (E) when ready.';
}

async function confirmAttack() {
  if (!forecastOpen || busy) return;
  const { attacker, defender } = forecastOpen;
  forecastOpen = null;
  busy = true;
  await lunge(attacker, defender);
  const events = applyAttack(state, attacker, defender, { skill: skillArmed });
  await showEvents(events);
  busy = false;
  afterPlayerAction();
}

async function doHeal(mender, target) {
  busy = true;
  const events = applyHeal(state, mender, target);
  await showEvents(events);
  busy = false;
  afterPlayerAction();
}

async function doSkill() {
  if (!selected || busy || selected.acted) return;
  const unit = selected;
  if (unit.cls === 'banner') {
    if (unit.cooldown > 0) { play('denied'); hint = 'Rallying Flame is not ready yet.'; return; }
    busy = true;
    const events = applyRally(state, unit);
    if (!events.length) spawnFloat(unit, 'RALLY!', '#ffd98a', 26);
    await showEvents(events);
    busy = false;
    afterPlayerAction();
    return;
  }
  if (unit.cls === 'mender') {
    hint = 'Warm Hands: click a green-crossed ally to heal 10.';
    play('select');
    return;
  }
  if (unit.cooldown > 0) {
    play('denied');
    hint = CLASSES[unit.cls].skill.name + ' is ready in ' + unit.cooldown + ' turn(s).';
    return;
  }
  skillArmed = !skillArmed;
  hint = skillArmed
    ? CLASSES[unit.cls].skill.name + ' armed — now strike a wraith.'
    : 'Skill disarmed.';
  play('select');
}

function doWait() {
  if (!selected || busy) return;
  selected.acted = true;
  state.log.push(selected.name + ' holds position, lantern high.');
  play('move');
  afterPlayerAction();
}

function doUndo() {
  if (!undoInfo || busy) return;
  const unit = undoInfo.unit;
  if (unit.acted) return;
  unit.x = undoInfo.from.x;
  unit.y = undoInfo.from.y;
  unit.movedTiles = 0;
  undoInfo = null;
  play('undo');
  selectUnit(unit);
  hint = 'Move undone. ' + unit.name + ' can choose again.';
}

// ---- ash phase -----------------------------------------------------------------
async function runEnemyPhase() {
  busy = true;
  clearSelection();
  inspect = null;
  phaseBanner = { text: 'ASH PHASE', color: '#c4d6f5', life: 1.15 };
  play('enemyTurn');
  await sleep(650);
  const opening = beginEnemyPhase(state); // lantern burn + Ashfall lands
  await showEvents(opening);
  if (state.phase === 'won' || state.phase === 'lost') { busy = false; return finishBattle(); }

  const order = living(state, 'ash').slice().sort((a, b) => b.spd - a.spd || a.id - b.id);
  for (const unit of order) {
    if (!unit.alive || state.phase !== 'enemy') continue;
    inspect = unit;
    const plan = planEnemyMove(state, unit);
    if (plan && plan.path.length > 1) {
      for (let i = 1; i < plan.path.length; i++) {
        unit.x = plan.path[i].x;
        unit.y = plan.path[i].y;
        spawnParticles(unit, 'rgba(160,185,235,0.8)', 2, 22);
        await sleep(95);
      }
      unit.movedTiles = plan.path.length - 1;
    }
    if (unit.boss && unit.cooldown <= 0 && state.turn >= 2 && living(state, 'ember').length) {
      planTelegraph(state, unit);
      spawnFloat(unit, 'ASHFALL!', '#e8a0ff', 28);
      play('telegraph');
      shake = Math.max(shake, 0.35);
      await sleep(520);
    } else if (plan && plan.target && plan.target.alive) {
      await lunge(unit, plan.target);
      const events = applyAttack(state, unit, plan.target, {});
      await showEvents(events);
      if (state.phase === 'won' || state.phase === 'lost') { busy = false; return finishBattle(); }
    } else {
      await sleep(160);
    }
  }
  endEnemyPhase(state);
  busy = false;
  inspect = null;
  if (state.phase === 'lost') return finishBattle();
  phaseBanner = { text: 'YOUR TURN', color: '#ffd98a', life: 1.0 };
  play('turn');
  hint = 'Turn ' + state.turn + ': click a lantern-bearer.';
}

function finishBattle() {
  screen = 'end';
  clearSelection();
  forecastOpen = null;
  if (state.phase === 'won') {
    courtUnlocked = true;
    play('victory');
    for (const u of living(state, 'ember')) spawnParticles(u, 'rgba(255,205,120,0.95)', 16, 80);
  } else {
    play('defeat');
  }
}

function startBattle(mapIndex, diffIndex) {
  state = newBattle(mapIndex, diffIndex, 20261214 + mapIndex * 7 + diffIndex);
  screen = 'battle';
  busy = false;
  forecastOpen = null;
  undoInfo = null;
  floats = [];
  particles = [];
  anim = {};
  clearSelection();
  inspect = null;
  phaseBanner = { text: 'YOUR TURN', color: '#ffd98a', life: 1.0 };
  hint = 'Click a lantern-bearer: blue = move, red = range.';
  play('turn');
}

// ---- buttons ---------------------------------------------------------------------
function currentButtons() {
  const buttons = [];
  const px = PANEL.x;
  if (screen === 'menu') {
    DIFFICULTIES.forEach((d, i) => {
      buttons.push({
        id: 'diff-' + i, x: 104, y: 356 + i * 56, w: 220, h: 48,
        label: (menuDiff === i ? '● ' : '') + d.name, enabled: true,
        armed: menuDiff === i, font: 20,
      });
    });
    MAPS.forEach((m, i) => {
      const locked = i === 1 && !courtUnlocked;
      buttons.push({
        id: 'map-' + i, x: 524, y: 356 + i * 56, w: 220, h: 48,
        label: locked ? '🔒 Shrine Court' : (menuMap === i ? '● ' : '') + m.name.replace('The ', ''),
        enabled: !locked, armed: menuMap === i, font: 19,
      });
    });
    buttons.push({
      id: 'start', x: 264, y: 536, w: 320, h: 62,
      label: '⚔  TO THE PASS', enabled: true, primary: true, font: 25,
    });
  } else if (screen === 'battle') {
    const skillLabel = selected
      ? 'Skill: ' + CLASSES[selected.cls].skill.name + (skillArmed ? ' ●' : '')
      : 'Skill';
    buttons.push({
      id: 'skill', x: px, y: 636, w: 248, h: 52, label: skillLabel,
      enabled: !!selected && !busy && !forecastOpen, armed: skillArmed, font: 17,
    });
    buttons.push({
      id: 'wait', x: px + 260, y: 636, w: 156, h: 52, label: 'Wait',
      enabled: !!selected && !busy && !forecastOpen, font: 19,
    });
    buttons.push({
      id: 'undo', x: px, y: 698, w: 156, h: 52, label: '↩ Undo move',
      enabled: !!undoInfo && !busy && !forecastOpen, font: 17,
    });
    buttons.push({
      id: 'end-turn', x: px + 168, y: 698, w: 248, h: 52,
      label: state.phase === 'enemy' ? 'ASH PHASE…' : 'END TURN  (E)',
      enabled: state.phase === 'player' && !busy && !forecastOpen, primary: true, font: 21,
    });
  } else if (screen === 'end') {
    const won = state.phase === 'won';
    buttons.push({
      id: 'again', x: 150, y: 622, w: 260, h: 56,
      label: won ? 'Play again' : 'Try again', enabled: true, primary: !won, font: 21,
    });
    buttons.push({
      id: 'next', x: 438, y: 622, w: 300, h: 56,
      label: won && state.mapIndex === 0 ? 'Shrine Court →' : 'Back to menu',
      enabled: true, primary: won, font: 21,
    });
  } else if (screen === 'help') {
    buttons.push({
      id: 'close-help', x: 540, y: 562, w: 200, h: 52,
      label: 'Close (H)', enabled: true, primary: true, font: 20,
    });
  }
  if (screen !== 'help') {
    buttons.push({ id: 'help', x: px, y: 758, w: 130, h: 34, label: 'Help (H)', enabled: true, font: 16 });
    buttons.push({
      id: 'mute', x: px + 142, y: 758, w: 130, h: 34,
      label: isMuted() ? 'Sound: off' : 'Sound: on', enabled: true, font: 16,
    });
    buttons.push({ id: 'menu', x: px + 284, y: 758, w: 132, h: 34, label: 'Menu', enabled: !busy, font: 16 });
  }
  if (forecastOpen) buttons.push(...forecastButtons());
  return buttons;
}

function onButton(id) {
  unlockAudio();
  if (id.startsWith('diff-')) { menuDiff = Number(id.slice(5)); play('select'); return; }
  if (id.startsWith('map-')) { menuMap = Number(id.slice(4)); play('select'); return; }
  switch (id) {
    case 'start': startBattle(menuMap, menuDiff); break;
    case 'skill': doSkill(); break;
    case 'wait': doWait(); break;
    case 'undo': doUndo(); break;
    case 'end-turn':
      if (state.phase === 'player' && !busy) runEnemyPhase();
      break;
    case 'confirm-attack': confirmAttack(); break;
    case 'cancel-attack': forecastOpen = null; play('undo'); break;
    case 'again': startBattle(state.mapIndex, state.difficultyIndex); break;
    case 'next':
      if (state.phase === 'won' && state.mapIndex === 0) startBattle(1, state.difficultyIndex);
      else { screen = 'menu'; state = newBattle(menuMap, menuDiff, 20261214); clearSelection(); }
      break;
    case 'help': helpReturn = screen; screen = 'help'; play('select'); break;
    case 'close-help': screen = helpReturn; play('undo'); break;
    case 'mute': setMuted(!isMuted()); if (!isMuted()) play('select'); break;
    case 'menu':
      screen = 'menu';
      state = newBattle(menuMap, menuDiff, 20261214);
      clearSelection();
      forecastOpen = null;
      inspect = null;
      break;
    default: break;
  }
}

// ---- board clicks ------------------------------------------------------------------
async function onTile(tile) {
  if (screen !== 'battle' || busy || forecastOpen) return;
  if (state.phase !== 'player') return;
  cursor = tile;
  const clicked = unitAt(state, tile.x, tile.y);

  if (selected && !selected.acted) {
    // strike?
    if (clicked && clicked.side === 'ash' &&
        attackTargets(state, selected).some((u) => u.id === clicked.id)) {
      forecastOpen = {
        attacker: selected, defender: clicked,
        fc: forecast(state, selected, clicked, { skill: skillArmed }),
      };
      inspect = clicked;
      play('select');
      return;
    }
    // heal?
    if (selected.cls === 'mender' && clicked && clicked.side === 'ember' &&
        healTargets(state, selected).some((u) => u.id === clicked.id)) {
      doHeal(selected, clicked);
      return;
    }
    // move?
    if (reach && reach.has(key(tile.x, tile.y)) &&
        !(tile.x === selected.x && tile.y === selected.y)) {
      const unit = selected;
      undoInfo = { unit, from: { x: unit.x, y: unit.y } };
      const path = pathTo(reach, tile.x, tile.y);
      pathPreview = null;
      await animateMove(unit, path);
      if (selected === unit) refreshAfterMove(unit);
      return;
    }
    // click own tile after moving = wait
    if (!reach && clicked && clicked.id === selected.id) { doWait(); return; }
  }

  if (clicked && clicked.side === 'ember' && !clicked.acted) {
    if (undoInfo && undoInfo.unit.id !== clicked.id) undoInfo = null;
    selectUnit(clicked);
  } else if (clicked) {
    inspect = clicked;
    if (clicked.side === 'ember') hint = clicked.name + ' has acted this turn.';
    play('select');
  } else if (selected && reach) {
    clearSelection();
    hint = 'Click a lantern-bearer: blue = move, red = range.';
  }
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (1280 / rect.width),
    y: (event.clientY - rect.top) * (800 / rect.height),
  };
}

canvas.addEventListener('pointerdown', (event) => {
  unlockAudio();
  const p = canvasPoint(event);
  for (const b of currentButtons()) {
    if (b.enabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      onButton(b.id);
      return;
    }
  }
  const tile = pixelToTile(p.x, p.y);
  if (tile) onTile(tile);
});

canvas.addEventListener('pointermove', (event) => {
  const p = canvasPoint(event);
  const tile = pixelToTile(p.x, p.y);
  if (!tile || screen !== 'battle') { pathPreview = null; return; }
  cursor = tile;
  pathPreview = reach && reach.has(key(tile.x, tile.y))
    ? pathTo(reach, tile.x, tile.y) : null;
  const hovered = unitAt(state, tile.x, tile.y);
  if (hovered && !forecastOpen) inspect = hovered;
  else if (selected) inspect = selected;
});

window.addEventListener('keydown', (event) => {
  unlockAudio();
  const k = event.key.toLowerCase();
  if (k === 'm') { setMuted(!isMuted()); return; }
  if (k === 'h') {
    if (screen === 'help') screen = helpReturn;
    else { helpReturn = screen; screen = 'help'; }
    return;
  }
  if (screen === 'menu' && (k === 'enter' || k === ' ')) { startBattle(menuMap, menuDiff); return; }
  if (screen !== 'battle') return;
  const dirs = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
  };
  if (dirs[k]) {
    cursor = {
      x: Math.max(0, Math.min(11, cursor.x + dirs[k][0])),
      y: Math.max(0, Math.min(8, cursor.y + dirs[k][1])),
    };
    pathPreview = reach && reach.has(key(cursor.x, cursor.y))
      ? pathTo(reach, cursor.x, cursor.y) : null;
    const hovered = unitAt(state, cursor.x, cursor.y);
    if (hovered) inspect = hovered;
    event.preventDefault();
  } else if (k === 'enter' || k === ' ') {
    if (forecastOpen) confirmAttack();
    else onTile({ ...cursor });
    event.preventDefault();
  } else if (k === 'escape') {
    if (forecastOpen) forecastOpen = null;
    else if (selected && reach) clearSelection();
  } else if (k === 'e') {
    if (state.phase === 'player' && !busy && !forecastOpen) runEnemyPhase();
  } else if (k === 'u') {
    doUndo();
  } else if (k === 'q') {
    doSkill();
  }
});

// ---- frame loop --------------------------------------------------------------------
function fitCanvas() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 800);
  canvas.style.width = Math.floor(1280 * scale) + 'px';
  canvas.style.height = Math.floor(800 * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

let lastFrame = performance.now();
let emberTimer = 0;
function frame() {
  const t = performance.now();
  const dt = Math.min(0.05, (t - lastFrame) / 1000);
  lastFrame = t;
  if (frozenTime === null) {
    for (const f of floats) { f.y -= 34 * dt; f.life -= dt; }
    floats = floats.filter((f) => f.life > 0);
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 26 * dt; p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
    if (phaseBanner) phaseBanner.life -= dt;
    shake = Math.max(0, shake - dt * 1.7);
    // ambient embers drifting up from the lanterns
    emberTimer -= dt;
    if (emberTimer <= 0) {
      emberTimer = 0.16;
      const bearers = living(state, 'ember');
      if (bearers.length) {
        const u = bearers[Math.floor(Math.random() * bearers.length)];
        const { px, py } = tileCenter(u.x, u.y);
        particles.push({
          x: px + (Math.random() - 0.5) * 60, y: py + 16,
          vx: (Math.random() - 0.5) * 12, vy: -22 - Math.random() * 22,
          r: 1.4 + Math.random() * 1.8, color: 'rgba(255,180,90,0.85)',
          life: 0.9 + Math.random() * 0.8,
        });
      }
    }
  }
  drawScene(ctx, state, {
    screen, time: now(), selected, inspect,
    reach, rangeTiles: rangeOverlay, healTiles: healOverlay,
    pathPreview, forecast: forecastOpen, cursor,
    floats, particles, anim, shake, phaseBanner, hint,
    buttons: currentButtons(),
  });
  requestAnimationFrame(frame);
}

// ---- screenshot staging (?shot=1..4): real renders of staged battle states ---------
function place(cls, x, y, hp, acted) {
  const unit = state.units.find((u) => u.cls === cls && (hp === undefined || true) &&
    !u._placed);
  unit._placed = true;
  unit.x = x; unit.y = y;
  if (hp !== undefined) unit.hp = hp;
  if (acted !== undefined) unit.acted = acted;
  return unit;
}

function stageShot(n) {
  frozenTime = 2.35;
  state = newBattle(0, 1, 20261214);
  floats = [];
  particles = [];
  cursor = { x: -9, y: -9 };
  if (n === 1) {
    screen = 'menu';
    hint = '';
    return;
  }
  screen = 'battle';
  if (n === 2) {
    state.turn = 3;
    place('banner', 3, 4, 27);
    place('lancer', 5, 4, 24, true);
    const archer = place('archer', 4, 2, 20);
    place('mage', 5, 6, 18);
    place('mender', 2, 5, 17);
    const target = place('wraith', 8, 2, 11);
    place('wraith', 9, 4, 16);
    place('wraith', 10, 6, 13);
    place('wraith', 10, 3, 16);
    place('husk', 8, 4, 22);
    place('spitter', 9, 1, 14);
    place('spitter', 9, 7, 14);
    place('herald', 11, 4, 42);
    state.log = [
      'Turn 3: the husk holds the bridge, wraiths mass on the far bank.',
      'Wren takes the high ground — range 4 from up there.',
    ];
    selectUnit(archer);
    cursor = { x: archer.x, y: archer.y };
    forecastOpen = { attacker: archer, defender: target, fc: forecast(state, archer, target, {}) };
    inspect = target;
    hint = 'Blue = move · red = range 2–4.';
  } else if (n === 3) {
    state.turn = 4;
    state.phase = 'enemy';
    place('banner', 3, 4, 24);
    const lancer = place('lancer', 5, 4, 19, true);
    place('archer', 4, 2, 20, true);
    place('mage', 5, 6, 15, true);
    place('mender', 3, 5, 17, true);
    const burning = place('wraith', 6, 3, 8);
    place('wraith', 6, 5, 16);
    place('wraith', 10, 3, 16);
    place('wraith', 8, 6, 10);
    place('husk', 7, 4, 18);
    place('spitter', 8, 2, 14);
    place('spitter', 9, 7, 14);
    const herald = place('herald', 9, 4, 35);
    state.telegraph = [
      { x: 5, y: 4 }, { x: 6, y: 4 }, { x: 4, y: 4 }, { x: 5, y: 3 }, { x: 5, y: 5 },
    ];
    state.log = [
      'The Cinder Herald raises its arms — ash will fall on the marked tiles!',
      'A wraith burns in lantern light (-3). Move Tam off the cross!',
    ];
    inspect = herald;
    cursor = { x: -9, y: -9 }; // no keyboard cursor in the staged shot
    spawnFloat(burning, '-3 LANTERN', '#ffc46b', 25);
    spawnFloat(lancer, '-8', '#ffb0a0', 32);
    hint = 'Purple cross = Ashfall next phase.';
  } else if (n === 4) {
    state.turn = 7;
    state.phase = 'won';
    screen = 'end';
    courtUnlocked = true;
    place('banner', 1, 4, 21);
    place('lancer', 3, 4, 17, true);
    place('archer', 4, 2, 20, true);
    place('mage', 3, 6, 12, true);
    place('mender', 2, 5, 20, true);
    for (const u of state.units) {
      if (u.side === 'ash') { u.alive = false; u.hp = 0; }
    }
    state.log = [
      'The last wraith comes apart. Dawn, and the banner still stands.',
      'Shrine Court unlocked.',
    ];
    hint = '';
  }
}

if (shotMode) stageShot(Number(shotMode));
requestAnimationFrame(frame);

// Small handle for automated play-testing (not used by the game itself).
window.EMBERFALL = {
  get state() { return state; },
  get screen() { return screen; },
  get busy() { return busy; },
  get selected() { return selected; },
  get forecast() { return forecastOpen; },
  buttons: () => currentButtons(),
  tileCenter,
};
