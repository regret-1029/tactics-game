# Emberfall Banner

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/regret-1029/tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/regret-1029/tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A lantern-lit turn-based tactics game in the browser. Five lantern-bearers
hold a mountain-pass shrine against eight ash-wraiths and their Cinder
Herald. The twist is the light itself: **every unit carries a lantern, and
where the light falls is the tactic** — allies standing in lantern light
gain +2 DEF, wraiths standing in it burn at the start of the ash phase.
The banner-bearer projects the great light (radius 3); if she falls, you
lose on the spot and every other light shrinks.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no dependencies, no network: `game/` is plain static files
(canvas + vanilla JS modules + WebAudio synth).

## How it plays

- **12×9 grid**, two maps: *The Emberfall Pass* (river, one bridge, high
  ground, pinewoods, shrine) and *The Shrine Court* (unlocks by winning).
- **Five classes**, each with a skill on cooldown: Banner (Rallying Flame),
  Lancer (Ember Charge), Archer (Piercing Shot, range 2–3, 4 from high
  ground), Pyre-mage (Cinder Nova splash), Mender (Warm Hands heal).
- **Eight enemies**: ash wraiths, a cinder husk, ash spitters, and the
  Cinder Herald boss, who telegraphs a burning Ashfall cross a turn ahead.
- Click a bearer: **blue tiles are moves** (with path preview), **red tiles
  are range**. Clicking a wraith opens a **damage forecast** naming every
  modifier — terrain, lantern light, charge — plus the counterattack,
  before you commit. Undo a move before attacking.
- Terrain matters: pinewood +2 DEF (slow), high ground +2 ATK and +1 range,
  shrine +2 DEF, river impassable except the bridge.
- Enemy AI pathfinds toward lantern-bearers and the shrine, prefers the
  wounded, the mender and the banner, avoids ending its move in your light,
  and uses the bridge.
- **Win** by destroying every wraith. **Lose** if the banner falls or a
  wraith holds the shrine at the end of two ash phases. Score breakdown at
  the end; three difficulties (Story / Standard / Ashen).
- Mouse or keyboard (arrows/WASD + Enter, E end turn, U undo, Q skill,
  H help, M mute). Synthesised sound, particles, damage numbers, phase
  banners, screen shake on Ashfall.

## Layout

| File | Job |
| --- | --- |
| `game/index.html` | page shell |
| `game/src/data.js` | terrain, classes, maps, difficulties, rules text |
| `game/src/engine.js` | pure rules: movement, lantern light, forecast, AI, phases |
| `game/src/render.js` | all canvas drawing (board, units, turn order, forecast) |
| `game/src/audio.js` | WebAudio synth cues, no audio files |
| `game/src/main.js` | input, turn flow, animation, `?shot=1..4` staging |
| `main.ts` | seeded AI-vs-AI battle simulation + dossier hand-in |
| `serve.ts` | local static server for `game/` |
| `vendor/makefun-game.ts` | make.fun dossier library (kit copy, unchanged) |

Screenshots in `screenshots/` are real renders of the staged states at
`?shot=1` (cover), `?shot=2` (planning + forecast), `?shot=3` (ash phase +
telegraph), `?shot=4` (victory).

Tip: ending a turn with a wraith inside your light is free damage — it burns
before it moves. Ending with the Herald's purple cross under your feet is not.

MIT licensed — see `LICENSE`.
