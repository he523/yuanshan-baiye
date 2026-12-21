import { loadSiteConfig } from "./config";

const STORAGE_KEY = "ys-sound";
const VOLUME_KEY = "ys-volume";
// v 取源文件 SHA-256 前 8 位；换曲时必须同步更新，避免浏览器缓存继续播放旧文件。
const SRC = "./media/bgm.mp3?v=a7d7205e";

const TRACK = {
  titleFull: "不管正派反派，吃个年夜饭先！！",
  artist: "小鷹",
  album: "远山 · 山中有声",
} as const;

const DEFAULT_VOLUME = 0.42;
const FADE_IN = 2400;
const FADE_OUT = 700;
const RESUME_FADE = 900;
/** 首屏静态资源落定后再等一小会儿，别和 hero 大图抢带宽。 */
const AUTOPLAY_DELAY = 400;
/** requestIdleCallback 迟迟不空闲时的兜底。 */
const AUTOPLAY_IDLE_TIMEOUT = 4000;

type Playback = "idle" | "starting" | "playing" | "muted" | "blocked" | "error";

type NetworkHint = { saveData?: boolean; effectiveType?: string };

/** 省流模式、2G/3G 网络下不自动拉整首歌（按钮仍然可点，由访客自己决定）。 */
function canAutoplay(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkHint }).connection;
  if (!connection) return true;
  if (connection.saveData) return false;
  const type = connection.effectiveType ?? "";
  return type !== "slow-2g" && type !== "2g" && type !== "3g";
}

type AutoplayPolicy = "allowed" | "allowed-muted" | "disallowed";

/** 支持该查询的浏览器会给出策略；不支持的返回 null，继续用「先试有声、失败静音」的策略。 */
function autoplayPolicy(): AutoplayPolicy | null {
  const nav = navigator as Navigator & { getAutoplayPolicy?: (type: string) => AutoplayPolicy };
  try {
    return nav.getAutoplayPolicy?.("mediaelement") ?? null;
  } catch {
    return null;
  }
}

class Ambience {
  private el: HTMLAudioElement;
  private enabled = true;
  private playback: Playback = "idle";
  private volume = DEFAULT_VOLUME;
  private src = "";
  private srcPromise: Promise<string> | null = null;

  private fadeFrame = 0;
  private fadeToken = 0;
  private startTimer = 0;
  private pauseTimer = 0;
  private gestureAbort: AbortController | null = null;
  private gestureArmed = false;

  private cueDismissed = false;
  private pausedByHidden = false;
  private pausedByPagehide = false;

  constructor() {
    this.el = new Audio();
    this.el.loop = true;
    this.el.preload = "none";
    this.el.muted = true;
    this.el.volume = 0;
    this.el.hidden = true;
    this.el.setAttribute("playsinline", "");
    this.el.setAttribute("aria-hidden", "true");
    this.el.addEventListener("error", () => {
      if (!this.el.getAttribute("src")) return;
      this.fail();
    });
    this.el.addEventListener("ended", () => {
      // 少数浏览器在流式加载收尾时会漏掉 loop，这里补一次。
      if (!this.enabled) return;
      this.el.currentTime = 0;
      void this.el.play().catch(() => undefined);
    });
  }

  init(): void {
    if (document.body && !this.el.isConnected) document.body.appendChild(this.el);
    this.enabled = readStore() !== "off";
    this.volume = readVolume();
    this.bindControls();
    this.bindLifecycle();
    this.setupMediaSession();
    this.syncUI();
    if (!this.enabled) return;
    /* 先把配置与 src 备好（preload=none，不拉音频字节），并把首次手势监听
       提前挂上：用户跳过开场、点导航都算激活，不能被后面的 idle 自动播放错过。 */
    void this.ensureSrc().catch(() => undefined);
    if (canAutoplay()) this.armGesture();
    this.scheduleAutoplay();
  }

