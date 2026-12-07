/**
 * The living wallpaper: an aurora curtain over a mountain and spruce skyline, drawn as an XPM2 picture for the
 * 72×16 front display. Pure and deterministic for a given time, so `tests/aurora.test.ts` checks it on Node.
 *
 * The curtain is a sum of slow sine waves: a wavy lower edge, rays that shimmer along it, and bright folds that
 * drift sideways. Its brightness is quantized to seven steps in two hues (the lower edge and the top of the
 * curtain), which with the sky, stars and skyline stays within the 32 colors XPM allows.
 */

export type PaletteId = "green" | "violet" | "storm" | "ice" | "pink" | "sunset" | "cyber" | "moon";

export const PALETTES: readonly PaletteId[] = ["green", "violet", "storm", "ice", "pink", "sunset", "cyber", "moon"];

/** Name on the back screen. */
export const PALETTE_NAMES: Record<PaletteId, string> = {
  green: "Green curtain",
  violet: "Green and violet",
  storm: "Red storm",
  ice: "Polar ice",
  pink: "Pink fringe",
  sunset: "Sunset",
  cyber: "Cyber",
  moon: "Moonlight",
};

/** Each palette: the lower edge of the curtain and its top, at full brightness. */
const HUES: Record<PaletteId, readonly [string, string]> = {
  green: ["#3dff8f", "#1fb89a"],
  violet: ["#45ff95", "#b060ff"],
  storm: ["#57ff6e", "#ff2d55"],
  ice: ["#74f2ff", "#5468ff"],
  // A strong storm's magenta lower edge under a green curtain.
  pink: ["#ff4fb8", "#4dff8f"],
  sunset: ["#ffb03a", "#ff3f7a"],
  cyber: ["#22e6ff", "#ff3df0"],
  moon: ["#eef3ff", "#7f8fb5"],
};

/** The palette a real sky would show: green when quiet, violet tops when active, red in a storm. */
export function paletteForKp(kp: number | null): PaletteId {
  if (kp === null || kp < 4) return "green";
  if (kp < 6) return "violet";
  return "storm";
}

const LEVELS = 7;
const LOW_CHARS = "ABCDEFG";
const HIGH_CHARS = "HIJKLMN";
const SKY_CHARS = "abc";
const SKY = ["#01030b", "#030817", "#071224"];
/** What the curtain fades into. */
const SKY_MID = "#040a1a";

function hex(n: number): string {
  const v = Math.max(0, Math.min(255, Math.round(n)));
  return (v < 16 ? "0" : "") + v.toString(16);
}

function mix(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  let out = "#";
  for (const shift of [16, 8, 0]) {
    const ca = (pa >> shift) & 0xff;
    const cb = (pb >> shift) & 0xff;
    out += hex(ca + (cb - ca) * k);
  }
  return out;
}

const headers = new Map<string, string>();

/** The XPM header and color table, the same for every frame of a palette and size. */
function header(palette: PaletteId, width: number, height: number): string {
  const key = `${palette}:${width}:${height}`;
  const hit = headers.get(key);
  if (hit) return hit;
  const [low, high] = HUES[palette];
  const lines = ["! XPM2", ""];
  for (let i = 0; i < 3; i++) lines.push(`${SKY_CHARS[i]} c ${SKY[i]}`);
  lines.push("d c #3b4560", "e c #dfe6ff", "g c #000000", "m c #080d18", "s c #1b2333");
  for (let i = 0; i < LEVELS; i++) {
    // A slight curve: the dim steps are close together, so the curtain's fringe fades smoothly.
    const k = Math.pow((i + 1) / LEVELS, 1.25);
    lines.push(`${LOW_CHARS[i]} c ${mix(SKY_MID, low, k)}`);
    lines.push(`${HIGH_CHARS[i]} c ${mix(SKY_MID, high, k)}`);
  }
  lines[1] = `${width} ${height} ${lines.length - 2} 1`;
  const text = lines.join("\n");
  headers.set(key, text);
  return text;
}

/** Number of colors a frame uses; XPM2 on the BUSY Bar allows 32. */
export const COLOR_COUNT = 3 + 5 + 2 * LEVELS;

type Scene = {
  /** Per pixel: the skyline's color char, or "" where the sky shows. Row-major. */
  readonly ground: string[];
  readonly stars: readonly { x: number; y: number; phase: number; speed: number }[];
};

const scenes = new Map<number, Scene>();

