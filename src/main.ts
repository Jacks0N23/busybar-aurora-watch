/**
 * Aurora Watch: a living aurora wallpaper on the front display, and, where aurora can reach, a forecast of
 * whether it will be seen tonight. The science is in `sky.ts` and `verdict.ts`, the picture in `aurora.ts`, the
 * screens in `ui.ts`; this file fetches, keeps time and answers the keys.
 */
import { PALETTES, paletteForKp, type PaletteId } from "./aurora.ts";
import { APP, playStock, readSettings, Screen } from "./bar.ts";
import {
  parseClouds,
  parseGeo,
  parseKp,
  parseLocationSetting,
  slotAt,
  type CloudHour,
  type KpSlot,
  type Place,
} from "./sky.ts";
import { back, badgeFor, front, OFFLINE_BADGE, type Badge } from "./ui.ts";
import { intensityFromKp, judge, type Verdict } from "./verdict.ts";

/** About five frames a second: smooth for slow curtains, light on the bar's web server. */
const FRAME_MS = 200;
const MINUTE = 60_000;
/** NOAA updates the forecast every few hours; the weather every hour. */
const REFRESH_MS = 20 * MINUTE;
const SETTINGS_MS = 8000;
const JUDGE_MS = MINUTE;
/** A clock before this has not been set yet: no forecast against it. */
const CLOCK_SET = Date.UTC(2025, 0, 1);

const KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json";
const GEO_URL = "https://get.geojs.io/v1/ip/geo.json";
const ALERT_SOUND = "shared/calendar_event_starts.snd";
const ALERT_LED = "#00FF66FF";

type Mode = "auto" | "watch" | "wallpaper";

type Options = {
  readonly mode: Mode;
  readonly palette: PaletteId | "auto";
  readonly location: Place | null;
  readonly live: boolean;
  readonly alert: boolean;
  readonly clouds: number;
};

const report = (err: unknown) => console.log(`${APP}: ${String((err as Error)?.message ?? err)}`);

