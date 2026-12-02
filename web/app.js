// sandlab/web/app.js
// Browser playground for the falling-sand sim. The simulation core lives in
// ../src/sim.js and knows nothing about the DOM; this file owns the canvas,
// the palette, the presets, and the animation loop.
import { createSim, M, MATERIAL_NAMES } from "../src/sim.js";

const GRID_W = 240;
const GRID_H = 150;
const CELL = 4;
const STEPS_PER_FRAME = 2;

const sim = createSim(GRID_W, GRID_H);

const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

// Offscreen buffer at grid resolution, scaled up onto the visible canvas.
const off = document.createElement("canvas");
off.width = GRID_W;
off.height = GRID_H;
const offCtx = off.getContext("2d");
const image = offCtx.createImageData(GRID_W, GRID_H);
const pixels = new Uint32Array(image.data.buffer);

// Base colors per material, as [r, g, b].
const PALETTE = {
  [M.EMPTY]: [16, 18, 24],
  [M.WALL]: [128, 128, 134],
  [M.SAND]: [226, 192, 120],
  [M.WATER]: [58, 123, 213],
  [M.OIL]: [90, 70, 50],
  [M.FIRE]: [255, 122, 26],
  [M.WOOD]: [122, 82, 48],
  [M.LAVA]: [230, 62, 0],
  [M.STONE]: [154, 154, 154],
  [M.ACID]: [126, 211, 33],
  [M.STEAM]: [216, 230, 240],
  [M.GUNPOWDER]: [43, 43, 43],
};

// Cheap deterministic per-cell variation so piles do not look flat.
function shade(x, y) {
  return (((x * 73 + y * 149) % 17) - 8);
}

function render() {
  const grid = sim.grid;
  const life = sim.life;
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x;
      const mat = grid[i];
      let [r, g, b] = PALETTE[mat];
      const v = shade(x, y);
      if (mat === M.FIRE) {
        // Flames flicker: young fire burns yellow-white, old fire deep red.
        const t = life[i] / 40;
        r = Math.round(255 - (1 - t) * 40 + v);
        g = Math.round(90 + t * 140 + v);
        b = Math.round(20 + t * 40);
      } else if (mat === M.LAVA) {
        r = Math.round(r + v * 2);
        g = Math.round(g + v + ((x + sim.steps) % 5 === 0 ? 25 : 0));
      } else {
        r += v;
        g += v;
        b += v;
      }
      pixels[i] =
        (255 << 24) |
        ((b & 255) << 16) |
        ((g & 255) << 8) |
        (r & 255);
    }
  }
  offCtx.putImageData(image, 0, 0);
  ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
}

// Palette buttons, in hotkey order.
const MATERIALS = [
  M.WALL,
  M.SAND,
  M.WATER,
  M.OIL,
  M.FIRE,
  M.WOOD,
  M.LAVA,
  M.STONE,
  M.ACID,
  M.STEAM,
  M.GUNPOWDER,
  M.EMPTY,
];
const HOTKEYS = "1234567890-=";

let selected = M.SAND;
let brush = 6;
let paused = false;

const paletteEl = document.getElementById("palette");
MATERIALS.forEach((mat, i) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "swatch";
  const [r, g, b] = PALETTE[mat];
  btn.style.setProperty("--swatch", `rgb(${r}, ${g}, ${b})`);
  btn.textContent = `${HOTKEYS[i]} ${mat === M.EMPTY ? "eraser" : MATERIAL_NAMES[mat]}`;
  btn.setAttribute("aria-pressed", mat === selected ? "true" : "false");
  btn.addEventListener("click", () => select(mat));
  paletteEl.appendChild(btn);
});

function select(mat) {
  selected = mat;
  for (const btn of paletteEl.children) {
    btn.setAttribute(
      "aria-pressed",
      btn.textContent.includes(mat === M.EMPTY ? "eraser" : MATERIAL_NAMES[mat]) ? "true" : "false",
    );
  }
}

const brushEl = document.getElementById("brush");
const brushSizeEl = document.getElementById("brush-size");
brushEl.addEventListener("input", () => {
  brush = Number(brushEl.value);
  brushSizeEl.textContent = String(brush);
});

const pauseBtn = document.getElementById("pause");
function setPaused(value) {
  paused = value;
  pauseBtn.textContent = paused ? "Resume" : "Pause";
}
pauseBtn.addEventListener("click", () => setPaused(!paused));
document.getElementById("step").addEventListener("click", () => {
  sim.step();
  render();
  updateStats();
});
document.getElementById("clear").addEventListener("click", () => {
  sim.clear();
  render();
  updateStats();
});

