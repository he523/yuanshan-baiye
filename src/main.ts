import { initChrome } from "./modules/header";
import { initReveal, splitTitles } from "./modules/reveal";
import { initSnow } from "./modules/snow";
import { ambience } from "./modules/audio";
import { initTabs } from "./modules/tabs";
import { initWeekly } from "./modules/weekly";
import { initRoster } from "./modules/roster";
import { initGallery } from "./modules/gallery";
import { $, $$ } from "./modules/util";
import { showToast } from "./modules/toast";

splitTitles();
initReveal();
initChrome();
initTabs();
initWeekly();
initRoster();
initGallery();

const canvas = $<HTMLCanvasElement>("[data-snow]");
const stopSnow2D = canvas ? initSnow(canvas) : null;

function bootEffects(): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (connection?.saveData) return;
  if (connection?.effectiveType && connection.effectiveType.endsWith("2g")) return;
  import("./modules/fx")
    .then(({ initEffects }) => initEffects(stopSnow2D ?? undefined))
    .catch(() => {
      /* WebGL is optional: the 2D snow and CSS layers stay in place. */
    });
}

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

scheduleEffects();

const clock = $<HTMLElement>("[data-clock]");
if (clock) {
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        clock.classList.add("is-run");
        io.disconnect();
        break;
      }
    }
  }, { threshold: 0.4 });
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
