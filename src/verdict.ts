/**
 * "Can I see it tonight, when, and where to look": the three sources put together. Pure, tested in
 * `tests/verdict.test.ts`.
 */
import {
  cloudsBetween,
  kpNeeded,
  magneticLatitude,
  nextNight,
  sight,
  slotAt,
  slotsBetween,
  type CloudHour,
  type KpSlot,
  type Night,
  type Place,
  type Sight,
} from "./sky.ts";

/**
 * - `now`: dark, the oval reaches this place and the sky is clear enough: go outside.
 * - `later`: it should, later tonight.
 * - `cloudy`: it reaches, but clouds hide it.
 * - `quiet`: not enough activity tonight.
 * - `bright`: no dark sky in the next 30 hours (midnight sun).
 * - `far`: too close to the equator for any storm on record of the Kp scale.
 */
export type Level = "now" | "later" | "cloudy" | "quiet" | "bright" | "far";

export type Verdict = {
  readonly level: Level;
  /** Index right now, or null when the forecast does not cover now. */
  readonly kpNow: number | null;
  /** The strongest slot of the night (or the next 24 h when there is no night). */
  readonly kpPeak: number | null;
  /** When that slot starts. */
  readonly peakAt: number | null;
  /** The Kp this place needs for aurora on its horizon; above 9 for `far`. */
  readonly need: number;
  readonly sight: Sight;
  /** Which way to look: towards the magnetic pole of this hemisphere. */
  readonly towards: "N" | "S";
  /** Mean cloud cover over the best hours, or null without a weather answer. */
  readonly cloud: number | null;
  readonly night: Night | null;
  readonly magLat: number;
};

export type Inputs = {
  readonly now: number;
  readonly place: Place;
  readonly kp: readonly KpSlot[];
  readonly clouds: readonly CloudHour[] | null;
  /** Cloud cover above this hides the aurora, %. */
  readonly cloudLimit: number;
};

const HOUR = 3600_000;

export function judge(input: Inputs): Verdict {
  const { now, place, kp, clouds, cloudLimit } = input;
  const magLat = magneticLatitude(place);
  const abs = Math.abs(magLat);
  const need = kpNeeded(abs);
  const towards = magLat >= 0 ? "N" : "S";
  const current = slotAt(kp, now);
  const night = nextNight(now, place);

  // The window that matters: the night, or the next day when there is none (to show the Kp anyway).
  const from = night ? Math.max(night.start, now) : now;
  const to = night ? night.end : now + 24 * HOUR;
  const slots = slotsBetween(kp, from, to);
  let peak: KpSlot | null = null;
  for (const s of slots) if (!peak || s.kp > peak.kp) peak = s;
  // The first slot of the night that reaches: when to go out.
  let first: KpSlot | null = null;
  for (const s of slots) {
    if (sight(abs, s.kp) !== "none") {
      first = s;
      break;
    }
  }

  const base = {
    kpNow: current ? current.kp : null,
    kpPeak: peak ? peak.kp : null,
    peakAt: first ? Math.max(first.t, from) : peak ? Math.max(peak.t, from) : null,
    need,
    towards,
    night,
    magLat,
  } as const;

  if (need > 9) return { ...base, level: "far", sight: "none", cloud: null };
  if (!night) return { ...base, level: "bright", sight: "none", cloud: null };

  const darkNow = night.start <= now;
  const nowSight = current && darkNow ? sight(abs, current.kp) : "none";
  if (nowSight !== "none") {
    const cloud = clouds ? cloudsBetween(clouds, now, now + 3 * HOUR) : null;
    if (cloud !== null && cloud > cloudLimit) return { ...base, level: "cloudy", sight: nowSight, cloud };
    return { ...base, level: "now", sight: nowSight, cloud, peakAt: now };
  }
  if (first) {
    const at = Math.max(first.t, from);
    const cloud = clouds ? cloudsBetween(clouds, at, Math.min(to, at + 3 * HOUR)) : null;
    const s = sight(abs, first.kp);
    if (cloud !== null && cloud > cloudLimit) return { ...base, level: "cloudy", sight: s, cloud };
    return { ...base, level: "later", sight: s, cloud };
  }
  const cloud = clouds ? cloudsBetween(clouds, from, to) : null;
  return { ...base, level: "quiet", sight: "none", cloud };
}

/** Kp of the planet as wallpaper intensity, 0.35–1: even a quiet sky has a curtain, a storm fills it. */
export function intensityFromKp(kp: number | null): number {
  if (kp === null) return 0.6;
  return 0.35 + (0.65 * Math.min(8, Math.max(0, kp))) / 8;
}