/** A small fixed pseudo-random sequence, so the skyline and stars are the same on every launch. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The skyline and stars for a width: far mountains, a dark ridge, spruces in front. */
function scene(width: number, height: number): Scene {
  const hit = scenes.get(width);
  if (hit) return hit;
  const ground: string[] = new Array(width * height).fill("");
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && x < width && y >= 0 && y < height) ground[y * width + x] = c;
  };
  for (let x = 0; x < width; x++) {
    // Far mountains: lighter than the ground, with a faint snowy crest.
    const far = Math.round(13.1 - 1.9 * Math.max(0, Math.sin(x * 0.075 + 0.9)) - 0.8 * Math.sin(x * 0.21 + 2.1));
    for (let y = far; y < height; y++) set(x, y, y === far ? "s" : "m");
    // The near ridge.
    const near = Math.round(14.6 - 0.6 * Math.sin(x * 0.12 + 0.3));
    for (let y = near; y < height; y++) set(x, y, "g");
  }
  const r = rng(0xa11ce);
  // Spruces: a narrow top, one pixel wider every two rows.
  for (let x = 2 + Math.floor(r() * 4); x < width; x += 4 + Math.floor(r() * 7)) {
    const h = 2 + Math.floor(r() * 3);
    const base = height - 1;
    for (let k = 0; k < h; k++) {
      const y = base - h + k + 1;
      const half = Math.floor(k / 2);
      for (let dx = -half; dx <= half; dx++) set(x + dx, y, "g");
    }
  }
  const stars: { x: number; y: number; phase: number; speed: number }[] = [];
  const count = Math.round(width / 5);
  for (let i = 0; i < count; i++) {
    stars.push({ x: Math.floor(r() * width), y: Math.floor(r() * 9), phase: r() * 6.283, speed: 0.6 + r() * 2.2 });
  }
  const made = { ground, stars };
  scenes.set(width, made);
  return made;
}

export type FrameOptions = {
  readonly palette: PaletteId;
  /** 0–1: how tall and bright the curtain is. */
  readonly intensity: number;
  /** Columns from this one on are kept dark, for text drawn over them. Defaults to the width. */
  readonly quietFrom?: number;
  readonly width?: number;
};

export const HEIGHT = 16;

const FADE_STEPS = 32;
/** The curtain's brightness from its lower edge (0) to its top (1): full along the edge, then a soft fall-off. */
const FADE: number[] = [];
for (let i = 0; i <= FADE_STEPS; i++) {
  const u = i / FADE_STEPS;
  FADE.push(u < 0.15 ? 1 : Math.pow(1 - (u - 0.15) / 0.85, 0.8));
}

/** One frame of the wallpaper at `t` seconds, as XPM2 text for an `xpmbitmap` element. */
export function frame(t: number, options: FrameOptions): string {
  const width = options.width ?? 72;
  const height = HEIGHT;
  const intensity = Math.max(0, Math.min(1, options.intensity));
  const quietFrom = options.quietFrom ?? width;
  const { ground, stars } = scene(width, height);
  const speed = 0.55 + 0.6 * intensity;
  const ts = t * speed;

  // Per column: the curtain's lower edge, its height and brightness.
  const base: number[] = new Array(width);
  const tall: number[] = new Array(width);
  const amp: number[] = new Array(width);
  for (let x = 0; x < width; x++) {
    base[x] = 8 + 1.7 * Math.sin(x * 0.085 + ts * 0.33) + 0.9 * Math.sin(x * 0.21 - ts * 0.61);
    tall[x] = 2.5 + 7 * intensity + 1.6 * Math.sin(x * 0.047 - ts * 0.21);
    const ray =
      0.6 + 0.24 * Math.sin(x * 1.7 + ts * 2.1 + 1.7 * Math.sin(x * 0.11 + ts * 0.4)) + 0.16 * Math.sin(x * 0.63 - ts * 1.3);
    const fold = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(x * 0.055 - ts * 0.27 + 0.8 * Math.sin(ts * 0.13)));
    let a = 1.2 * ray * fold * (0.5 + 0.5 * intensity);
    if (x >= quietFrom) a *= 0.18;
    else if (x >= quietFrom - 4) a *= 0.18 + (0.82 * (quietFrom - x)) / 5;
    amp[x] = a;
  }

  // Stars that are lit in this frame, by pixel index: "e" bright, "d" dim.
  const lit = new Map<number, string>();
  for (const s of stars) {
    if (s.x >= quietFrom) continue;
    const w = Math.sin(t * s.speed + s.phase);
    if (w > 0.2) lit.set(s.y * width + s.x, w > 0.8 ? "e" : "d");
  }

  const rows: string[] = [header(options.palette, width, height)];
  for (let y = 0; y < height; y++) {
    const sky = SKY_CHARS[y < 5 ? 0 : y < 10 ? 1 : 2];
    let row = "";
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const g = ground[i];
      if (g !== "") {
        row += g;
        continue;
      }
      const b0 = base[x];
      let b = 0;
      let high = false;
      if (y <= b0) {
        const u = (b0 - y) / tall[x];
        if (u <= 1) {
          // Brightest along the lower edge, fading to the top.
          b = amp[x] * FADE[(u * FADE_STEPS) | 0];
          high = u > 0.42;
        }
      } else {
        // A thin glow below the edge.
        b = amp[x] * 0.45 * Math.max(0, 1 - (y - b0) * 0.9);
      }
      const level = Math.round(b * LEVELS);
      if (level >= 2) {
        row += (high ? HIGH_CHARS : LOW_CHARS)[Math.min(LEVELS, level) - 1];
      } else {
        const star = lit.get(i);
        row += star ?? (level === 1 ? LOW_CHARS[0] : sky);
      }
    }
    rows.push(row);
  }
  return rows.join("\n");
}
