// sandlab/bin/demo.mjs
// Headless demo: builds a scripted scene in the sim, runs it, and prints
// an ASCII snapshot plus material counts. No browser needed.
import { createSim, M } from "../src/sim.js";
import { mulberry32 } from "../src/rng.js";

const W = 80;
const H = 40;
const sim = createSim(W, H, mulberry32(20261202));

// Stone floor, a raised ledge with a gunpowder fuse, a sand dune, a water
// pool, an oil drop, a wood hut, and two lava vents: one falls onto the
// fuse, the other drops into the pool and cools to stone.
for (let x = 0; x < W; x++) sim.set(x, H - 1, M.STONE);
for (let x = 5; x <= 20; x++) sim.set(x, 30, M.STONE);
for (let x = 8; x <= 15; x++) sim.set(x, 29, M.GUNPOWDER);
sim.set(11, 10, M.LAVA);
sim.paint(30, 32, M.SAND, 7);
sim.paint(60, 32, M.WATER, 7);
sim.paint(72, 15, M.OIL, 3);
for (let x = 38; x <= 46; x++) sim.set(x, 35, M.WOOD);
for (let y = 31; y <= 35; y++) {
  sim.set(38, y, M.WOOD);
  sim.set(46, y, M.WOOD);
}
sim.set(70, 5, M.LAVA);

for (let i = 0; i < 240; i++) sim.step();

const CHARS = {
  [M.EMPTY]: " ",
  [M.WALL]: "#",
  [M.SAND]: ".",
  [M.WATER]: "~",
  [M.OIL]: "o",
  [M.FIRE]: "*",
  [M.WOOD]: "T",
  [M.LAVA]: "L",
  [M.STONE]: "O",
  [M.ACID]: "a",
  [M.STEAM]: "^",
  [M.GUNPOWDER]: "x",
};

console.log("sandlab headless demo: 240 steps, seed 20261202");
console.log("");
for (let y = 0; y < H; y++) {
  let row = "";
  for (let x = 0; x < W; x++) row += CHARS[sim.get(x, y)] ?? "?";
  console.log(row);
}
console.log("");
const names = ["sand", "water", "oil", "fire", "wood", "lava", "stone", "acid", "steam", "gunpowder"];
for (let m = 2; m <= 11; m++) {
  const n = sim.count(m);
  if (n > 0) console.log(`${names[m - 2]}: ${n}`);
}
console.log(`steps: ${sim.steps}`);
