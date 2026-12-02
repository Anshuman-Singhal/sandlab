# sandlab

A falling-sand playground. Paint with matter: sand piles into dunes, water
pools and flows, oil floats on the water, fire climbs and spreads, lava
cools to stone in water, acid eats through whatever it touches, and
gunpowder chains into explosions. Twelve materials, one grid, real rules,
no API keys, no network, zero dependencies.

For the deep version (data model, update rules, scan order, determinism,
rendering, what the tests do and do not prove, and how to add a material),
read [ARCHITECTURE.md](ARCHITECTURE.md).

## What it does

- **Twelve interacting materials.** Wall, sand, water, oil, fire, wood,
  lava, stone, acid, steam, gunpowder, plus an eraser. Each one has its own
  movement and interaction rules, and the interesting behavior comes from
  the crossings: lava plus water makes stone and steam, fire plus oil makes
  a bigger fire, acid plus anything makes a hole.
- **A real cellular simulation, not an animation.** The grid is a flat
  typed array. Every step, each cell moves, reacts, or burns according to
  its neighbors, scanned bottom-up with a per-step stamp so no cell is ever
  processed twice. Sand forms an angle of repose, water finds its level,
  oil rises through water because water sinks through oil.
- **Deterministic when you want it.** The sim takes any random function.
  Pass a seeded RNG and the same scene plays out exactly the same way every
  time, which is what makes the behavior testable. The browser passes
  `Math.random`; the tests pass a seeded generator.
- **A paintable playground.** Pick a material, pick a brush size, drag.
  Five one-click presets (Volcano, Rainstorm, Candle, Fireworks, Acid rain)
  build scenes worth watching. Pause and step frame by frame to see a single
  grain decide where to fall.
- **A headless demo.** The same sim runs in Node with no browser at all and
  prints the scene as ASCII art, so the whole thing is verifiable from a
  terminal in seconds.

## Why it matters

Falling-sand games look simple and are quietly hard to get right: update
order bugs make sand teleport, double-processing makes water duplicate, and
density rules that fight each other make oil vibrate in place instead of
floating. Getting the details right (scan order, the moved stamp, one-sided
density swaps, ignite-before-rise for fire) is the whole project, and it is
the same class of problem as any real-time simulation or game loop. It is
also a good demo of separating a pure, testable core from the UI: the sim
has no DOM in it, so the same code runs in the browser, in Node tests, and
in the ASCII demo.

## How to run it

No install step. Node 18 or newer is the only requirement.

```sh
# Tests (16 behavior tests, all seeded and deterministic)
npm test

# Headless demo: a scripted scene, printed as ASCII art
npm run demo

# Web playground
npm start
# open http://localhost:4198
```

Or run everything at once with `./demo.sh`, which runs the tests, the
headless demo, and prints the playground URL.

In the playground: keys `1` through `9`, `0`, `-`, `=` select materials,
`Space` pauses, drag to paint. The brush slider goes from 1 to 20 cells.

## Tech stack

- Vanilla JavaScript (ES modules), zero dependencies, zero build step.
- Simulation core in `src/sim.js`: flat `Uint8Array` grid, `Uint32Array`
  move stamp, seeded RNG injection.
- Tests in `tests/sim.test.mjs` with `node:test`, no test framework.
- Rendering: `ImageData` written cell by cell into an offscreen canvas at
  grid resolution, scaled up with smoothing off.
- `server.js`: a small static server (Node `http` only) so the ES module
  import from `web/` can reach `src/`.

## What a recruiter should notice

The sim core is pure and deterministic, so every behavior in the game is
covered by a fast test that names the exact rule it checks. The two
hardest bugs in this kind of engine, double-processing and fighting density
rules, are both handled explicitly and documented in ARCHITECTURE.md. And
the whole thing ships with three ways to see it work (tests, headless demo,
playground) because a project that can only be verified by clicking around
is a project nobody verifies.
