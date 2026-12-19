import { showToast } from "./toast";

const STORAGE_KEY = "ys-sound";
const SRC = "./media/bgm.mp3";

type Listener = (on: boolean) => void;

class Ambience {
  private el: HTMLAudioElement;
  private enabled = false;
  private pendingGesture = false;
  private fadeFrame = 0;
  private listeners = new Set<Listener>();
  private started = false;

  constructor() {
    this.el = new Audio();
    this.el.src = SRC;
    this.el.loop = true;
    this.el.preload = "metadata";
    this.el.volume = 0;
    this.el.addEventListener("error", () => {
      this.setEnabled(false);
      showToast("背景音乐加载失败，请检查网络");
    }, { once: true });
  }

  init(): void {
    const stored = readStore();
    if (stored) {
      this.enabled = true;
      this.pendingGesture = true;
      this.syncUI();
      const start = () => {
        this.pendingGesture = false;
        void this.play();
      };
      window.addEventListener("pointerdown", start, { once: true, passive: true });
      window.addEventListener("keydown", start, { once: true });
    }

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
  }

  toggle(): void {
    if (this.pendingGesture) {
      this.pendingGesture = false;
      this.setEnabled(true);
      void this.play();
      return;
    }
    if (this.enabled) {
      this.setEnabled(false);
      this.stop();
    } else {
      this.setEnabled(true);
      void this.play();
    }
  }

  onChange(fn: Listener): void {
    this.listeners.add(fn);
  }

  get isOn(): boolean { return this.enabled; }

  private async play(): Promise<void> {
    try {
      await this.el.play();
      this.started = true;
      this.fadeTo(0.3, 1800);
      this.syncSession("playing");
      showToast("《Shenyang》— Kevin MacLeod · CC BY 3.0");
    } catch {
      this.setEnabled(false);
      showToast("浏览器拦截了自动播放，点一下「听风」再试");
    }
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
          title: "Shenyang",
          artist: "Kevin MacLeod",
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
    document.querySelectorAll<HTMLButtonElement>("[data-sound]").forEach((btn) => {
      btn.classList.toggle("is-on", this.enabled);
      btn.setAttribute("aria-pressed", String(this.enabled));
      const label = btn.querySelector<HTMLElement>("[data-sound-label]");
      if (label) {
        const isMenu = btn.classList.contains("sound--menu");
        label.textContent = isMenu
          ? this.enabled ? "息声 · 关闭背景音乐" : "听风 · 开启背景音乐"
          : this.enabled ? "息声" : "听风";
      }
      btn.setAttribute("aria-label", this.enabled ? "关闭背景音乐《Shenyang》" : "播放背景音乐《Shenyang》");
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

function readStore(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === "on"; } catch { return false; }
}
function writeStore(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, "on");
    else localStorage.removeItem(STORAGE_KEY);
  } catch { /* private mode */ }
}

export const ambience = new Ambience();
