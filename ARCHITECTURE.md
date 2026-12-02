# sandlab: architecture deep dive

This is the full internals doc: the data model, the update rules, the scan
order, determinism, rendering, the test suite and its limits, and how to add
a material. The README covers what the project does; this covers how it
works, in enough detail that you could rebuild it from this file alone.

## Component map

```
sandlab/
  src/
    sim.js        The simulation core. No DOM, no dependencies.
    rng.js        mulberry32, a seeded RNG for tests and demos.
  tests/
    sim.test.mjs  16 behavior tests, node:test, all seeded.
  bin/
    demo.mjs      Headless scripted scene, ASCII output.
  web/
    index.html    Page shell: palette, presets, canvas, stats.
    app.js        Canvas rendering, input, presets, main loop.
    style.css     Dark playground theme.
  server.js       Static server so web/ can import ../src/.
  demo.sh         Tests, headless demo, playground URL.
```

The one design decision that shapes everything else: `src/sim.js` has no
DOM in it. The browser, the tests, and the headless demo all drive the same
`createSim` object. If a behavior cannot be tested in Node, it is not in the
sim.

## Data model

The grid is three flat typed arrays of length `width * height`:

- `grid`: `Uint8Array` of material ids (see `M` in sim.js). 0 is empty.
- `life`: `Uint8Array` of per-cell lifetimes. Only fire and steam use it:
  fire starts at 40 steps, steam at 120. Everything else stores 0.
- `stamp`: `Uint32Array` of step ids. When a cell moves, its destination is
  stamped with the current step id, so the scan never processes it again
  that step.

`createSim(width, height, random)` returns an object with `grid`, `life`,
`get`, `set`, `step`, `paint`, `clear`, `count`, `countNonEmpty`, and a
`steps` counter. `get` reads out of bounds as wall, which is what makes
material pile up at the edges instead of leaking off the grid.

`paint(cx, cy, mat, radius)` fills a disc. Solid builders (wall, wood)
overwrite anything so structures can be drawn over spills; loose materials
only land on empty cells so a brush stroke never deletes a pile it crosses;
the eraser clears anything. This is a deliberate UX rule, not a sim rule,
and it lives in `paint` so the tests can check it directly.

## One step

`step()` scans bottom-up, row by row, and alternates the horizontal scan
direction per row (chosen by the RNG). Bottom-up matters: a grain that falls
one cell lands in a row that has already been scanned, so it cannot fall
twice in one step. The stamp covers the other direction: fire and steam move
up, into rows that have not been scanned yet, and the stamp is what stops
them from being processed again immediately.

Per material, the update rules:

- **Powder (sand, gunpowder)**: try straight down; if blocked, try
  down-left or down-right in random order; if the cell below is a liquid,
  swap with it (powder sinks). **Stone** is a powder that only falls
  straight down and never slides diagonally, so it stacks in columns.
- **Liquid (water, acid, oil)**: try down, then down-diagonal, then flow
  sideways up to a dispersion distance (water 4, acid 3, oil 2 cells per
  step). Water sinks through oil by swapping down; that single swap is what
  makes oil float, because the water above a submerged oil cell swaps down
  through it and pushes the oil up one cell per step.
- **Fire**: loses one life per step and dies at zero (plus a 2 percent
  random burnout). It ignites flammable neighbors first, then tries to rise
  into the cell above, drifting sideways. Ignite-before-rise is load
  bearing: fire that only ever moved up would drift away from the fuel below
  it and never catch anything. This was found by a failing test, not by
  inspection: the first gunpowder test never ignited because the flame rose
  away from the fuse on step one.
- **Wood**: static. Each step it checks its neighbors: fire or lava next to
  it has a 3 percent chance per step to light it, acid has a 1 percent
  chance to dissolve it.
- **Lava**: if any neighbor is water, the lava becomes stone and the water
  becomes steam. Otherwise it ignites flammable neighbors, then creeps
  downhill like a powder but only attempts to move on about half of steps,
  which is what makes it read as slow and heavy.
- **Steam**: loses life, rises like fire, and when its life runs out it
  condenses back to water.
- **Acid**: moves like water, and each step has a 2 percent chance per
  dissolvable neighbor (sand, wood, stone, gunpowder) to delete that
  neighbor, with a 50 percent chance the acid is consumed too.
- **Gunpowder**: moves like sand. When ignited, `explode` clears a disc of
  radius 6: walls survive, gunpowder inside the disc becomes short-lived
  fire, and everything else is either deleted (55 percent) or set on fire.
  Because powder in the disc becomes fire, and fire ignites powder, a line
  of charges chains: each blast lights the next one.

