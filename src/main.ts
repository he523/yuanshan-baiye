import { initChrome } from "./modules/header";
import { initIntro } from "./modules/intro";
import { initDeck } from "./modules/deck";
import { splitTitles } from "./modules/reveal";
import { initSnow } from "./modules/snow";
import { ambience } from "./modules/audio";
import { initCredits } from "./modules/credits";
import { $, $$ } from "./modules/util";
import { showToast } from "./modules/toast";
import { loadScreenFonts } from "./modules/fonts";
import {
  applyFxPref,
  isCalm,
  readFxPref,
  writeFxPref,
  type FxPref,
} from "./modules/fx/pref";

splitTitles();
initChrome();
initCredits();

const snowCanvas = $<HTMLCanvasElement>("[data-snow]");
let fxPref: FxPref = readFxPref();
applyFxPref(fxPref);

let currentScreen = "index";

let stopSnow2D: (() => void) | null = null;
let snow3dActive = false;
let introDone = false;

function startSnow2D(): void {
  if (!introDone || stopSnow2D || snow3dActive || fxPref === "off" || !snowCanvas || currentScreen !== "index") return;
  stopSnow2D = initSnow(snowCanvas);
}

function pauseSnow2D(): void {
  stopSnow2D?.();
  stopSnow2D = null;
}

type FxController = {
  pause: () => void;
  resume: () => void;
  setCalm: (value: boolean) => void;
  setScreen: (id: string) => void;
};
let fxController: FxController | null = null;
let booting = false;
let booted = false;

function canRunEffects(): boolean {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (connection?.saveData) return false;
  if (connection?.effectiveType?.endsWith("2g")) return false;
  return true;
}

function bootEffects(): void {
  if (booting || booted || fxPref === "off" || !canRunEffects()) return;
  booting = true;
  import("./modules/fx")
    .then(({ initEffects }) => {
      const effects = initEffects({
        calm: isCalm(fxPref),
        screen: currentScreen,
        onSnow3d: () => {
          snow3dActive = true;
          pauseSnow2D();
        },
      });
      booted = true;
      fxController = effects;
      if (fxPref === "off") effects.pause();
      else effects.setScreen(currentScreen);
    })
    .catch(() => {
      /* WebGL is optional: the 2D snow and CSS layers stay in place. */
    })
    .finally(() => {
      booting = false;
    });
}

function syncFxSwitch(): void {
  const on = fxPref !== "off";
  document.documentElement.dataset.fx = fxPref;
  $$<HTMLButtonElement>("button[data-fx]").forEach((button) => {
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", String(on));
    const state = fxPref === "auto" ? "跟随系统" : fxPref === "on" ? "已开启" : "已关闭";
    button.setAttribute("aria-label", `动效：${state}（点击切换）`);
  });
}

$$<HTMLButtonElement>("button[data-fx]").forEach((button) => {
  button.addEventListener("click", () => {
    fxPref = fxPref === "auto" ? "on" : fxPref === "on" ? "off" : "auto";
    writeFxPref(fxPref);
    syncFxSwitch();
    if (fxPref === "off") {
      fxController?.pause();
      pauseSnow2D();
      showToast("动效已关闭，只留月色");
      return;
    }
    startSnow2D();
    bootEffects();
    fxController?.setCalm(isCalm(fxPref));
    fxController?.resume();
    fxController?.setScreen(currentScreen);
    if (fxPref === "auto") showToast(isCalm(fxPref) ? "动效跟随系统 · 静缓模式" : "动效跟随系统");
    else showToast(isCalm(fxPref) ? "动效已开启 · 静缓模式" : "动效已开启");
  });
});

/* the screen turn: effects freeze under the cover, then hand over on reveal */
function onTurnStart(): void {
  pauseSnow2D();
  fxController?.pause();
}

/* ---- deferred panels -----------------------------------------------------
   The six screens share one viewport, so an <img loading="lazy"> inside a
   hidden screen is still "in view" and the browser fetches it anyway. Each
   screen's art and its module are therefore pulled in on the commit that
   shows it — while the turn is still covered. */
