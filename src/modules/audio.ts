import { showToast } from "./toast";

const STORAGE_KEY = "ys-sound";
const SRC = "./media/bgm.mp3";

const TRACK = {
  title: "不管正派反派吃个年夜饭先",
  artist: "小鷹",
};

const VOLUME = 0.42;
const FADE_IN = 2400;

type Listener = (on: boolean) => void;

class Ambience {
  private el: HTMLAudioElement;
  private enabled = true;
  private fadeFrame = 0;
  private listeners = new Set<Listener>();
  private started = false;
  private errored = false;
  private hintShown = false;
  private announced = false;
  private unarmed = false;
  private src = "";

  constructor() {
    this.el = new Audio();
    this.el.loop = true;
    this.el.preload = "none";
    this.el.volume = 0;
    this.el.addEventListener("error", () => {
      this.errored = true;
      this.setEnabled(false);
      this.stop();
      showToast("背景音乐加载失败，请检查网络后重试");
    });
  }

  init(): void {
    const stored = readStore();
    this.enabled = stored !== "off";
    this.syncUI();

    document.querySelectorAll<HTMLButtonElement>("[data-sound]").forEach((btn) => {
      btn.addEventListener("click", () => this.toggle());
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.el.pause();
      } else if (this.enabled && this.started) {
        void this.el.play().catch(() => undefined);
      }
    });

    this.onChange(() => this.syncUI());

