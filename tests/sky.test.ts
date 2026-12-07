/**
 * Checks src/sky.ts against recorded NOAA SWPC, Open-Meteo and geojs answers, and the Sun and magnetic-latitude
 * maths against known values.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  clock,
  cloudsBetween,
  kpNeeded,
  magneticLatitude,
  mood,
  nextNight,
  ovalEdge,
  parseClouds,
  parseGeo,
  parseKp,
  parseLocationSetting,
  sight,
  slotAt,
  stormScale,
  sunAltitude,
} from "../src/sky.ts";

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8"));

const TROMSO = { lat: 69.65, lon: 18.96 };
const LONDON = { lat: 51.5, lon: -0.13 };
const SINGAPORE = { lat: 1.35, lon: 103.8 };

test("reads the NOAA Kp forecast", () => {
  const slots = parseKp(fixture("kp-forecast.json"));
  assert.ok(slots.length > 40);
  assert.equal(slots[0].t, Date.UTC(2026, 10, 30, 0));
  assert.equal(slots[0].kp, 1);
  assert.equal(slots[0].observed, true);
  assert.equal(slots[slots.length - 1].observed, false);
  for (let i = 1; i < slots.length; i++) assert.equal(slots[i].t - slots[i - 1].t, 3 * 3600_000);
});

test("reads the older table form of the Kp product and skips bad rows", () => {
  const slots = parseKp([
    ["time_tag", "kp", "observed", "noaa_scale"],
    ["2026-12-07 21:00:00", "4.67", "estimated", null],
    ["2026-12-07 18:00:00", "3.33", "observed", null],
    ["nonsense", "x"],
  ]);
  assert.deepEqual(
    slots.map((s) => s.kp),
    [3.33, 4.67],
  );
  assert.equal(parseKp({ error: true }).length, 0);
  assert.equal(parseKp(null).length, 0);
});

test("finds the slot of a moment", () => {
  const slots = parseKp(fixture("kp-forecast.json"));
  const s = slotAt(slots, Date.UTC(2026, 10, 30, 4, 30));
  assert.equal(s?.t, Date.UTC(2026, 10, 30, 3));
  assert.equal(slotAt(slots, Date.UTC(2020, 0, 1)), null);
});

test("reads Open-Meteo clouds with the place's offset", () => {
  const c = parseClouds(fixture("clouds.json"));
  assert.ok(c);
  assert.equal(c.utcOffsetS, 3600);
  assert.equal(c.hours.length, 30);
  const first = c.hours[0];
  assert.equal(cloudsBetween(c.hours, first.t, first.t + 3600_000), first.cover);
  assert.equal(cloudsBetween(c.hours, 0, 1000), null);
  assert.equal(parseClouds({ error: true, reason: "x" }), null);
});

test("reads a place from geojs and from the setting", () => {
  assert.deepEqual(parseGeo(fixture("geojs.json")), { lat: 69.6492, lon: 18.9553 });
  assert.equal(parseGeo({ latitude: "nil" }), null);
  assert.equal(parseLocationSetting({ mode: "auto", name: "By IP address" }), null);
  assert.deepEqual(parseLocationSetting({ mode: "fixed", name: "Home", latitude: 64.1, longitude: -21.9 }), { lat: 64.1, lon: -21.9 });
  assert.equal(parseLocationSetting({ mode: "fixed", latitude: 0, longitude: 0 }), null);
  assert.equal(parseLocationSetting("x"), null);
});

test("magnetic latitude follows the tilted dipole", () => {
  // North America sits closer to the magnetic pole than Europe at the same latitude.
  const fairbanks = magneticLatitude({ lat: 64.8, lon: -147.7 });
  const oulu = magneticLatitude({ lat: 65.0, lon: 25.5 });
  assert.ok(fairbanks > 64 && fairbanks < 67, `Fairbanks ${fairbanks}`);
  assert.ok(oulu > 60 && oulu < 63, `Oulu ${oulu}`);
  assert.ok(magneticLatitude({ lat: -43.5, lon: 172.6 }) < -45);
});

test("the oval widens with Kp", () => {
  assert.equal(ovalEdge(0), 66.5);
  assert.equal(ovalEdge(5), 56.5);
  const tromso = Math.abs(magneticLatitude(TROMSO));
  assert.equal(sight(tromso, 1), "overhead");
  const london = Math.abs(magneticLatitude(LONDON));
  assert.equal(sight(london, 2), "none");
  assert.notEqual(sight(london, 7), "none");
  assert.equal(kpNeeded(70), 0);
  const need = kpNeeded(london);
  assert.ok(need > 4 && need < 7, `London needs ${need}`);
  assert.ok(kpNeeded(Math.abs(magneticLatitude(SINGAPORE))) > 9);
});

test("the Sun's height matches known moments", () => {
  // London, summer solstice noon: about 62°; midnight: well below.
  const noon = sunAltitude(Date.UTC(2026, 5, 21, 12, 2), LONDON);
  assert.ok(Math.abs(noon - 62) < 1, `noon ${noon}`);
  assert.ok(sunAltitude(Date.UTC(2026, 5, 21, 0, 2), LONDON) < -10);
});

test("finds tonight's darkness, polar night and the midnight sun", () => {
  // London in December: dark from the evening to the morning.
  const evening = Date.UTC(2026, 11, 7, 12);
  const n = nextNight(evening, LONDON);
  assert.ok(n);
  const startHour = new Date(n.start).getUTCHours();
  const endHour = new Date(n.end).getUTCHours();
  assert.ok(startHour >= 16 && startHour <= 18, `starts ${startHour}`);
  assert.ok(endHour >= 5 && endHour <= 7, `ends ${endHour}`);

  // Tromsø in December: dark most of the day, so a night is going on or comes soon.
  const polar = nextNight(Date.UTC(2026, 11, 20, 23), TROMSO);
  assert.ok(polar && polar.start <= Date.UTC(2026, 11, 20, 23));

  // Tromsø in June: no dark sky at all.
  assert.equal(nextNight(Date.UTC(2026, 5, 21, 12), TROMSO), null);
});

test("formats times and words", () => {
  assert.equal(clock(Date.UTC(2026, 11, 7, 22, 5), 3600), "23:05");
  assert.equal(clock(Date.UTC(2026, 11, 7, 23, 30), 3600), "00:30");
  assert.equal(stormScale(4.67), "");
  assert.equal(stormScale(5), "G1");
  assert.equal(stormScale(9), "G5");
  assert.equal(mood(1), "quiet");
  assert.equal(mood(5.3), "storm");
});
