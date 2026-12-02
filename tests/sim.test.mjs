// sandlab/tests/sim.test.mjs
// Behavior tests for the simulation core. Every test uses a seeded RNG so
// runs are reproducible; nothing here touches the DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { createSim, M } from "../src/sim.js";
import { mulberry32 } from "../src/rng.js";

function simWithSeed(w = 40, h = 30, seed = 1) {
  return createSim(w, h, mulberry32(seed));
}

function run(sim, n) {
  for (let i = 0; i < n; i++) sim.step();
}

test("sand falls straight down and rests on the floor", () => {
  const sim = simWithSeed();
  sim.set(20, 2, M.SAND);
  run(sim, 40);
  assert.equal(sim.get(20, 29), M.SAND);
  assert.equal(sim.get(20, 2), M.EMPTY);
});

test("sand piles: a poured column spreads into a mound, not a tower", () => {
  const sim = simWithSeed();
  for (let i = 0; i < 60; i++) {
    sim.set(20, 0, M.SAND);
    run(sim, 2);
  }
  run(sim, 60);
  // The mound has a base wider than one cell and a peak below the pour point.
  let baseWidth = 0;
  for (let x = 0; x < 40; x++) if (sim.get(x, 29) === M.SAND) baseWidth++;
  assert.ok(baseWidth >= 3, `expected a spread base, got width ${baseWidth}`);
  assert.equal(sim.get(20, 0), M.EMPTY);
});

test("stone falls straight and does not slide diagonally", () => {
  const sim = simWithSeed();
  sim.set(10, 5, M.STONE);
  sim.set(10, 29, M.STONE);
  sim.set(11, 29, M.STONE);
  run(sim, 30);
  assert.equal(sim.get(10, 28), M.STONE);
  assert.equal(sim.get(11, 28), M.EMPTY);
});

test("water falls, then flows sideways and pools flat", () => {
  const sim = simWithSeed();
  for (let y = 0; y < 3; y++) {
    for (let x = 15; x < 25; x++) sim.set(x, y, M.WATER);
  }
  run(sim, 120);
  // Water ends up as a flat layer on the floor, wider than the pour.
  let floorWidth = 0;
  for (let x = 0; x < 40; x++) if (sim.get(x, 29) === M.WATER) floorWidth++;
  assert.ok(floorWidth >= 10, `expected a wide pool, got width ${floorWidth}`);
  // No water left hovering in mid-air above the pool.
  let floating = 0;
  for (let y = 0; y < 26; y++) {
    for (let x = 0; x < 40; x++) if (sim.get(x, y) === M.WATER) floating++;
  }
  assert.equal(floating, 0);
});

test("oil floats: it rises through water instead of sinking", () => {
  const sim = simWithSeed();
  // A walled tank so the water surface stays put while the oil rises.
  for (let y = 10; y < 30; y++) {
    sim.set(9, y, M.WALL);
    sim.set(30, y, M.WALL);
  }
  for (let x = 10; x < 30; x++) {
    for (let y = 20; y < 30; y++) sim.set(x, y, M.WATER);
  }
  sim.set(20, 25, M.OIL);
  run(sim, 80);
  // The oil ends up at the water surface, above where it started.
  let oilTop = 30;
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 40; x++) {
      if (sim.get(x, y) === M.OIL) oilTop = Math.min(oilTop, y);
    }
  }
  assert.ok(oilTop <= 20, `expected oil at the surface, top row ${oilTop}`);
  assert.equal(sim.count(M.OIL), 1, "the oil should survive the trip up");
});

test("sand sinks through water", () => {
  const sim = simWithSeed();
  for (let x = 10; x < 30; x++) {
    for (let y = 20; y < 30; y++) sim.set(x, y, M.WATER);
  }
  sim.set(20, 19, M.SAND);
  run(sim, 60);
  assert.equal(sim.get(20, 29), M.SAND);
});

test("fire burns wood away", () => {
  const sim = simWithSeed();
  for (let x = 15; x < 25; x++) sim.set(x, 20, M.WOOD);
  for (let x = 19; x <= 21; x++) sim.set(x, 19, M.FIRE);
  run(sim, 400);
  const woodLeft = sim.count(M.WOOD);
  assert.ok(woodLeft < 10, `expected most wood burned, ${woodLeft} left`);
});