type DeferredPanel = { selector: string; load: () => Promise<() => void>; done: boolean };
const panels: DeferredPanel[] = [
  { selector: "[data-tabs]", load: () => import("./modules/tabs").then((m) => m.initTabs), done: false },
  { selector: "[data-weekly]", load: () => import("./modules/weekly").then((m) => m.initWeekly), done: false },
  /* 人数单独走一条轻量 GET，不把整册拖进首页；名册模块只由名册页/影集页加载。
     首页的标题数字不在首屏绘制路径上：等浏览器空闲再连库，别和 hero 图抢连接。 */
  {
    selector: "[data-member-count]",
    load: () =>
      new Promise<() => void>((resolve) => {
        const start = (): void => {
          import("./modules/members/count")
            .then((m) => m.initMemberCount)
            .then(resolve)
            .catch(() => resolve(() => undefined));
        };
        const idle = window.requestIdleCallback as
          | ((callback: () => void, options?: { timeout: number }) => number)
          | undefined;
        if (idle) idle(start, { timeout: 2200 });
        else window.setTimeout(start, 900);
      }),
    done: false,
  },
  { selector: "[data-roster], [data-gallery]", load: () => import("./modules/roster").then((m) => m.initRoster), done: false },
  { selector: "[data-gallery]", load: () => import("./modules/gallery").then((m) => m.initGallery), done: false },
  { selector: "[data-accordion]", load: () => import("./modules/accordion").then((m) => m.initAccordion), done: false },
];

function hydrateImages(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>("img[data-src], img[data-srcset]").forEach((img) => {
    img.removeAttribute("loading");
    const srcset = img.dataset.srcset;
    const src = img.dataset.src;
    if (srcset) {
      img.srcset = srcset;
      img.removeAttribute("data-srcset");
    }
    if (src) {
      img.src = src;
      img.removeAttribute("data-src");
    }
  });
}

function runDeferred(id: string): void {
  const screen = document.getElementById(id);
  if (!screen) return;
  hydrateImages(screen);
  for (const panel of panels) {
    if (panel.done || !screen.querySelector(panel.selector)) continue;
    panel.done = true;
    panel.load()
      .then((init) => init())
      .catch(() => {
        panel.done = false;
      });
  }
}
function onScreenCommit(id: string): void {
  currentScreen = id;
  loadScreenFonts(id);
  runDeferred(id);
}

function onScreenReveal(id: string): void {
  currentScreen = id;
  if (fxPref === "off") {
    pauseSnow2D();
    fxController?.pause();
    return;
  }
  runDeferred(id);
  if (id === "index") startSnow2D();
  else pauseSnow2D();
  fxController?.setScreen(id);
  if (fxController) fxController.resume();
}

initDeck({ onChange: onScreenCommit, onTurnStart, onReveal: onScreenReveal });
loadScreenFonts(currentScreen);
runDeferred(currentScreen);
syncFxSwitch();

/* The film owns the first seconds: snow and WebGL wake up after it, so
   nothing burns frames behind the curtain. The deck itself already booted
   underneath — deep links and the hero images are ready when it lifts. */
void initIntro().then(() => {
  introDone = true;
  if (currentScreen === "index") startSnow2D();
  scheduleEffects();
});

function scheduleEffects(): void {
  const begin = () => {
    const requestIdle = window.requestIdleCallback as
      | ((callback: () => void, options?: { timeout: number }) => number)
      | undefined;
    if (requestIdle) requestIdle(bootEffects, { timeout: 1800 });
    else window.setTimeout(bootEffects, 700);
  };
  // Start independently of the load event: a slow image or audio request
  // must not keep the hero empty.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => window.setTimeout(begin, 350), { once: true });
  } else {
    window.setTimeout(begin, 350);
  }
}

/* The war timeline fills in the first time its panel is visible. */
const clock = $<HTMLElement>("[data-clock]");
if (clock) {
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio > 0.35) {
        clock.classList.add("is-run");
        io.disconnect();
        break;
      }
    }
  }, { threshold: [0.35, 0.6] });
  io.observe(clock);
}

ambience.init();

function legacyCopy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

async function copyText(text: string): Promise<boolean> {
  // execCommand runs inside the click gesture and never triggers a permission prompt.
  if (legacyCopy(text)) return true;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* clipboard API refused: report failure to the caller */
  }
  return false;
}

$$<HTMLButtonElement>("[data-copy]").forEach((button) => {
  button.addEventListener("click", async () => {
    const text = button.dataset.copy ?? button.textContent?.trim() ?? "";
    const hint = button.querySelector<HTMLElement>("[data-copy-hint]");
    const ok = await copyText(text);
    if (!ok) {
      showToast("复制失败，请手动选中「" + text + "」");
      return;
    }
    showToast("「" + text + "」已复制");
    if (!hint) return;
    const previous = hint.textContent ?? "";
    hint.textContent = "已复制";
    window.setTimeout(() => { hint.textContent = previous; }, 1800);
  });
});
