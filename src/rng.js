// sandlab/src/rng.js
// A tiny seeded RNG (mulberry32) so the simulation is deterministic in
// tests and demos. The sim takes any function returning [0, 1), so this is
// only one possible source; the browser build passes Math.random.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