test("fire dies out on its own when there is nothing to burn", () => {
  const sim = simWithSeed();
  sim.set(20, 15, M.FIRE);
  run(sim, 200);
  assert.equal(sim.count(M.FIRE), 0);
});

test("lava touching water cools to stone and makes steam", () => {
  const sim = simWithSeed();
  // Water directly above the lava: the bottom-up scan updates the lava
  // first, so it sees the water before the water can fall away.
  sim.set(20, 25, M.LAVA);
  sim.set(20, 24, M.WATER);
  run(sim, 10);
  assert.ok(sim.count(M.STONE) >= 1, "lava should cool into stone");
  assert.ok(sim.count(M.STEAM) >= 1, "cooling lava should release steam");
});

test("steam rises and eventually condenses back to water", () => {
  const sim = simWithSeed();
  sim.set(20, 25, M.STEAM);
  run(sim, 5);
  let top = 30;
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 40; x++) {
      if (sim.get(x, y) === M.STEAM) top = Math.min(top, y);
    }
  }
  assert.ok(top < 25, `steam should rise, top row ${top}`);
  run(sim, 300);
  assert.equal(sim.count(M.STEAM), 0);
  assert.ok(sim.count(M.WATER) >= 1, "spent steam should condense to water");
});

test("acid dissolves sand over time", () => {
  const sim = simWithSeed();
  for (let x = 15; x < 25; x++) sim.set(x, 25, M.SAND);
  for (let x = 15; x < 25; x++) sim.set(x, 24, M.ACID);
  run(sim, 400);
  assert.ok(sim.count(M.SAND) < 10, `acid should eat the sand, ${sim.count(M.SAND)} left`);
});

test("gunpowder explodes when lit and clears a disc", () => {
  const sim = simWithSeed(60, 40, 7);
  for (let x = 25; x < 35; x++) sim.set(x, 39, M.GUNPOWDER);
  sim.set(30, 38, M.FIRE);
  // Cage the fire with a wall ceiling so it cannot drift up and away from
  // the fuse before the powder catches: fire gets a roll to ignite on
  // every step it lives.
  sim.set(29, 37, M.WALL);
  sim.set(30, 37, M.WALL);
  sim.set(31, 37, M.WALL);
  const before = sim.count(M.GUNPOWDER);
  run(sim, 60);
  const after = sim.count(M.GUNPOWDER);
  assert.ok(after < before, `explosion should consume powder, ${before} -> ${after}`);
  assert.notEqual(sim.get(30, 39), M.GUNPOWDER, "the fused charge should be gone");
});

test("wall never moves and blocks falling sand", () => {
  const sim = simWithSeed();
  for (let x = 10; x < 30; x++) sim.set(x, 20, M.WALL);
  sim.set(20, 10, M.SAND);
  run(sim, 40);
  assert.equal(sim.get(20, 19), M.SAND);
  assert.equal(sim.get(20, 20), M.WALL);
});

test("paint fills a disc and the eraser clears it", () => {
  const sim = simWithSeed();
  sim.paint(20, 15, M.SAND, 3);
  assert.ok(sim.count(M.SAND) > 10, "brush should paint many cells");
  sim.paint(20, 15, M.EMPTY, 3);
  assert.equal(sim.count(M.SAND), 0);
});

test("same seed, same run: the sim is deterministic", () => {
  function runScene(seed) {
    const sim = createSim(50, 40, mulberry32(seed));
    for (let x = 10; x < 40; x++) sim.set(x, 5, M.SAND);
    for (let x = 5; x < 15; x++) sim.set(x, 3, M.WATER);
    sim.set(25, 20, M.FIRE);
    sim.set(25, 21, M.WOOD);
    run(sim, 150);
    return Array.from(sim.grid);
  }
  assert.deepEqual(runScene(42), runScene(42));
  assert.notDeepEqual(runScene(42), runScene(43));
});

test("a full scene stays inside the grid and conserves rough mass", () => {
  const sim = simWithSeed(60, 40, 99);
  for (let x = 0; x < 60; x++) sim.set(x, 39, M.WALL);
  sim.paint(30, 5, M.SAND, 6);
  sim.paint(10, 5, M.WATER, 5);
  sim.paint(50, 5, M.OIL, 4);
  const before = sim.countNonEmpty();
  run(sim, 200);
  const after = sim.countNonEmpty();
  assert.ok(after > 0, "scene should not vanish");
  assert.ok(after <= before, "cells should not be created from nothing");
});