  private bindControls(): void {
    document.querySelectorAll<HTMLButtonElement>("button[data-sound]").forEach((btn) => {
      btn.addEventListener("click", () => this.toggle());
    });
    document.querySelectorAll<HTMLElement>("[data-sound-unlock]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.cueDismissed = false;
        void this.unlock();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-sound-cue-close]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.cueDismissed = true;
        this.syncUI();
      });
    });
    document.querySelectorAll<HTMLInputElement>("[data-volume]").forEach((input) => {
      input.value = String(Math.round(this.volume * 100));
      input.addEventListener("input", () => {
        this.applyVolume(Number(input.value) / 100, false);
        if (this.enabled && (this.playback === "muted" || this.playback === "blocked")) void this.unlock();
      });
      input.addEventListener("change", () => this.applyVolume(this.volume, true));
    });
  }

  private bindLifecycle(): void {
    document.addEventListener("visibilitychange", () => this.onVisibility());
    window.addEventListener("pagehide", () => {
      if (!this.enabled) return;
      this.pausedByPagehide = true;
      if (!this.el.paused) this.el.pause();
      this.syncSession("paused");
    });
    window.addEventListener("pageshow", (event) => {
      if (!event.persisted || !this.enabled || !this.pausedByPagehide) return;
      this.pausedByPagehide = false;
      this.pausedByHidden = false;
      void this.startPlayback(true);
    });
  }

  /**
   * 音乐是 4.4MB 的整首歌，不能跟首屏图抢带宽：
   * 先等 load，再等浏览器空闲，才真正开始拉流。
   */
  private scheduleAutoplay(): void {
    if (!canAutoplay()) return;
    const begin = (): void => {
      const start = (): void => {
        window.clearTimeout(this.startTimer);
        this.startTimer = window.setTimeout(() => {
          void this.autoplay();
        }, AUTOPLAY_DELAY);
      };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(start, { timeout: AUTOPLAY_IDLE_TIMEOUT });
        return;
      }
      start();
    };
    if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });
  }

  private async autoplay(): Promise<void> {
    if (!this.enabled) return;
    if (this.playback !== "idle" && this.playback !== "error") return;
    if (document.visibilityState === "hidden") return;
    await this.startPlayback(false);
  }

  private async startPlayback(resume: boolean, gesture = false): Promise<void> {
    if (!this.enabled || this.playback === "starting") return;
    const retry = this.playback === "error" || Boolean(this.el.error);
    this.setPlayback("starting");
    /* 手势触发时 src 已在 init() 备好；不要再 await 配置请求，否则 play() 会晚于
       瞬时用户激活，Safari 等浏览器仍会按自动播放拦截。 */
    if (!this.el.getAttribute("src")) await this.ensureSrc();
    if (!this.enabled) {
      this.setPlayback("idle");
      return;
    }
    if (retry) this.el.load();
    this.el.preload = "auto";
    const policy = autoplayPolicy();
    /* Chrome 明确告知只能静音自动播放时，直接以 muted 起播，避免先吃一次
       NotAllowedError 再回退；没有该 API 的浏览器仍先试有声，失败再静音。 */
    const mutedFirst = !gesture && policy !== null && policy !== "allowed";
    this.el.muted = mutedFirst;
    this.el.volume = 0;
    try {
      await this.el.play();
      if (!this.enabled) {
        this.el.pause();
        this.setPlayback("idle");
        return;
      }
      if (mutedFirst) {
        this.setPlayback("muted");
        this.syncSession("playing");
        this.armGesture();
        this.syncUI();
      } else {
        this.markAudible(resume);
      }
      return;
    } catch (error) {
      if (!this.enabled) {
        this.setPlayback("idle");
        return;
      }
      if (isAbort(error)) {
        this.setPlayback("idle");
        return;
      }
    }

    /* mutedFirst 时静音起播都失败，说明浏览器连静音自动播放也不允许；
       不再做第二次尝试，直接提示手势。 */
    if (mutedFirst) {
      if (this.el.error) this.fail();
      else this.block();
      return;
    }

    // 有声播放被拦：先静音把曲目跑起来，等第一次手势再开声。
    this.el.muted = true;
    this.el.volume = 0;
    try {
      await this.el.play();
      if (!this.enabled) {
        this.el.pause();
        this.setPlayback("idle");
        return;
      }
      this.setPlayback("muted");
      this.syncSession("playing");
      this.armGesture();
      this.syncUI();
    } catch (error) {
      if (!this.enabled) {
        this.setPlayback("idle");
        return;
      }
      if (isAbort(error)) {
        this.setPlayback("idle");
        return;
      }
      if (this.el.error) this.fail();
      else this.block();
    }
  }

  private markAudible(resume: boolean): void {
    this.el.muted = false;
    this.setPlayback("playing");
    this.fadeTo(this.volume, resume ? RESUME_FADE : FADE_IN);
    this.syncSession("playing");
    this.cueDismissed = false;
    this.disarmGesture();
    this.syncUI();
  }

  private async unlock(): Promise<void> {
    if (!this.enabled) return;
    this.cueDismissed = false;
    if (this.playback === "muted" && !this.el.paused) {
      this.el.muted = false;
      this.el.volume = 0;
      this.setPlayback("playing");
      this.syncSession("playing");
      this.fadeTo(this.volume, RESUME_FADE);
      this.disarmGesture();
      this.syncUI();
      return;
    }
    await this.startPlayback(true, true);
  }

  private toggle(): void {
    if (!this.enabled) {
      this.setEnabled(true);
      this.cueDismissed = false;
      void this.startPlayback(true, true);
      return;
    }
    if (this.playback === "starting") {
      this.setEnabled(false);
      return;
    }
    if (this.playback === "muted" || this.playback === "blocked" || this.playback === "error" || this.el.paused) {
      this.cueDismissed = false;
      void this.unlock();
      return;
    }
    this.setEnabled(false);
  }

  private setEnabled(next: boolean): void {
    if (this.enabled === next) {
      this.syncUI();
      return;
    }
    this.enabled = next;
    writeStore(next);
    if (!next) {
      this.pausedByHidden = false;
      this.pausedByPagehide = false;
      this.disarmGesture();
      this.setPlayback("idle");
      this.syncSession("paused");
      this.pauseWithFade();
    } else {
      this.cueDismissed = false;
    }
    this.syncUI();
  }

  private pauseWithFade(): void {
    this.fadeTo(0, FADE_OUT);
    window.clearTimeout(this.pauseTimer);
    this.pauseTimer = window.setTimeout(() => {
      if (this.enabled) return;
      this.el.pause();
      this.el.volume = 0;
      this.syncUI();
    }, FADE_OUT + 80);
  }

  private applyVolume(next: number, persist: boolean): void {
    this.volume = clamp01(next);
    if (!this.enabled) {
      // 关闭过程中还在淡出：不要打断它，只记下下次播放要用的音量。
      if (persist) writeVolume(this.volume);
      this.syncVolumeUI();
      return;
    }
    window.cancelAnimationFrame(this.fadeFrame);
    this.fadeToken += 1;
    if (!this.el.paused && this.playback === "playing") {
      this.el.muted = false;
      this.el.volume = this.volume;
    }
    if (persist) writeVolume(this.volume);
    this.syncVolumeUI();
  }

  private onVisibility(): void {
    if (document.visibilityState === "hidden") {
      if (!this.enabled) return;
      if (this.playback === "idle" || this.playback === "error") return;
      this.pausedByHidden = true;
      if (!this.el.paused) this.el.pause();
      this.syncSession("paused");
      return;
    }
    if (!this.enabled) return;
    const retryIdle = this.el.paused && (this.playback === "idle" || this.playback === "blocked");
    if (!this.pausedByHidden && !retryIdle) return;
    this.pausedByHidden = false;
    if (this.el.paused) void this.startPlayback(true);
  }

  private block(): void {
    this.setPlayback("blocked");
    this.syncSession("paused");
    this.armGesture();
    this.syncUI();
  }

  private fail(): void {
    if (!this.enabled) return;
    this.setPlayback("error");
    this.syncSession("paused");
    this.armGesture();
    this.syncUI();
  }

  private armGesture(): void {
    if (this.gestureArmed || !this.enabled) return;
    this.gestureArmed = true;
    const abort = new AbortController();
    this.gestureAbort = abort;
    const opts: AddEventListenerOptions = { capture: true, passive: true, signal: abort.signal };
    const go = (event: Event): void => {
      const target = event.target;
      if (target instanceof Element && target.closest("button[data-sound], [data-sound-cue], [data-volume]")) return;
      /* 不在手势入口立刻解绑：startPlayback 可能因上一次尝试正处于 starting
         而直接返回，解绑会让这次用户激活白白丢掉。成功/静音/关闭路径会自行解绑。 */
      void this.unlock();
    };
    window.addEventListener("pointerdown", go, opts);
    window.addEventListener("keydown", go, opts);
    window.addEventListener("touchend", go, opts);
  }

  private disarmGesture(): void {
    this.gestureArmed = false;
    this.gestureAbort?.abort();
    this.gestureAbort = null;
  }

  private fadeTo(target: number, duration: number): void {
    window.cancelAnimationFrame(this.fadeFrame);
    const token = ++this.fadeToken;
    const start = this.el.volume;
    const end = clamp01(target);
    if (Math.abs(end - start) < 0.002 || duration <= 0) {
      this.el.volume = end;
      return;
    }
    const t0 = performance.now();
    const step = (now: number): void => {
      if (token !== this.fadeToken) return;
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      this.el.volume = clamp01(start + (end - start) * eased);
      if (p < 1) this.fadeFrame = requestAnimationFrame(step);
    };
    this.fadeFrame = requestAnimationFrame(step);
  }

  private async ensureSrc(): Promise<void> {
    if (!this.srcPromise) this.srcPromise = resolveSrc();
    const src = await this.srcPromise;
    if (this.src === src && this.el.getAttribute("src")) return;
    this.src = src;
    this.el.src = src;
    this.el.load();
  }


  private setPlayback(next: Playback): void {
    if (this.playback === next) return;
    this.playback = next;
    this.syncUI();
  }

  private syncUI(): void {
    const state = this.playback;
    const audible = this.enabled && state === "playing";
    document.querySelectorAll<HTMLButtonElement>("button[data-sound]").forEach((btn) => {
      btn.classList.toggle("is-on", audible);
      btn.classList.toggle("is-muted", this.enabled && (state === "muted" || state === "blocked"));
      btn.classList.toggle("is-loading", this.enabled && state === "starting");
      btn.classList.toggle("is-error", this.enabled && state === "error");
      btn.classList.toggle("is-off", !this.enabled);
      btn.setAttribute("aria-pressed", String(audible));
      const label = btn.querySelector<HTMLElement>("[data-sound-label]");
      if (label) label.textContent = labelFor(this.enabled, state);
      const hint = hintFor(this.enabled, state);
      btn.setAttribute("aria-label", hint);
      btn.title = hint;
    });
    this.syncCue();
    this.syncVolumeUI();
    document.documentElement.dataset.soundState = this.enabled ? state : "off";
  }

  private syncCue(): void {
    const cue = document.querySelector<HTMLElement>("[data-sound-cue]");
    if (!cue) return;
    const state = this.playback;
    const show = this.enabled && !this.cueDismissed && (state === "muted" || state === "blocked" || state === "error");
    const shouldHide = !show;
    if (cue.hidden !== shouldHide) cue.hidden = shouldHide;
    if (!show) return;
    cue.dataset.state = state;
    const copy =
      state === "muted"
        ? "浏览器只允许静音播放 · 点此开启声音"
        : state === "blocked"
          ? "浏览器拦下了自动播放 · 点此播放"
          : "背景音乐加载失败 · 点此重试";
    const text = cue.querySelector<HTMLElement>("[data-sound-cue-text]");
    if (text && text.textContent !== copy) text.textContent = copy;
    cue.querySelector<HTMLElement>("[data-sound-unlock]")?.setAttribute("aria-label", copy);
  }

  private syncVolumeUI(): void {
    const value = String(Math.round(this.volume * 100));
    document.querySelectorAll<HTMLInputElement>("[data-volume]").forEach((input) => {
      if (document.activeElement !== input) input.value = value;
      const out = input.closest("[data-soundbox]")?.querySelector<HTMLElement>("[data-volume-out]");
      if (out) out.textContent = value;
    });
  }

  private setupMediaSession(): void {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        if (!this.enabled) this.setEnabled(true);
        this.cueDismissed = false;
        void this.startPlayback(true, true);
      });
      navigator.mediaSession.setActionHandler("pause", () => this.setEnabled(false));
      navigator.mediaSession.setActionHandler("stop", () => this.setEnabled(false));
    } catch {
      // 部分浏览器只暴露部分 action。
    }
  }

  private syncSession(state: MediaSessionPlaybackState): void {
    if (!("mediaSession" in navigator)) return;
    try {
      if (state === "playing") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: TRACK.titleFull,
          artist: TRACK.artist,
          album: TRACK.album,
          artwork: [
            { src: new URL("./media/seal.png", document.baseURI).href, sizes: "128x128", type: "image/png" },
            { src: new URL("./media/og.jpg", document.baseURI).href, sizes: "1200x630", type: "image/jpeg" },
          ],
        });
      }
      navigator.mediaSession.playbackState = state;
    } catch {
      // Media Session 不可用时静默降级。
    }
  }
}

