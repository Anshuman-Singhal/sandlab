// sandlab/src/sim.js
// Falling-sand simulation core. No DOM, no dependencies, no network.
// The grid is a flat Uint8Array of material ids plus a Uint8Array of
// per-cell life values (fire and steam lifetimes). One step() call advances
// every cell once, scanning bottom-up so falling material settles in a
// single pass, with a per-step stamp so a cell that moves is never
// processed twice in the same step. Pass a seeded random function for
// deterministic runs; Math.random is the default for live play.

export const M = {
  EMPTY: 0,
  WALL: 1,
  SAND: 2,
  WATER: 3,
  OIL: 4,
  FIRE: 5,
  WOOD: 6,
  LAVA: 7,
  STONE: 8,
  ACID: 9,
  STEAM: 10,
  GUNPOWDER: 11,
};

export const MATERIAL_NAMES = [
  "empty",
  "wall",
  "sand",
  "water",
  "oil",
  "fire",
  "wood",
  "lava",
  "stone",
  "acid",
  "steam",
  "gunpowder",
];

const LIQUID = new Set([M.WATER, M.OIL, M.ACID]);
const FLAMMABLE = new Set([M.WOOD, M.OIL, M.GUNPOWDER]);
const DISSOLVABLE = new Set([M.SAND, M.WOOD, M.STONE, M.GUNPOWDER]);

const FIRE_LIFE = 40;
const STEAM_LIFE = 120;
const EXPLOSION_RADIUS = 6;

