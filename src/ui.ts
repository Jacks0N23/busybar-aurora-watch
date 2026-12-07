/**
 * What the two displays show, built from the app's state with no BUSY Bar API in it: the wallpaper and its corner
 * badge on the front, the forecast or a quiet caption on the back. Tested in `tests/ui.test.ts`.
 */
import { frame, PALETTE_NAMES, type PaletteId } from "./aurora.ts";
import type { Element } from "./bar.ts";
import { clock, mood, stormScale, weekday, type KpSlot, type Place } from "./sky.ts";
import type { Verdict } from "./verdict.ts";

/** Where the badge's text starts; the wallpaper keeps those columns dark. */
export const BADGE_X = 50;

const WHITE = "#FFFFFFFF";
const GREEN = "#6BFFA6FF";
const SOFT = "#B4BED2FF";
const GREY = "#7C8699FF";

const BACK_WHITE = "#FFFFFFFF";
const BACK_MID = "#AAAAAAFF";
const BACK_DIM = "#666666FF";

/** The two short lines in the front display's corner. */
export type Badge = { readonly top: string; readonly topColor: string; readonly bottom: string; readonly bottomColor: string };

export function kpText(kp: number | null): string {
  return kp === null ? "?" : kp.toFixed(1);
}

/** The corner badge for a verdict. Null shows the wallpaper whole. */
export function badgeFor(v: Verdict, utcOffsetS: number): Badge {
  const kp = `Kp${v.kpNow === null ? "?" : Math.round(v.kpNow)}`;
  switch (v.level) {
    case "now":
      return { top: "LOOK", topColor: GREEN, bottom: `${v.towards} ${kp.slice(2)}`, bottomColor: GREEN };
    case "later":
      return { top: kp, topColor: WHITE, bottom: v.peakAt === null ? "LATER" : clock(v.peakAt, utcOffsetS), bottomColor: GREEN };
    case "cloudy":
      return { top: kp, topColor: WHITE, bottom: "CLOUD", bottomColor: SOFT };
    case "quiet":
      return { top: kp, topColor: SOFT, bottom: "QUIET", bottomColor: GREY };
    case "bright":
      return { top: kp, topColor: SOFT, bottom: "LIGHT", bottomColor: GREY };
    case "far":
      return { top: kp, topColor: SOFT, bottom: "FAR", bottomColor: GREY };
  }
}

/** The badge while the forecast cannot be read. */
export const OFFLINE_BADGE: Badge = { top: "Kp?", topColor: SOFT, bottom: "OFF", bottomColor: GREY };

function text(id: string, value: string, x: number, y: number, font: string, color: string, display: "front" | "back", align = "top_left"): Element {
  return { id, type: "text", text: value, x, y, font, color, display, align };
}

/** The front display: one wallpaper frame at `t` seconds, with the badge in its corner when there is one. */
export function front(t: number, palette: PaletteId, intensity: number, badge: Badge | null): Element[] {
  const data = frame(t, { palette, intensity, quietFrom: badge ? BADGE_X : 72 });
  const out: Element[] = [{ id: "f_sky", type: "xpmbitmap", data, x: 0, y: 0, display: "front", align: "top_left", z_index: 0 }];
  if (badge) {
    out.push(
      { ...text("f_b1", badge.top, 71, 0, "small", badge.topColor, "front", "top_right"), z_index: 2 },
      { ...text("f_b2", badge.bottom, 71, 8, "small", badge.bottomColor, "front", "top_right"), z_index: 2 },
    );
  }
  return out;
}

export type BackInput = {
  readonly page: "forecast" | "wallpaper";
  readonly verdict: Verdict | null;
  readonly place: Place | null;
  readonly kp: readonly KpSlot[];
  readonly now: number;
  readonly utcOffsetS: number;
  readonly palette: PaletteId;
  /** Why there is no forecast, for the caption; empty when there is one. */
  readonly note: string;
  /** The wallpaper follows the live Kp. */
  readonly live: boolean;
};

/** The usable width of the back display: its right 12 px are the firmware's status bar. */
const BACK_W = 148;
const BARS = 24;
const BAR_STEP = 6;
const BAR_BOTTOM = 72;
const PX_PER_KP = 3;

function placeText(p: Place): string {
  const lat = `${Math.abs(p.lat).toFixed(1)}${p.lat >= 0 ? "N" : "S"}`;
  const lon = `${Math.abs(p.lon).toFixed(1)}${p.lon >= 0 ? "E" : "W"}`;
  return `${lat} ${lon}`;
}