document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement) return;
  const i = HOTKEYS.indexOf(event.key);
  if (i >= 0 && i < MATERIALS.length) select(MATERIALS[i]);
  if (event.code === "Space") {
    event.preventDefault();
    setPaused(!paused);
  }
});

// Painting: pointer events with line interpolation so fast drags do not
// leave gaps.
let painting = false;
let lastCell = null;

function eventCell(event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * GRID_W);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * GRID_H);
  return [Math.max(0, Math.min(GRID_W - 1, x)), Math.max(0, Math.min(GRID_H - 1, y))];
}

function paintLine(x0, y0, x1, y1) {
  const dist = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= dist; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / dist);
    const y = Math.round(y0 + ((y1 - y0) * i) / dist);
    sim.paint(x, y, selected, brush);
  }
}

canvas.addEventListener("pointerdown", (event) => {
  painting = true;
  canvas.setPointerCapture(event.pointerId);
  const [x, y] = eventCell(event);
  lastCell = [x, y];
  sim.paint(x, y, selected, brush);
  render();
});
canvas.addEventListener("pointermove", (event) => {
  if (!painting) return;
  const [x, y] = eventCell(event);
  paintLine(lastCell[0], lastCell[1], x, y);
  lastCell = [x, y];
  render();
});
canvas.addEventListener("pointerup", () => {
  painting = false;
  lastCell = null;
});

// Presets: scripted scenes painted with the same brush the user has.
const PRESETS = {
  volcano(sim) {
    const cx = 120;
    for (let y = 0; y < 55; y++) {
      const half = Math.floor(8 + y * 0.9);
      for (let x = cx - half; x <= cx + half; x++) sim.set(x, 90 + y, M.STONE);
    }
    sim.paint(cx, 88, M.LAVA, 7);
    sim.paint(cx - 20, 60, M.FIRE, 3);
    sim.paint(cx + 25, 70, M.FIRE, 2);
  },
  rainstorm(sim) {
    for (let x = 150; x <= 200; x++) sim.set(x, 120, M.WOOD);
    for (let y = 95; y <= 120; y++) {
      sim.set(150, y, M.WOOD);
      sim.set(200, y, M.WOOD);
    }
    for (let x = 150; x <= 200; x++) sim.set(x, 95, M.WOOD);
    for (let i = 0; i < 260; i++) {
      sim.set(20 + Math.floor(Math.random() * 200), Math.floor(Math.random() * 4), M.WATER);
    }
    sim.paint(60, 130, M.SAND, 12);
  },
  candle(sim) {
    for (let x = 105; x <= 135; x++) sim.set(x, 140, M.STONE);
    for (let y = 110; y < 140; y++) sim.set(120, y, M.WOOD);
    sim.paint(120, 106, M.FIRE, 3);
  },
  fireworks(sim) {
    for (const [cx, cy] of [
      [60, 40],
      [120, 30],
      [180, 45],
    ]) {
      sim.paint(cx, cy, M.GUNPOWDER, 4);
      sim.paint(cx, cy, M.FIRE, 2);
    }
  },
  acidrain(sim) {
    sim.paint(120, 130, M.SAND, 25);
    for (let i = 0; i < 200; i++) {
      sim.set(20 + Math.floor(Math.random() * 200), Math.floor(Math.random() * 4), M.ACID);
    }
  },
};

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    PRESETS[btn.dataset.preset](sim);
    render();
    updateStats();
  });
});

// Stats and main loop.
const fpsEl = document.getElementById("fps");
const particlesEl = document.getElementById("particles");
const stepsEl = document.getElementById("steps");
let frames = 0;
let lastFpsTime = performance.now();

function updateStats() {
  particlesEl.textContent = String(sim.countNonEmpty());
  stepsEl.textContent = String(sim.steps);
}

function loop(now) {
  if (!paused) {
    for (let i = 0; i < STEPS_PER_FRAME; i++) sim.step();
    render();
    updateStats();
  }
  frames += 1;
  if (now - lastFpsTime >= 1000) {
    fpsEl.textContent = String(frames);
    frames = 0;
    lastFpsTime = now;
  }
  requestAnimationFrame(loop);
}

render();
updateStats();
requestAnimationFrame(loop);
