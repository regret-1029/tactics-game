// Emberfall Banner — static data: terrain, unit classes, maps, difficulties.
// The whole game is data-driven from this file; engine.js reads it, render.js
// draws it, and main.ts re-simulates the same numbers headlessly. Balance
// lives here and nowhere else: change a stat and the forecast, the AI and
// the turn-order panel all follow.

export const COLS = 12;
export const ROWS = 9;

// Terrain keyed by the map glyph. cost = movement points to enter (99 = never),
// def = defense bonus for a unit standing there, atk = attack bonus,
// rangeBonus = extra max range for ranged units on high ground.
export const TERRAIN = {
  '.': { name: 'Ashen Plain', cost: 1, def: 0, atk: 0, rangeBonus: 0 },
  'r': { name: 'Old Road', cost: 1, def: 0, atk: 0, rangeBonus: 0 },
  'F': { name: 'Ember Pinewood', cost: 2, def: 2, atk: 0, rangeBonus: 0 },
  'H': { name: 'High Ground', cost: 2, def: 1, atk: 2, rangeBonus: 1 },
  '~': { name: 'Cold River', cost: 99, def: 0, atk: 0, rangeBonus: 0 },
  'B': { name: 'Stone Bridge', cost: 1, def: 0, atk: 0, rangeBonus: 0 },
  'S': { name: 'Pass Shrine', cost: 1, def: 2, atk: 1, rangeBonus: 0 },
  '#': { name: 'Shrine Wall', cost: 99, def: 0, atk: 0, rangeBonus: 0 },
};

// Unit classes. side: 'ember' (the banner-company) or 'ash' (the wraiths).
// range is [min, max] Manhattan distance. lantern = light radius in tiles
// (only the company carries lanterns; the banner's is the great light).
// skill: name, cooldown in own turns, and a one-line rule shown in the UI.
export const CLASSES = {
  banner: {
    name: 'Banner', side: 'ember', hp: 30, move: 4, atk: 9, def: 4,
    range: [1, 1], spd: 6, lantern: 3, glyph: 'B',
    skill: { name: 'Rallying Flame', cd: 3, text: 'Heal allies in your light for 6' },
    blurb: 'Carries the great lantern. If the banner falls, the light dies.',
  },
  lancer: {
    name: 'Lancer', side: 'ember', hp: 28, move: 6, atk: 11, def: 3,
    range: [1, 1], spd: 8, lantern: 2, glyph: 'L',
    skill: { name: 'Ember Charge', cd: 2, text: '+6 damage if you moved 3+ tiles' },
    blurb: 'Fast spear. Hits hardest at the end of a long run.',
  },
  archer: {
    name: 'Archer', side: 'ember', hp: 20, move: 5, atk: 10, def: 1,
    range: [2, 3], spd: 9, lantern: 2, glyph: 'A',
    skill: { name: 'Piercing Shot', cd: 3, text: 'Ignore terrain + lantern defense' },
    blurb: 'Range 2-3 (4 from high ground). Cannot counter up close.',
  },
  mage: {
    name: 'Pyre-mage', side: 'ember', hp: 18, move: 4, atk: 12, def: 1,
    range: [1, 2], spd: 5, lantern: 2, glyph: 'M',
    skill: { name: 'Cinder Nova', cd: 3, text: 'Splash 5 to wraiths beside target' },
    blurb: 'Splashes fire onto neighbours of the target.',
  },
  mender: {
    name: 'Mender', side: 'ember', hp: 20, move: 5, atk: 6, def: 2,
    range: [1, 2], spd: 7, lantern: 2, glyph: 'H',
    skill: { name: 'Warm Hands', cd: 0, text: 'Heal an ally for 10 instead of attacking' },
    blurb: 'Heals instead of striking. Wraiths hunt her first.',
  },
  wraith: {
    name: 'Ash Wraith', side: 'ash', hp: 16, move: 5, atk: 9, def: 1,
    range: [1, 1], spd: 7, lantern: 0, glyph: 'w',
    skill: { name: 'Cold Grasp', cd: 99, text: '—' },
    blurb: 'Drifts toward lantern light and the shrine.',
  },
  husk: {
    name: 'Cinder Husk', side: 'ash', hp: 30, move: 3, atk: 11, def: 4,
    range: [1, 1], spd: 3, lantern: 0, glyph: 'k',
    skill: { name: 'Slag Hide', cd: 99, text: '—' },
    blurb: 'Slow, armoured, and very hard to shift off a bridge.',
  },
  spitter: {
    name: 'Ash Spitter', side: 'ash', hp: 14, move: 4, atk: 9, def: 0,
    range: [2, 2], spd: 6, lantern: 0, glyph: 's',
    skill: { name: 'Ash Spit', cd: 99, text: '—' },
    blurb: 'Lobs ash from exactly 2 tiles away.',
  },
  herald: {
    name: 'Cinder Herald', side: 'ash', hp: 42, move: 4, atk: 13, def: 3,
    range: [1, 2], spd: 4, lantern: 0, glyph: 'C', boss: true,
    skill: { name: 'Ashfall', cd: 3, text: 'Telegraphs a burning cross, then it falls' },
    blurb: 'Boss. Every 3rd turn it marks a cross of tiles: move or burn.',
  },
};