// Neighbor offsets: right, left, down, up.
const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function createSim(width, height, random = Math.random) {
  const size = width * height;
  const grid = new Uint8Array(size);
  const life = new Uint8Array(size);
  const stamp = new Uint32Array(size);
  let stepId = 0;
  let steps = 0;

  const idx = (x, y) => y * width + x;
  const inBounds = (x, y) => x >= 0 && x < width && y >= 0 && y < height;

  // Out of bounds reads as wall, so material piles up at the edges instead
  // of leaking off the grid.
  function get(x, y) {
    return inBounds(x, y) ? grid[idx(x, y)] : M.WALL;
  }

  function defaultLife(mat) {
    if (mat === M.FIRE) return FIRE_LIFE;
    if (mat === M.STEAM) return STEAM_LIFE;
    return 0;
  }

  function set(x, y, mat, l = 0) {
    if (!inBounds(x, y)) return;
    const i = idx(x, y);
    grid[i] = mat;
    life[i] = l || defaultLife(mat);
  }

  function move(x1, y1, x2, y2) {
    const a = idx(x1, y1);
    const b = idx(x2, y2);
    grid[b] = grid[a];
    life[b] = life[a];
    grid[a] = M.EMPTY;
    life[a] = 0;
    stamp[b] = stepId;
  }

  function swapCells(x1, y1, x2, y2) {
    const a = idx(x1, y1);
    const b = idx(x2, y2);
    const gm = grid[a];
    const lm = life[a];
    grid[a] = grid[b];
    life[a] = life[b];
    grid[b] = gm;
    life[b] = lm;
    stamp[a] = stepId;
    stamp[b] = stepId;
  }

  // Turn a flammable cell into fire, or detonate gunpowder. Returns true
  // when something ignited.
  function ignite(x, y) {
    const mat = get(x, y);
    if (mat === M.GUNPOWDER) {
      explode(x, y);
      return true;
    }
    if (mat === M.WOOD || mat === M.OIL) {
      set(x, y, M.FIRE);
      return true;
    }
    return false;
  }

  // A gunpowder explosion clears a disc of cells and seeds it with short
  // lived fire. Gunpowder inside the disc becomes fire, so a line of
  // powder chains: each blast lights the next charge.
  function explode(cx, cy) {
    const r = EXPLOSION_RADIUS;
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (!inBounds(x, y)) continue;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r * r) continue;
        const mat = get(x, y);
        if (mat === M.WALL) continue;
        if (mat === M.GUNPOWDER) {
          set(x, y, M.FIRE, 10 + Math.floor(random() * 15));
        } else if (random() < 0.55) {
          set(x, y, M.EMPTY);
        } else {
          set(x, y, M.FIRE, 10 + Math.floor(random() * 15));
        }
      }
    }
    set(cx, cy, M.FIRE, 20);
  }

  function forEachNeighbor(x, y, fn) {
    for (const [dx, dy] of NEIGHBORS) {
      if (fn(x + dx, y + dy, get(x + dx, y + dy))) return true;
    }
    return false;
  }

  function updatePowder(x, y, mat, diagonal) {
    const below = get(x, y + 1);
    if (below === M.EMPTY) {
      move(x, y, x, y + 1);
      return;
    }
    if (LIQUID.has(below)) {
      swapCells(x, y, x, y + 1);
      return;
    }
    if (!diagonal) return;
    const dir = random() < 0.5 ? 1 : -1;
    for (const d of [dir, -dir]) {
      const target = get(x + d, y + 1);
      if (target === M.EMPTY) {
        move(x, y, x + d, y + 1);
        return;
      }
      if (LIQUID.has(target)) {
        swapCells(x, y, x + d, y + 1);
        return;
      }
    }
  }

  function flowSideways(x, y, disp) {
    const dir = random() < 0.5 ? 1 : -1;
    for (const d of [dir, -dir]) {
      let cx = x;
      let moved = false;
      for (let k = 0; k < disp; k++) {
        const nx = cx + d;
        if (get(nx, y) !== M.EMPTY) break;
        move(cx, y, nx, y);
        cx = nx;
        moved = true;
      }
      if (moved) return;
    }
  }

  function updateLiquid(x, y, mat) {
    const disp = mat === M.WATER ? 4 : mat === M.ACID ? 3 : 2;
    const below = get(x, y + 1);
    if (below === M.EMPTY) {
      move(x, y, x, y + 1);
      return;
    }
    // Density: water sinks through oil, which pushes the oil up. Only the
    // water side performs the swap; if oil also swapped upward, the two
    // rules would undo each other in the same step and the oil would
    // oscillate in place instead of rising.
    if (mat === M.WATER && below === M.OIL) {
      swapCells(x, y, x, y + 1);
      return;
    }
    const dir = random() < 0.5 ? 1 : -1;
    for (const d of [dir, -dir]) {
      if (get(x + d, y + 1) === M.EMPTY) {
        move(x, y, x + d, y + 1);
        return;
      }
    }
    flowSideways(x, y, disp);
    if (mat === M.ACID) {
      forEachNeighbor(x, y, (nx, ny, nmat) => {
        if (DISSOLVABLE.has(nmat) && random() < 0.02) {
          set(nx, ny, M.EMPTY);
          if (random() < 0.5) set(x, y, M.EMPTY);
          return true;
        }
        return false;
      });
    }
  }

  function updateFire(x, y) {
    const i = idx(x, y);
    life[i] -= 1;
    if (life[i] <= 0 || random() < 0.02) {
      set(x, y, M.EMPTY);
      return;
    }
    // Ignite neighbors before rising: fire that only ever moves up would
    // drift away from the fuel below it and never catch anything.
    forEachNeighbor(x, y, (nx, ny, nmat) => {
      if (FLAMMABLE.has(nmat) && random() < 0.15) {
        ignite(nx, ny);
        return true;
      }
      return false;
    });
    if (random() < 0.6) {
      const dir = random() < 0.5 ? 1 : random() < 0.5 ? -1 : 0;
      if (get(x + dir, y - 1) === M.EMPTY) {
        move(x, y, x + dir, y - 1);
      }
    }
  }

  function updateWood(x, y) {
    forEachNeighbor(x, y, (nx, ny, nmat) => {
      if ((nmat === M.FIRE || nmat === M.LAVA) && random() < 0.03) {
        set(x, y, M.FIRE);
        return true;
      }
      if (nmat === M.ACID && random() < 0.01) {
        set(x, y, M.EMPTY);
        return true;
      }
      return false;
    });
  }

  function updateLava(x, y) {
    let cooled = false;
    forEachNeighbor(x, y, (nx, ny, nmat) => {
      if (nmat === M.WATER) {
        set(x, y, M.STONE);
        set(nx, ny, M.STEAM);
        cooled = true;
        return true;
      }
      return false;
    });
    if (cooled) return;
    forEachNeighbor(x, y, (nx, ny, nmat) => {
      if (FLAMMABLE.has(nmat) && random() < 0.12) {
        ignite(nx, ny);
        return true;
      }
      return false;
    });
    // Lava creeps: it only attempts to fall on about half of steps.
    if (random() < 0.5) updatePowder(x, y, M.LAVA, true);
  }

  function updateSteam(x, y) {
    const i = idx(x, y);
    life[i] -= 1;
    if (life[i] <= 0) {
      set(x, y, M.WATER);
      return;
    }
    if (random() < 0.7 && get(x, y - 1) === M.EMPTY) {
      const dir = random() < 0.5 ? 1 : random() < 0.5 ? -1 : 0;
      if (get(x + dir, y - 1) === M.EMPTY) {
        move(x, y, x + dir, y - 1);
        return;
      }
    }
    flowSideways(x, y, 1);
  }

  function updateCell(x, y) {
    const mat = grid[idx(x, y)];
    switch (mat) {
      case M.SAND:
      case M.GUNPOWDER:
        updatePowder(x, y, mat, true);
        break;
      case M.STONE:
        updatePowder(x, y, mat, false);
        break;
      case M.WATER:
      case M.OIL:
      case M.ACID:
        updateLiquid(x, y, mat);
        break;
      case M.FIRE:
        updateFire(x, y);
        break;
      case M.WOOD:
        updateWood(x, y);
        break;
      case M.LAVA:
        updateLava(x, y);
        break;
      case M.STEAM:
        updateSteam(x, y);
        break;
      default:
        break;
    }
  }

  function step() {
    stepId += 1;
    steps += 1;
    for (let y = height - 1; y >= 0; y--) {
      const ltr = random() < 0.5;
      for (let k = 0; k < width; k++) {
        const x = ltr ? k : width - 1 - k;
        const i = idx(x, y);
        if (stamp[i] === stepId) continue;
        if (grid[i] === M.EMPTY) continue;
        updateCell(x, y);
      }
    }
  }

  // Paint a disc of material. Solid builders (wall, wood) overwrite
  // anything so structures can be drawn over spills; loose materials only
  // land on empty cells so a brush stroke never deletes a pile it crosses.
  // The eraser (empty) clears anything.
  function paint(cx, cy, mat, radius = 1) {
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        if (!inBounds(x, y)) continue;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > radius * radius) continue;
        const current = grid[idx(x, y)];
        if (mat === M.EMPTY || mat === M.WALL || mat === M.WOOD) {
          set(x, y, mat);
        } else if (current === M.EMPTY) {
          set(x, y, mat);
        }
      }
    }
  }

  function clear() {
    grid.fill(M.EMPTY);
    life.fill(0);
  }

  function count(mat) {
    let n = 0;
    for (let i = 0; i < size; i++) if (grid[i] === mat) n++;
    return n;
  }

  function countNonEmpty() {
    let n = 0;
    for (let i = 0; i < size; i++) if (grid[i] !== M.EMPTY) n++;
    return n;
  }

  return {
    width,
    height,
    grid,
    life,
    get steps() {
      return steps;
    },
    get,
    set,
    step,
    paint,
    clear,
    count,
    countNonEmpty,
  };
}