/** The forecast's headline on the back display. */
export function headline(v: Verdict, utcOffsetS: number): string {
  const where = v.towards === "N" ? "NORTH" : "SOUTH";
  switch (v.level) {
    case "now":
      return v.sight === "overhead" ? "LOOK UP AND " + where : `LOOK ${where} NOW`;
    case "later":
      return v.peakAt === null ? "LIKELY TONIGHT" : `TONIGHT FROM ${clock(v.peakAt, utcOffsetS)}`;
    case "cloudy":
      return v.cloud === null ? "CLOUDS IN THE WAY" : `CLOUDS ${v.cloud}% IN THE WAY`;
    case "quiet":
      return "QUIET TONIGHT";
    case "bright":
      return "NO DARK SKY TONIGHT";
    case "far":
      return "TOO FAR FROM THE POLE";
  }
}

function kpBars(kp: readonly KpSlot[], now: number, utcOffsetS: number, need: number | null): Element[] {
  const out: Element[] = [];
  const start = kp.findIndex((s) => s.t + 3 * 3600_000 > now);
  if (start < 0) return out;
  const slots = kp.slice(start, start + BARS);
  let label = 0;
  let lastLabel = -99;
  slots.forEach((s, i) => {
    const h = Math.max(1, Math.round(s.kp * PX_PER_KP));
    const reaches = need !== null && s.kp >= need;
    out.push({
      id: `b_bar${i}`,
      type: "rectangle",
      x: 2 + i * BAR_STEP,
      y: BAR_BOTTOM - h,
      width: BAR_STEP - 1,
      height: h,
      fill: "solid",
      fill_colors: [reaches ? BACK_WHITE : i === 0 ? BACK_MID : BACK_DIM],
      border_width: 0,
      display: "back",
      align: "top_left",
    });
    const localHour = new Date(s.t + utcOffsetS * 1000).getUTCHours();
    // A day's name under its first slot, unless it would run into the previous name.
    if (label < 4 && (i === 0 || (localHour < 3 && i - lastLabel >= 4))) {
      lastLabel = i;
      out.push(text(`b_d${label}`, i === 0 ? "NOW" : weekday(s.t, utcOffsetS), 2 + i * BAR_STEP, BAR_BOTTOM + 2, "tiny", BACK_MID, "back"));
      label++;
    }
  });
  if (need !== null && need <= 9) {
    out.push({
      id: "b_need",
      type: "rectangle",
      x: 0,
      y: BAR_BOTTOM - Math.round(need * PX_PER_KP),
      width: 2 + slots.length * BAR_STEP,
      height: 1,
      fill: "solid",
      fill_colors: [BACK_MID],
      border_width: 0,
      display: "back",
      align: "top_left",
    });
  }
  return out;
}

/** The back display. */
export function back(input: BackInput): Element[] {
  const { verdict: v, place, kp, now, utcOffsetS } = input;
  const out: Element[] = [text("b_title", "AURORA WATCH", 2, 1, "small", BACK_MID, "back")];
  if (input.page === "forecast" && v) {
    if (place) out.push(text("b_place", placeText(place), BACK_W - 2, 1, "small", BACK_DIM, "back", "top_right"));
    out.push(text("b_head", headline(v, utcOffsetS), 2, 11, "bold", BACK_WHITE, "back"));
    const need = v.need > 9 ? "need >9" : `need ${v.need.toFixed(1)}`;
    const storm = v.kpNow === null ? "" : stormScale(v.kpNow);
    out.push(text("b_l1", `Kp now ${kpText(v.kpNow)}${storm ? " " + storm : ""}  peak ${kpText(v.kpPeak)}  ${need}`, 2, 24, "small", BACK_MID, "back"));
    const dark = v.night ? `Dark ${clock(v.night.start, utcOffsetS)}-${clock(v.night.end, utcOffsetS)}` : "No dark hours";
    const cloud = v.cloud === null ? "clouds ?" : `clouds ${v.cloud}%`;
    out.push(text("b_l2", `${dark}  ${cloud}`, 2, 33, "small", BACK_MID, "back"));
    out.push(...kpBars(kp, now, utcOffsetS, v.need));
    return out;
  }
  // The wallpaper's caption: the colors, and the space weather behind them.
  out.push(text("b_head", PALETTE_NAMES[input.palette].toUpperCase(), 2, 11, "bold", BACK_WHITE, "back"));
  const current = kp.find((s) => s.t <= now && now < s.t + 3 * 3600_000);
  let line = input.note;
  if (!line && input.live && current) line = `Space weather: Kp ${current.kp.toFixed(1)}, ${mood(current.kp)}`;
  if (!line) line = "Ambient mode";
  out.push(text("b_l1", line, 2, 24, "small", BACK_MID, "back"));
  out.push(text("b_l2", "Wheel: colors  OK: forecast", 2, 33, "small", BACK_DIM, "back"));
  if (input.live) out.push(...kpBars(kp, now, utcOffsetS, null));
  return out;
}
