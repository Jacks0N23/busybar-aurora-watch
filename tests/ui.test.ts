/**
 * Checks the wallpaper of src/aurora.ts against the BUSY Bar's XPM2 limits, and the screens of src/ui.ts: stable
 * element ids, text that fits, the badge per verdict.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { COLOR_COUNT, frame, PALETTES, paletteForKp } from "../src/aurora.ts";
import { back, badgeFor, front, headline } from "../src/ui.ts";
import type { Verdict } from "../src/verdict.ts";

function parseXpm(data: string) {
  const lines = data.split("\n");
  assert.equal(lines[0], "! XPM2");
  const [w, h, n, cpp] = lines[1].split(" ").map(Number);
  const colors = new Set(lines.slice(2, 2 + n).map((l) => l[0]));
  const rows = lines.slice(2 + n);
  return { w, h, n, cpp, colors, rows };
}

test("every frame is a valid 72×16 XPM2 within 32 colors", () => {
  for (const palette of PALETTES) {
    for (const t of [0, 0.2, 7.5, 60, 3600]) {
      for (const intensity of [0, 0.35, 1]) {
        const x = parseXpm(frame(t, { palette, intensity }));
        assert.equal(x.w, 72);
        assert.equal(x.h, 16);
        assert.equal(x.cpp, 1);
        assert.ok(x.n <= 32);
        assert.equal(x.n, COLOR_COUNT);
        assert.equal(x.rows.length, 16);
        for (const row of x.rows) {
          assert.equal(row.length, 72);
          for (const c of row) assert.ok(x.colors.has(c), `color ${c} is declared`);
        }
      }
    }
  }
});

test("the wallpaper moves, and a stronger Kp lights more of the sky", () => {
  assert.notEqual(frame(0, { palette: "green", intensity: 0.6 }), frame(0.2, { palette: "green", intensity: 0.6 }));
  const lit = (intensity: number) => {
    let n = 0;
    for (let t = 0; t < 20; t += 2) {
      for (const row of parseXpm(frame(t, { palette: "green", intensity })).rows) n += (row.match(/[A-N]/g) ?? []).length;
    }
    return n;
  };
  assert.ok(lit(1) > lit(0.35) * 1.3);
});

test("the badge's columns stay dark", () => {
  const rows = parseXpm(frame(3, { palette: "green", intensity: 1, quietFrom: 50 })).rows;
  for (const row of rows) assert.doesNotMatch(row.slice(52), /[C-GJ-N]/);
});

test("palette follows the Kp", () => {
  assert.equal(paletteForKp(null), "green");
  assert.equal(paletteForKp(2), "green");
  assert.equal(paletteForKp(4.33), "violet");
  assert.equal(paletteForKp(7), "storm");
});

const base: Verdict = {
  level: "later",
  kpNow: 3.33,
  kpPeak: 5,
  peakAt: Date.UTC(2026, 11, 7, 20),
  need: 4.33,
  sight: "horizon",
  towards: "N",
  cloud: 20,
  night: { start: Date.UTC(2026, 11, 7, 16), end: Date.UTC(2026, 11, 8, 6) },
  magLat: 60,
};

test("badges are short enough for the corner", () => {
  for (const level of ["now", "later", "cloudy", "quiet", "bright", "far"] as const) {
    const b = badgeFor({ ...base, level }, 3600);
    assert.ok(b.top.length <= 5 && b.bottom.length <= 5, `${level}: ${b.top} / ${b.bottom}`);
  }
  assert.equal(badgeFor(base, 3600).bottom, "21:00");
  assert.equal(badgeFor({ ...base, level: "now" }, 0).top, "LOOK");
});

test("headlines fit the back display", () => {
  for (const level of ["now", "later", "cloudy", "quiet", "bright", "far"] as const) {
    for (const towards of ["N", "S"] as const) {
      const text = headline({ ...base, level, towards, sight: "overhead" }, 0);
      assert.ok(text.length <= 22, text);
    }
  }
});

test("front ids are stable with and without the badge", () => {
  const plain = front(1, "green", 0.5, null).map((e) => e.id);
  assert.deepEqual(plain, ["f_sky"]);
  const withBadge = front(1, "green", 0.5, badgeFor(base, 0)).map((e) => e.id);
  assert.deepEqual(withBadge, ["f_sky", "f_b1", "f_b2"]);
});

test("the back shows the forecast with Kp bars, or the wallpaper caption", () => {
  const now = Date.UTC(2026, 11, 7, 19);
  const kp = Array.from({ length: 30 }, (_, i) => ({ t: Date.UTC(2026, 11, 7, 18) + i * 3 * 3600_000, kp: (i % 9) as number, observed: false }));
  const forecast = back({ page: "forecast", verdict: base, place: { lat: 60.2, lon: 24.9 }, kp, now, utcOffsetS: 7200, palette: "green", note: "", live: true });
  const ids = forecast.map((e) => e.id);
  assert.ok(ids.includes("b_head"));
  assert.ok(ids.includes("b_need"));
  assert.equal(ids.filter((id) => id.startsWith("b_bar")).length, 24);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  for (const e of forecast) {
    if (e.type === "rectangle") assert.ok((e.x as number) + (e.width as number) <= 148, "bars stay left of the status bar");
  }

  const caption = back({ page: "wallpaper", verdict: null, place: null, kp, now, utcOffsetS: 0, palette: "storm", note: "", live: true });
  const head = caption.find((e) => e.id === "b_head");
  assert.equal(head?.text, "RED STORM");
  assert.match(String(caption.find((e) => e.id === "b_l1")?.text), /Kp 0\.0, quiet/);

  const offline = back({ page: "wallpaper", verdict: null, place: null, kp: [], now, utcOffsetS: 0, palette: "green", note: "Offline: ambient mode", live: false });
  assert.equal(offline.find((e) => e.id === "b_l1")?.text, "Offline: ambient mode");
  assert.equal(offline.filter((e) => e.id.startsWith("b_bar")).length, 0);
});