## The two bugs that matter

**Double-processing.** In a naive top-down scan, a grain that falls one cell
gets processed again in its new row and falls again, so sand falls at
several cells per step and water duplicates sideways. The fix is the
combination of bottom-up scanning and the move stamp. The stamp is the part
people usually skip, and it is the part that makes upward-moving cells
(fire, steam) safe.

**Fighting density rules.** The first version had two symmetric rules: water
sinks through oil, and oil rises through water. In a bottom-up scan the oil
swapped up with the water above it, and then the water (processed later in
the same step, because it sits in a higher row) swapped back down through
the oil. Net effect: the oil oscillated in place forever. The fix is to
keep only one side of the swap: water sinks through oil, and oil rises as a
consequence. One rule, one direction, no fight. This is the kind of bug that
only shows up in a test that watches the oil for 80 steps, which is why the
oil test exists.

## Determinism

The sim takes a `random` function. The browser passes `Math.random`. Tests
and the headless demo pass `mulberry32(seed)` from `src/rng.js`. With a
seeded RNG, the same scene produces a byte-identical grid, which the
determinism test checks directly (same seed equal, different seed different).
Note that determinism covers the sim only: the renderer adds per-cell color
variation from a hash of the coordinates, not from the RNG, so rendering
cannot disturb it.

## Rendering

`web/app.js` keeps an offscreen canvas at grid resolution (240 by 150) and
writes an `ImageData` buffer cell by cell each frame, then draws it scaled
up 4x with smoothing off. Colors come from a per-material palette with a
small deterministic variation from a coordinate hash, so piles do not look
flat. Fire is special: its color interpolates from yellow-white to deep red
as its life runs down, and lava gets an occasional bright pulse. The main
loop runs two sim steps per animation frame, which reads as livelier
falling than one step per frame without making water look rushed.

Painting uses pointer events with line interpolation between the last and
current cell, so fast drags paint continuous strokes instead of dotted
lines. Keyboard: keys 1-9, 0, -, = select materials in palette order,
Space pauses.

## Presets

Presets are scripted scenes built with the same `set` and `paint` calls the
user has, so they are also a compact demo of the sim API:

- **Volcano**: a stone mountain with a lava pool at the crater and fires on
  the slopes.
- **Rainstorm**: a wood house under a rain of water drops, with a sand dune
  beside it.
- **Candle**: a stone base, a wood wick, a flame on top.
- **Fireworks**: three gunpowder clusters with a spark in each center.
- **Acid rain**: acid drops falling onto a sand mound.

## Tests and what they do not prove

`tests/sim.test.mjs` has 16 tests, all seeded, all fast (the suite runs in
under a second). Each test names one rule: sand falls and rests, sand piles
into a mound instead of a tower, stone does not slide diagonally, water
pools flat with nothing hovering, oil rises through water in a walled tank,
sand sinks through water, fire burns wood away, fire dies out alone, lava
plus water makes stone and steam, steam rises and condenses, acid dissolves
sand, gunpowder explodes when lit, walls block sand, paint and eraser
behave, determinism holds, and a full scene conserves mass.

What they do not prove: visual quality (a test cannot tell you the lava
looks good), performance at large grid sizes (the tests use 40 by 30 to 80
by 40 grids; the playground runs 240 by 150), or that the presets look
right (they are only exercised by hand). The headless demo covers the
middle ground: it runs a 240-step scene and prints it, so a broken rule
shows up as a wrong picture.

Known limits: the sim has no pressure, no heat conduction, and no
temperature beyond the lava-water interaction, so there is no way to model
things like boiling or freezing. Fire spreads by fixed probabilities, not
by a fuel model, so a wood structure burns at a roughly constant rate no
matter how it is shaped. The grid is fixed at 240 by 150 in the playground;
resizing would need a fresh sim.

## How to add a material

1. Add an id to `M` and a name to `MATERIAL_NAMES` in `src/sim.js`.
2. Add its movement and interaction to `updateCell`, following the existing
   cases. If it is a powder or a liquid, reuse `updatePowder` or
   `updateLiquid` and set its dispersion or diagonal behavior with a
   parameter, rather than copying the function.
3. Add a color to `PALETTE` and an entry in `MATERIALS` in `web/app.js`,
   plus a hotkey if there is a free one.
4. Add a character to `CHARS` in `bin/demo.mjs` and a line to the rules list
   in `web/index.html`.
5. Add a test that names the new rule: one behavior, one assertion, seeded.
