/**
 * Checks src/verdict.ts: the Kp forecast, the clouds and the darkness put together for places near and far from
 * the auroral oval.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { CloudHour, KpSlot } from "../src/sky.ts";
import { intensityFromKp, judge } from "../src/verdict.ts";

const H = 3600_000;
const TROMSO = { lat: 69.65, lon: 18.96 };
const LONDON = { lat: 51.5, lon: -0.13 };
const SINGAPORE = { lat: 1.35, lon: 103.8 };
const AUCKLAND = { lat: -36.85, lon: 174.76 };
const HOBART = { lat: -42.88, lon: 147.33 };

/** Kp slots from `from`, one value per 3 hours. */
function kp(from: number, values: number[]): KpSlot[] {
  return values.map((v, i) => ({ t: from + i * 3 * H, kp: v, observed: false }));
}

function clouds(from: number, cover: number, hours = 36): CloudHour[] {
  return Array.from({ length: hours }, (_, i) => ({ t: from + i * H, cover }));
}

const DAY = Date.UTC(2026, 11, 7);
const LATE_EVENING = DAY + 21 * H;

test("dark, active and clear over Tromsø: look now", () => {
  const v = judge({ now: LATE_EVENING, place: TROMSO, kp: kp(DAY, [2, 2, 2, 2, 3, 3, 3, 4, 3, 3, 2, 2]), clouds: clouds(DAY, 10), cloudLimit: 60 });
  assert.equal(v.level, "now");
  assert.equal(v.towards, "N");
  assert.equal(v.sight, "overhead");
  assert.equal(v.kpNow, 4);
  assert.equal(v.cloud, 10);
});

test("the same night under clouds", () => {
  const v = judge({ now: LATE_EVENING, place: TROMSO, kp: kp(DAY, Array(12).fill(3)), clouds: clouds(DAY, 95), cloudLimit: 60 });
  assert.equal(v.level, "cloudy");
  assert.equal(v.cloud, 95);
});

test("no weather answer still gives a verdict", () => {
  const v = judge({ now: LATE_EVENING, place: TROMSO, kp: kp(DAY, Array(12).fill(3)), clouds: null, cloudLimit: 60 });
  assert.equal(v.level, "now");
  assert.equal(v.cloud, null);
});

test("London: quiet tonight, then a storm later in the night", () => {
  const noon = DAY + 12 * H;
  const quiet = judge({ now: noon, place: LONDON, kp: kp(DAY, Array(16).fill(2)), clouds: clouds(DAY, 20), cloudLimit: 60 });
  assert.equal(quiet.level, "quiet");
  assert.ok(quiet.need > 4);

  const storm = Array(16).fill(2);
  storm[7] = 7.33; // 21:00–24:00 UTC
  const later = judge({ now: noon, place: LONDON, kp: kp(DAY, storm), clouds: clouds(DAY, 20), cloudLimit: 60 });
  assert.equal(later.level, "later");
  assert.equal(later.peakAt, DAY + 21 * H);
  assert.equal(later.kpPeak, 7.33);
});

test("Singapore is too far for any Kp", () => {
  const v = judge({ now: LATE_EVENING, place: SINGAPORE, kp: kp(DAY, Array(12).fill(9)), clouds: null, cloudLimit: 60 });
  assert.equal(v.level, "far");
  assert.ok(v.need > 9);
});

test("the south looks south", () => {
  const v = judge({ now: DAY + 12 * H, place: HOBART, kp: kp(DAY, Array(16).fill(8)), clouds: clouds(DAY, 0), cloudLimit: 60 });
  assert.equal(v.towards, "S");
  assert.notEqual(v.level, "far");
  const auckland = judge({ now: DAY + 12 * H, place: AUCKLAND, kp: kp(DAY, Array(16).fill(1)), clouds: null, cloudLimit: 60 });
  assert.equal(auckland.towards, "S");
});

test("midnight sun: no dark sky", () => {
  const june = Date.UTC(2026, 5, 21, 12);
  const v = judge({ now: june, place: TROMSO, kp: kp(june - 3 * H, Array(12).fill(6)), clouds: null, cloudLimit: 60 });
  assert.equal(v.level, "bright");
  assert.equal(v.night, null);
  assert.equal(v.kpNow, 6);
});

test("Kp drives the wallpaper's intensity within bounds", () => {
  assert.equal(intensityFromKp(0), 0.35);
  assert.equal(intensityFromKp(8), 1);
  assert.equal(intensityFromKp(9), 1);
  assert.equal(intensityFromKp(null), 0.6);
});
