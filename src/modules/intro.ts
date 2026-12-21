/* ============================================================
   The opening film.
   Plays once per tab session, muted (browsers only autoplay muted),
   then hands the stage to the deck with a cross-fade. Every path is
   fail-open: a blocked video, a slow download or a missing element
   must never leave the page dark.
   ============================================================ */
const SEEN_KEY = "ys-intro-seen";
const SRC = "./media/intro.mp4?v=20261221b";
const START_GUARD_MS = 2600; // no frame decoded by now → give up
const HARD_STOP_MS = 7600; // the clip is 3s; a stall must not trap us
const FADE_MS = 820;

function remembered(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function remember(): void {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* private mode: the film simply plays again next time */
  }
}

function shouldSkip(): boolean {
  if (remembered()) return true;
  /* a deep link asked for one screen: do not stand in its way */
  const screen = window.location.hash.replace(/^#/, "");
  if (screen && screen !== "index") return true;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  return Boolean(connection?.saveData || connection?.effectiveType?.endsWith("2g"));
}

export function initIntro(): Promise<void> {
  const html = document.documentElement;
  const root = document.querySelector<HTMLElement>("[data-intro]");
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => { resolveDone = resolve; });

  if (!root) {
    html.classList.remove("is-intro");
    resolveDone();
    return done;
  }

  const video = root.querySelector<HTMLVideoElement>("[data-intro-video]");
  const skipButton = root.querySelector<HTMLButtonElement>("[data-intro-skip]");
  const guarded: HTMLElement[] = [];
  const timers: number[] = [];
  let settled = false;
  let started = false;

  const stopTimers = (): void => {
    timers.forEach((id) => window.clearTimeout(id));
    timers.length = 0;
  };

  const handOver = (fade: number, mark: boolean): void => {
    if (mark) remember();
    html.classList.remove("is-intro");
    html.classList.add("is-intro-out");
    root.classList.add("is-done");
    root.setAttribute("aria-hidden", "true");
    guarded.forEach((node) => node.removeAttribute("inert"));
    document.removeEventListener("keydown", onKey);
    window.setTimeout(() => {
      root.remove(); /* release the decoder */
      html.classList.remove("is-intro-out");
      resolveDone();
    }, fade);
  };

  function onKey(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      finish(true);
    }
  }

  const finish = (byViewer: boolean): void => {
    if (settled) return;
    settled = true;
    stopTimers();
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.removeAttribute("poster");
      video.load(); /* drop the buffered stream */
    }
    handOver(started ? FADE_MS : 240, byViewer || started);
  };

  if (shouldSkip()) {
    settled = true;
    handOver(180, false);
    return done;
  }

  /* keep the deck out of the tab order while the curtain is down */
  for (const selector of ["header.head", "#main"]) {
    const node = document.querySelector<HTMLElement>(selector);
    if (node) {
      node.setAttribute("inert", "");
      guarded.push(node);
    }
  }

  root.addEventListener("click", () => finish(true));
  document.addEventListener("keydown", onKey);
  skipButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    finish(true);
  });

  if (!video) {
    handOver(180, false);
    return done;
  }

  /* 只上片源，不立刻起播：先把首帧淡淡推上来，再从头放，落印才看得全。 */
  const arm = (): void => {
    if (settled) return;
    video.muted = true;
    video.preload = "auto";
    video.src = SRC;
    video.load();
  };

  video.addEventListener("loadeddata", () => {
    if (settled) return;
    root.classList.add("is-armed");
    timers.push(window.setTimeout(() => {
      if (settled) return;
      const attempt = video.play();
      if (attempt) attempt.catch(() => finish(false));
    }, 430));
  }, { once: true });

  video.addEventListener("playing", () => {
    if (settled) return;
    started = true;
    root.classList.add("is-live");
    skipButton?.focus({ preventScroll: true });
  }, { once: true });
  video.addEventListener("ended", () => finish(false), { once: true });
  video.addEventListener("error", () => finish(false), { once: true });
  video.addEventListener("timeupdate", () => {
    const total = video.duration;
    if (!Number.isFinite(total) || total <= 0) return;
    root.style.setProperty("--p", String(Math.min(1, video.currentTime / total)));
  });

  /* 黑幕先落一拍，再让背景床慢慢亮起来（这一步就是「渐入」） */
  window.requestAnimationFrame(() => root.classList.add("is-awake"));
  /* two frames: let the black curtain paint before the first decode */
  window.requestAnimationFrame(() => window.requestAnimationFrame(arm));
  timers.push(window.setTimeout(() => { if (!started) finish(false); }, START_GUARD_MS));
  timers.push(window.setTimeout(() => finish(false), HARD_STOP_MS));

  return done;
}