    if (!this.enabled) return;
    const policy = autoplayPolicy();
    if (policy === "disallowed" || policy === "allowed-muted") {
      // The browser will refuse, or only allow a muted start: do not pull
      // the whole track over the wire for a sound nobody hears.
      this.armGesture();
      return;
    }
    // "allowed", or an engine without the policy query: try, but never in
    // the way of the first paint.
    window.setTimeout(() => {
      if (this.enabled && !this.started) void this.autostart();
    }, policy === "allowed" ? 0 : 900);
  }

  /** 进站即播放：先试有声播放，被拦截就静音起步、等第一次交互再放开。 */
  private async autostart(): Promise<void> {
    await this.ensureSrc();
    try {
      await this.el.play();
      if (!this.enabled) {
        this.el.pause();
        return;
      }
      this.started = true;
      this.fadeTo(VOLUME, FADE_IN);
      this.syncSession("playing");
      this.announce();
      return;
    } catch {
      /* 常见：NotAllowedError —— 自动播放被拦 */
    }
    this.el.muted = true;
    try {
      await this.el.play();
      this.started = true;
      this.syncSession("playing");
    } catch {
      /* 连静音都不行：只能等用户点 */
    }
    this.armGesture();
  }

  private armGesture(): void {
    if (this.unarmed) return;
    this.unarmed = true;
    const go = () => {
      this.disarm();
      void this.resume();
    };
    window.addEventListener("pointerdown", go, true);
    window.addEventListener("keydown", go, true);
    window.addEventListener("touchend", go, true);
    if (!this.hintShown) {
      this.hintShown = true;
      showToast(`轻触页面，一起听《${TRACK.title}》`, 4200);
    }
  }

  private disarm(): void {
    this.unarmed = false;
    this.syncUI();
  }

  private async resume(): Promise<void> {
    if (!this.enabled) return;
    await this.ensureSrc();
    try {
      if (this.el.muted) {
        this.el.muted = false;
        await this.el.play().catch(() => undefined);
        this.fadeTo(VOLUME, FADE_IN);
        this.announce();
      } else if (this.el.paused) {
        await this.el.play();
        this.fadeTo(VOLUME, 900);
      }
      this.started = true;
      this.syncSession("playing");
      this.syncUI();
    } catch { /* 交给下一次交互 */ }
  }

  toggle(): void {
    if (!this.enabled) {
      this.setEnabled(true);
      void this.play();
      return;
    }
    if (this.el.muted || this.el.paused) {
      this.el.muted = false;
      void this.resume();
      return;
    }
    this.setEnabled(false);
    this.stop();
  }

  onChange(fn: Listener): void {
    this.listeners.add(fn);
  }

  get isOn(): boolean { return this.enabled; }

  private async play(): Promise<void> {
    await this.ensureSrc();
    this.errored = false;
    this.el.muted = false;
    try {
      await this.el.play();
      if (!this.enabled) {
        this.el.pause();
        return;
      }
      this.started = true;
      this.fadeTo(VOLUME, FADE_IN);
      this.syncSession("playing");
      this.announce();
    } catch (err) {
      if (this.errored) return;
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError") this.armGesture();
      else {
        this.setEnabled(false);
        showToast("背景音乐暂时无法播放");
      }
    }
  }

  private announce(): void {
    if (this.announced) return;
    this.announced = true;
    showToast(`《${TRACK.title}》— ${TRACK.artist}`, 3600);
  }

  private async ensureSrc(): Promise<void> {
    if (this.el.getAttribute("src")) return;
    this.errored = false;
    if (!this.src) this.src = await resolveSrc();
    this.el.src = this.src;
    this.el.load();
  }

  private stop(): void {
    this.fadeTo(0, 700);
    this.syncSession("paused");
    window.setTimeout(() => {
      if (!this.enabled) this.el.pause();
    }, 760);
  }

  private syncSession(state: MediaSessionPlaybackState): void {
    if (!("mediaSession" in navigator)) return;
    try {
      if (state === "playing") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: TRACK.title,
          artist: TRACK.artist,
          album: "远山 · 山中有声",
        });
      }
      navigator.mediaSession.playbackState = state;
    } catch { /* unsupported */ }
  }

  private setEnabled(next: boolean): void {
    this.enabled = next;
    writeStore(next);
    this.listeners.forEach((fn) => fn(next));
    this.syncUI();
  }

  private syncUI(): void {
    const live = this.enabled;
    document.querySelectorAll<HTMLButtonElement>("[data-sound]").forEach((btn) => {
      btn.classList.toggle("is-on", live);
      btn.setAttribute("aria-pressed", String(live));
      const label = btn.querySelector<HTMLElement>("[data-sound-label]");
      if (label) {
        const isMenu = btn.classList.contains("sound--menu");
        label.textContent = isMenu
          ? live ? "息声 · 关闭背景音乐" : "听风 · 开启背景音乐"
          : live ? "息声" : "听风";
      }
      btn.setAttribute("aria-label", live ? `关闭背景音乐《${TRACK.title}》` : `播放背景音乐《${TRACK.title}》`);
    });
  }

  private fadeTo(target: number, duration: number): void {
    cancelAnimationFrame(this.fadeFrame);
    const start = this.el.volume;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      this.el.volume = Math.max(0, Math.min(1, start + (target - start) * eased));
      if (p < 1) this.fadeFrame = requestAnimationFrame(step);
    };
    this.fadeFrame = requestAnimationFrame(step);
  }
}

/** Chrome 的媒体自动播放策略：allowed / allowed-muted / disallowed。 */
function autoplayPolicy(): string {
  const nav = navigator as unknown as { getAutoplayPolicy?: (type: string) => string };
  try {
    return nav.getAutoplayPolicy?.("mediaelement") ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** 允许在 public/config.json 里用 "bgm" 指到任意音频地址，改地址不用重新构建。 */
async function resolveSrc(): Promise<string> {
  try {
    const res = await fetch(new URL("config.json", document.baseURI).href, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { bgm?: unknown };
      const url = String(json.bgm ?? "").trim();
      if (url) return new URL(url, document.baseURI).href;
    }
  } catch { /* 没配就用本地文件 */ }
  return new URL(SRC, document.baseURI).href;
}

function readStore(): string | null {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}
function writeStore(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch { /* private mode */ }
}

export const ambience = new Ambience();