function labelFor(enabled: boolean, state: Playback): string {
  if (!enabled) return "听风";
  if (state === "playing") return "息声";
  if (state === "starting") return "调弦";
  if (state === "error") return "重试";
  if (state === "muted" || state === "blocked") return "启声";
  return "听风";
}

function hintFor(enabled: boolean, state: Playback): string {
  if (!enabled) return `播放背景音乐《${TRACK.titleFull}》`;
  if (state === "playing") return `关闭背景音乐《${TRACK.titleFull}》`;
  if (state === "muted") return "背景音乐已静音播放，点击开启声音";
  if (state === "blocked") return "浏览器拦下了自动播放，点击播放";
  if (state === "starting") return "正在加载背景音乐";
  if (state === "error") return "背景音乐加载失败，点击重试";
  return `播放背景音乐《${TRACK.titleFull}》`;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function resolveSrc(): Promise<string> {
  const config = await loadSiteConfig();
  if (config.bgm) return new URL(config.bgm, document.baseURI).href;
  return new URL(SRC, document.baseURI).href;
}

function readStore(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStore(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // 隐私模式下不持久化。
  }
}

function readVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const value = Number(raw);
    if (!Number.isFinite(value)) return DEFAULT_VOLUME;
    return clamp01(value > 1 ? value / 100 : value);
  } catch {
    return DEFAULT_VOLUME;
  }
}

function writeVolume(value: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(Math.round(value * 100)));
  } catch {
    // 隐私模式下不持久化。
  }
}

export const ambience = new Ambience();
