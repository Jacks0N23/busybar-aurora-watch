/**
 * The few BUSY Bar API calls the app makes, with plain `fetch`. One display request at a time, carrying only the
 * elements that changed since the last one: the BUSY Bar handles requests one by one.
 */
import manifest from "./appmeta/manifest.json";

export const APP = manifest.id;

const API = `http://${__BUSY_ADDR__}/api`;

/** A display element as the draw API takes it. `id` is the key the BUSY Bar replaces elements by. */
export type Element = { readonly id: string; readonly type: string } & Record<string, unknown>;

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

async function call(path: string, init: RequestInit): Promise<void> {
  const res = await fetch(`${API}${path}`, init);
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
}

/** The app's settings as the BUSY Bar keeps them (field id → value), or null when it does not answer. */
export async function readSettings(): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${API}/apps/settings?app_id=${encodeURIComponent(APP)}`);
    if (!res.ok) return null;
    const doc = (await res.json()) as { values?: unknown };
    return doc.values !== null && typeof doc.values === "object" ? (doc.values as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Plays one of the BUSY Bar's own sounds, such as `shared/calendar_event_starts.snd`. */
export function playStock(stockPath: string): Promise<void> {
  return call("/audio/play", json("POST", { application_name: APP, stock_path: stockPath }));
}

/**
 * Keeps both displays in step with the frame the app wants. `show()` resolves once that frame (or a newer one) is
 * on the BUSY Bar, so the animation waits for the bar instead of piling requests up.
 */
export class Screen {
  private sent = new Map<string, string>();
  private wanted: readonly Element[] = [];
  private led: string | undefined;
  private flushing: Promise<void> | null = null;
  private dirty = false;
  private closed = false;

  private readonly report: (err: unknown) => void;

  constructor(report: (err: unknown) => void) {
    this.report = report;
  }

  show(elements: readonly Element[], led?: string): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.wanted = elements;
    if (led) this.led = led;
    this.dirty = true;
    if (!this.flushing) {
      this.flushing = this.flush().then(
        () => {
          this.flushing = null;
        },
        (err) => {
          this.flushing = null;
          this.report(err);
        },
      );
    }
    return this.flushing;
  }

  /** Forget what was sent, so the next frame is drawn whole: after the BUSY Bar cleared the screen itself. */
  forget(): void {
    this.sent = new Map();
  }

  close(): void {
    this.closed = true;
  }

  private async flush(): Promise<void> {
    while (this.dirty && !this.closed) {
      this.dirty = false;
      const changed: Element[] = [];
      const next = new Map<string, string>();
      for (const element of this.wanted) {
        // The wallpaper changes every frame: comparing its text is cheaper than stringifying it twice.
        const text = element.type === "xpmbitmap" ? String(element.data) : JSON.stringify(element);
        next.set(element.id, text);
        if (this.sent.get(element.id) !== text) changed.push(element);
      }
      const gone: string[] = [];
      for (const id of this.sent.keys()) if (!next.has(id)) gone.push(id);
      const led = this.led;
      this.led = undefined;

      try {
        if (gone.length > 0) {
          await call("/display/draw", json("DELETE", { application_name: APP, element_ids: gone }));
        }
        if (changed.length > 0 || led) {
          const body: Record<string, unknown> = { application_name: APP, priority: 50, elements: changed };
          if (led) body.led_notification_color = led;
          await call("/display/draw", json("POST", body));
        }
        this.sent = next;
      } catch (err) {
        // Draw everything again next time: the BUSY Bar may have kept only part of it.
        this.sent = new Map();
        this.report(err);
      }
    }
  }
}