function readOptions(values: Record<string, unknown> | null): Options {
  const v = values ?? {};
  const mode = v.mode === "watch" || v.mode === "wallpaper" ? v.mode : "auto";
  const palette = PALETTES.indexOf(v.palette as PaletteId) >= 0 ? (v.palette as PaletteId) : "auto";
  const clouds = typeof v.clouds === "number" ? Math.max(0, Math.min(100, v.clouds)) : 60;
  return {
    mode,
    palette,
    location: parseLocationSetting(v.location),
    live: v.live !== false,
    alert: v.alert !== false,
    clouds,
  };
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url.slice(8, 40)} answered ${res.status}`);
  return res.json();
}

class App {
  private readonly screen = new Screen(report);
  private options: Options = readOptions(null);
  private settingsText = "";
  private place: Place | null = null;
  private kp: KpSlot[] = [];
  private clouds: CloudHour[] | null = null;
  private utcOffsetS = 0;
  private verdict: Verdict | null = null;
  /** The forecast could not be read at the last try. */
  private offline = false;
  /** The wheel's choice of colors, until the next launch; -1 follows the settings. */
  private wheel = -1;
  /** OK flips the front between the wallpaper alone and the wallpaper with its badge. */
  private flipped = false;
  /** No second alert before this: the end of the night that was announced. */
  private alertedUntil = 0;
  /** A status-light blink waiting for the next frame. */
  private led: string | undefined;
  private failures = 0;
  private stopped = false;
  private started = Date.now();

  private frameTimer: ReturnType<typeof setTimeout> | undefined;
  private dataTimer: ReturnType<typeof setTimeout> | undefined;
  private settingsTimer: ReturnType<typeof setInterval> | undefined;
  private judgeTimer: ReturnType<typeof setInterval> | undefined;
  private unbind: (() => void) | undefined;

  /** For the frame rate in the log. */
  private frames = 0;
  private frameCost = 0;

  start(): void {
    this.unbind = listen("input", (event) => this.onInput(event.key, event.action));
    this.settingsTimer = setInterval(() => void this.pollSettings().catch(report), SETTINGS_MS);
    this.judgeTimer = setInterval(() => this.rejudge(), JUDGE_MS);
    this.nextFrame(0);
    void this.pollSettings()
      .then(() => this.refresh())
      .catch(report);
  }

  private stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    // Only timers that are still pending: the BUSY Bar logs an error for one that already fired.
    if (this.frameTimer !== undefined) clearTimeout(this.frameTimer);
    this.cancelRefresh();
    clearInterval(this.settingsTimer);
    clearInterval(this.judgeTimer);
    this.screen.close();
    const unbind = this.unbind;
    // Not detached from inside the handler itself: the app would end while it still runs.
    if (unbind) setTimeout(unbind, 0);
  }

  private onInput(key: string, action: string): void {
    if (this.stopped) return;
    if (key === "back" && action === "short") return this.stop();
    if (key === "encoder") {
      const current = PALETTES.indexOf(this.palette());
      const step = action === "clockwise" ? 1 : -1;
      this.wheel = (current + step + PALETTES.length) % PALETTES.length;
      return;
    }
    if (key === "ok" && action === "short") {
      this.flipped = !this.flipped;
      return;
    }
    if (key === "start" && action === "short") {
      this.cancelRefresh();
      this.failures = 0;
      void this.refresh().catch(report);
    }
  }

  private palette(): PaletteId {
    if (this.wheel >= 0) return PALETTES[this.wheel];
    if (this.options.palette !== "auto") return this.options.palette;
    return paletteForKp(this.liveKp());
  }

  private liveKp(): number | null {
    if (!this.options.live) return null;
    const slot = slotAt(this.kp, Date.now());
    return slot ? slot.kp : null;
  }

  /** The forecast is the app's main view: in watch mode, and in auto mode where aurora can reach. */
  private forecastView(): boolean {
    const mode = this.options.mode;
    let on = mode === "watch" || (mode === "auto" && this.verdict !== null && this.verdict.level !== "far");
    if (mode === "auto" && this.verdict === null && this.offline && this.options.location) on = true;
    return this.flipped ? !on : on;
  }

  private badge(): Badge | null {
    if (!this.forecastView()) return null;
    if (this.verdict) return badgeFor(this.verdict, this.utcOffsetS);
    return this.offline ? OFFLINE_BADGE : null;
  }

  private note(): string {
    if (this.options.mode === "wallpaper" && !this.options.live) return "Ambient mode, no network";
    if (this.offline && this.kp.length === 0) return "Offline: ambient mode";
    if (this.verdict && this.verdict.level === "far") return "Too far from the pole for aurora";
    if (Date.now() < CLOCK_SET) return "Waiting for the clock";
    return "";
  }

  private nextFrame(delay: number): void {
    if (this.stopped) return;
    this.frameTimer = setTimeout(() => {
      this.frameTimer = undefined;
      void this.drawFrame().catch(report);
    }, delay);
  }

  private async drawFrame(): Promise<void> {
    const began = Date.now();
    try {
      const t = (began - this.started) / 1000;
      const palette = this.palette();
      const intensity = this.options.live ? intensityFromKp(this.liveKp()) : 0.6;
      const elements = front(t, palette, intensity, this.badge());
      const forecast = this.forecastView() && this.verdict !== null;
      elements.push(
        ...back({
          page: forecast ? "forecast" : "wallpaper",
          verdict: this.verdict,
          place: this.place,
          kp: this.kp,
          now: began,
          utcOffsetS: this.utcOffsetS,
          palette,
          note: this.note(),
          live: this.options.live,
        }),
      );
      const led = this.led;
      this.led = undefined;
      await this.screen.show(elements, led);
    } finally {
      // Whatever went wrong with this frame, the next one comes.
      const cost = Date.now() - began;
      this.frames++;
      this.frameCost += cost;
      if (this.frames === 25) {
        console.log(`${APP}: ${Math.round(this.frameCost / this.frames)} ms a frame`);
      }
      this.nextFrame(Math.max(10, FRAME_MS - cost));
    }
  }

  private async pollSettings(): Promise<void> {
    const values = await readSettings();
    if (this.stopped || values === null) return;
    const text = JSON.stringify(values);
    if (text === this.settingsText) return;
    const first = this.settingsText === "";
    const before = this.options;
    this.settingsText = text;
    this.options = readOptions(values);
    this.wheel = -1;
    this.flipped = false;
    if (first) return;
    const where = JSON.stringify(before.location) !== JSON.stringify(this.options.location);
    if (where || before.mode !== this.options.mode || before.live !== this.options.live) {
      if (where) this.place = null;
      this.cancelRefresh();
      this.failures = 0;
      await this.refresh();
    } else {
      this.rejudge();
    }
  }

  /** Reads what the mode needs: Kp for the wallpaper's mood, and the place and its clouds for a forecast. */
  private async refresh(): Promise<void> {
    if (this.stopped) return;
    const o = this.options;
    const wantsKp = o.mode !== "wallpaper" || o.live;
    const wantsSky = o.mode !== "wallpaper";
    try {
      if (wantsKp) {
        const slots = parseKp(await getJson(KP_URL));
        if (slots.length > 0) this.kp = slots;
      }
      if (wantsSky) {
        if (!this.place) {
          this.place = o.location ?? parseGeo(await getJson(GEO_URL));
          console.log(`${APP}: place from ${o.location ? "the settings" : "the IP address"}`);
        }
        const p = this.place;
        if (p) {
          const url =
            `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}` +
            "&hourly=cloud_cover&forecast_hours=36&timezone=auto&timeformat=unixtime";
          try {
            const c = parseClouds(await getJson(url));
            if (c) {
              this.clouds = c.hours;
              this.utcOffsetS = c.utcOffsetS;
            }
          } catch (err) {
            // A forecast without clouds is still a forecast.
            report(err);
          }
        }
      }
      this.offline = false;
      this.failures = 0;
    } catch (err) {
      report(err);
      this.offline = true;
      this.failures++;
    }
    this.rejudge();
    if (this.stopped) return;
    // After a failure: 1, 2, 4… minutes, up to the usual refresh.
    const wait = this.failures === 0 ? REFRESH_MS : Math.min(REFRESH_MS, MINUTE * Math.pow(2, this.failures - 1));
    if (wantsKp || wantsSky) {
      this.dataTimer = setTimeout(() => {
        this.dataTimer = undefined;
        void this.refresh().catch(report);
      }, wait);
    }
  }

  private cancelRefresh(): void {
    if (this.dataTimer !== undefined) clearTimeout(this.dataTimer);
    this.dataTimer = undefined;
  }

  private rejudge(): void {
    const now = Date.now();
    const o = this.options;
    if (o.mode === "wallpaper" || !this.place || this.kp.length === 0 || now < CLOCK_SET) {
      this.verdict = null;
      return;
    }
    this.verdict = judge({ now, place: this.place, kp: this.kp, clouds: this.clouds, cloudLimit: o.clouds });
    const v = this.verdict;
    if (v.level === "now" && o.alert && v.night && now >= this.alertedUntil) {
      // Once a night: the night's start is counted back from now, so it is not a stable key.
      this.alertedUntil = v.night.end;
      console.log(`${APP}: aurora visible now, Kp ${v.kpNow}`);
      void playStock(ALERT_SOUND).catch(report);
      this.led = ALERT_LED;
    }
  }
}

function main(): void {
  new App().start();
}

main();
