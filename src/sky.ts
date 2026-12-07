/**
 * The science of the forecast, with no BUSY Bar API in it: the Sun's height, geomagnetic latitude, how far from the
 * pole the auroral oval reaches at a given Kp, and the readers of the NOAA SWPC and Open-Meteo answers.
 * Everything here is pure, so `tests/sky.test.ts` checks it on Node against recorded answers.
 */

const RAD = Math.PI / 180;
const HOUR = 3600_000;

/** One 3-hour slot of the planetary K index. `t`: the slot's start, ms UTC. */
export type KpSlot = { readonly t: number; readonly kp: number; readonly observed: boolean };

/** One hour of cloud cover. `t`: ms UTC; `cover`: 0–100 %. */
export type CloudHour = { readonly t: number; readonly cover: number };

/** `YYYY-MM-DDTHH:MM:SS` in UTC, as NOAA writes it, to ms. NaN when it is not that. */
export function parseUtc(tag: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(tag);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

/**
 * Reads `noaa-planetary-k-index-forecast.json`: a list of `{time_tag, kp, observed}` objects, or, in the older form
 * of the same product, a list of rows under a header row. Slots it cannot read are skipped.
 */
export function parseKp(raw: unknown): KpSlot[] {
  if (!Array.isArray(raw)) return [];
  const out: KpSlot[] = [];
  for (const row of raw) {
    let tag: unknown;
    let kp: unknown;
    let kind: unknown;
    if (Array.isArray(row)) {
      [tag, kp, kind] = row;
    } else if (row !== null && typeof row === "object") {
      const r = row as Record<string, unknown>;
      tag = r.time_tag;
      kp = r.kp;
      kind = r.observed;
    }
    const t = typeof tag === "string" ? parseUtc(tag) : NaN;
    const value = typeof kp === "number" ? kp : typeof kp === "string" ? parseFloat(kp) : NaN;
    if (!isFinite(t) || !isFinite(value)) continue;
    out.push({ t, kp: Math.max(0, Math.min(9, value)), observed: kind === "observed" });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

/** The slot `now` falls in: the last one that started at or before it. Null before the first. */
export function slotAt(slots: readonly KpSlot[], now: number): KpSlot | null {
  let hit: KpSlot | null = null;
  for (const s of slots) {
    if (s.t <= now && now < s.t + 3 * HOUR) hit = s;
  }
  return hit;
}

/** Slots that overlap `[from, to)`. */
export function slotsBetween(slots: readonly KpSlot[], from: number, to: number): KpSlot[] {
  return slots.filter((s) => s.t + 3 * HOUR > from && s.t < to);
}

/** Open-Meteo's answer with `hourly=cloud_cover&timeformat=unixtime&timezone=auto`. */
export type Clouds = { readonly hours: CloudHour[]; readonly utcOffsetS: number };

export function parseClouds(raw: unknown): Clouds | null {
  if (raw === null || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const hourly = r.hourly as Record<string, unknown> | undefined;
  if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.cloud_cover)) return null;
  const hours: CloudHour[] = [];
  const times = hourly.time as unknown[];
  const covers = hourly.cloud_cover as unknown[];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    const c = covers[i];
    if (typeof t === "number" && typeof c === "number") hours.push({ t: t * 1000, cover: c });
  }
  const offset = typeof r.utc_offset_seconds === "number" ? r.utc_offset_seconds : 0;
  return { hours, utcOffsetS: offset };
}

/** Mean cloud cover over `[from, to)`, or null when no hour of it is known. */
export function cloudsBetween(hours: readonly CloudHour[], from: number, to: number): number | null {
  let sum = 0;
  let n = 0;
  for (const h of hours) {
    if (h.t + HOUR > from && h.t < to) {
      sum += h.cover;
      n++;
    }
  }
  return n === 0 ? null : Math.round(sum / n);
}

/** A place. Latitude north positive, longitude east positive, both in degrees. */
export type Place = { readonly lat: number; readonly lon: number };

/** Reads the answer of `get.geojs.io/v1/ip/geo.json`, which gives the numbers as strings. */
export function parseGeo(raw: unknown): Place | null {
  if (raw === null || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return place(Number(r.latitude), Number(r.longitude));
}

/**
 * Reads the value of a `geolocation` setting: the BUSY Bar keeps `{mode: "fixed", latitude, longitude}` for a place
 * typed on its web page. `auto` is resolved only for BUSY's own apps, so it gives null here.
 */
export function parseLocationSetting(value: unknown): Place | null {
  if (value === null || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (r.mode === "auto") return null;
  return place(Number(r.latitude ?? r.lat), Number(r.longitude ?? r.lon ?? r.lng));
}

function place(lat: number, lon: number): Place | null {
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  if (lat === 0 && lon === 0) return null;
  return { lat, lon };
}

/** The geomagnetic north pole of the IGRF dipole for 2025. */
const POLE_LAT = 80.8;
const POLE_LON = -72.8;

/** Latitude in the Earth's dipole field, degrees: aurora follows it, not the geographic one. */
export function magneticLatitude(p: Place): number {
  const s =
    Math.sin(p.lat * RAD) * Math.sin(POLE_LAT * RAD) +
    Math.cos(p.lat * RAD) * Math.cos(POLE_LAT * RAD) * Math.cos((p.lon - POLE_LON) * RAD);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

/**
 * The equatorward edge of the auroral oval, in magnetic latitude: aurora is overhead from here to the pole.
 * About 66.5° at Kp 0, two degrees closer to the equator per Kp step (NOAA's Kp–latitude table).
 */
export function ovalEdge(kp: number): number {
  return 66.5 - 2 * kp;
}

/** How far towards the equator a bright oval is still seen low over the horizon. */
export const HORIZON_REACH = 3;

/** Where aurora stands for someone at `|magLat|` when the index is `kp`. */
export type Sight = "overhead" | "horizon" | "none";

export function sight(magLatAbs: number, kp: number): Sight {
  const edge = ovalEdge(kp);
  if (magLatAbs >= edge) return "overhead";
  if (magLatAbs >= edge - HORIZON_REACH) return "horizon";
  return "none";
}

/** The smallest Kp that puts aurora on this place's horizon, rounded up to a third. Above 9: never. */
export function kpNeeded(magLatAbs: number): number {
  const kp = (66.5 - HORIZON_REACH - magLatAbs) / 2;
  if (kp <= 0) return 0;
  return Math.ceil(kp * 3 - 1e-9) / 3;
}

/** The Sun's height over the horizon, degrees, at `t` (ms UTC). Good to a fraction of a degree. */
export function sunAltitude(t: number, p: Place): number {
  const d = t / 86400_000 - 10957.5; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15 * RAD;
  const ha = gmst + p.lon * RAD - ra;
  const alt = Math.asin(Math.sin(p.lat * RAD) * Math.sin(dec) + Math.cos(p.lat * RAD) * Math.cos(dec) * Math.cos(ha));
  return alt / RAD;
}

/** The sky is dark enough for aurora once the Sun is this far below the horizon (nautical twilight). */
export const DARK_SUN = -12;

/** A stretch of darkness: `[start, end)`, ms UTC. `start` may be in the past when it is dark now. */
export type Night = { readonly start: number; readonly end: number };

const STEP = 10 * 60_000;
const LOOKAHEAD = 30 * HOUR;

/**
 * The night that is going on now or comes next within 30 hours, to ten minutes. A polar night that does not end
 * in that time ends at the lookahead; null under the midnight sun or bright summer nights.
 */
export function nextNight(now: number, p: Place): Night | null {
  const dark = (t: number) => sunAltitude(t, p) < DARK_SUN;
  let start = -1;
  if (dark(now)) {
    start = now;
    // Walk back to when it got dark, for the "since" on the screen; at most a day.
    for (let t = now - STEP; t > now - 24 * HOUR && dark(t); t -= STEP) start = t;
  } else {
    for (let t = now + STEP; t <= now + LOOKAHEAD; t += STEP) {
      if (dark(t)) {
        start = t;
        break;
      }
    }
    if (start < 0) return null;
  }
  let end = start;
  const from = Math.max(start, now);
  for (let t = from; t <= now + LOOKAHEAD; t += STEP) {
    if (!dark(t)) break;
    end = t + STEP;
  }
  return { start, end: Math.min(end, now + LOOKAHEAD) };
}

/** `HH:MM` of `t` at a fixed offset from UTC. */
export function clock(t: number, utcOffsetS: number): string {
  const d = new Date(t + utcOffsetS * 1000);
  const two = (n: number) => (n < 10 ? "0" : "") + n;
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** The short name of a weekday at a fixed offset from UTC. */
export function weekday(t: number, utcOffsetS: number): string {
  return ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][new Date(t + utcOffsetS * 1000).getUTCDay()];
}

/** NOAA's G scale of geomagnetic storms, from the Kp index: G1 at Kp 5 up to G5 at Kp 9. */
export function stormScale(kp: number): string {
  const k = Math.floor(kp + 1e-9);
  return k >= 5 ? `G${Math.min(5, k - 4)}` : "";
}

/** A word for the space weather, from Kp. */
export function mood(kp: number): string {
  if (kp >= 7) return "severe storm";
  if (kp >= 5) return "storm";
  if (kp >= 4) return "active";
  if (kp >= 3) return "unsettled";
  return "quiet";
}