export const DIFFICULTIES = [
  { id: 'story', name: 'Story', enemyHp: 0.8, enemyAtk: -2, burn: 4,
    text: 'A gentler ash. Learn the lantern.' },
  { id: 'standard', name: 'Standard', enemyHp: 1.0, enemyAtk: 0, burn: 3,
    text: 'The pass as it was that night.' },
  { id: 'ashen', name: 'Ashen', enemyHp: 1.25, enemyAtk: 2, burn: 2,
    text: 'The dark pushes back. Good luck.' },
];

// Two maps. tiles are ROWS strings of COLS glyphs (see TERRAIN). spawns list
// [classId, x, y, displayName]. Map 2 unlocks by winning map 1 (session only:
// nothing is stored between visits).
export const MAPS = [
  {
    id: 'pass',
    name: 'The Emberfall Pass',
    text: 'Hold the shrine. One bridge, one river, eight things in the ash.',
    tiles: [
      '..FF...~..F.',
      '.F...H.~.F..',
      '..F.H..~...F',
      '...F...~.FF.',
      '.SrrrrrBrr..',
      '...F...~.FF.',
      '..F.H..~...F',
      '.F...H.~.F..',
      '..FF...~..F.',
    ],
    spawns: [
      ['banner', 2, 4, 'Sera'],
      ['lancer', 3, 3, 'Tam'],
      ['archer', 3, 2, 'Wren'],
      ['mage', 2, 6, 'Odo'],
      ['mender', 1, 5, 'Mira'],
      ['wraith', 9, 2, 'Wraith'],
      ['wraith', 10, 6, 'Wraith'],
      ['wraith', 9, 4, 'Wraith'],
      ['wraith', 11, 5, 'Wraith'],
      ['husk', 8, 4, 'Husk'],
      ['spitter', 10, 1, 'Spitter'],
      ['spitter', 10, 7, 'Spitter'],
      ['herald', 11, 4, 'Cinder Herald'],
    ],
  },
  {
    id: 'court',
    name: 'The Shrine Court',
    text: 'No river here. Pillars, pines, and the shrine in the open.',
    tiles: [
      'FF...##....F',
      'F.H..#...F..',
      '..H......F..',
      '.#..FF......',
      '....FSF..r..',
      '.#..FF......',
      '..H......F..',
      'F.H..#...F..',
      'FF...##....F',
    ],
    spawns: [
      ['banner', 3, 4, 'Sera'],
      ['lancer', 3, 3, 'Tam'],
      ['archer', 2, 2, 'Wren'],
      ['mage', 3, 5, 'Odo'],
      ['mender', 2, 6, 'Mira'],
      ['wraith', 9, 1, 'Wraith'],
      ['wraith', 9, 7, 'Wraith'],
      ['wraith', 10, 3, 'Wraith'],
      ['wraith', 10, 5, 'Wraith'],
      ['husk', 8, 4, 'Husk'],
      ['spitter', 11, 2, 'Spitter'],
      ['spitter', 11, 6, 'Spitter'],
      ['herald', 11, 4, 'Cinder Herald'],
    ],
  },
];

// The rules, in the order the help panel shows them. Short on purpose:
// every line is also visible in a forecast or a tooltip during play.
export const RULES = [
  'Click a lantern-bearer: blue tiles are moves, red tiles are range.',
  'Lantern light: allies inside it gain +2 DEF; wraiths inside it burn',
  'at the start of the ash phase. The banner light reaches 3 tiles.',
  'Forest +2 DEF (slow), high ground +2 ATK and +1 range, shrine +2 DEF.',
  'The river is impassable except at the bridge. Defenders counter',
  'if you stand inside their range — the forecast shows it first.',
  'WIN: destroy every wraith. LOSE: Sera falls, or a wraith holds',
  'the shrine at the end of two ash phases. Keys: arrows/WASD cursor,',
  'Enter select/confirm, E end turn, U undo move, M mute, Esc cancel.',
];
