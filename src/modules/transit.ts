import { $, $$, clamp, prefersReducedMotion } from "./util";

/** A chapter-sized stop on the page, used as a turn target. */
type Page = {
  el: HTMLElement;
  idx: string;
  name: string;
  line: string;
  en: string;
  ghost: string;
};

const HERO: Omit<Page, "el"> = {
  idx: "序",
  name: "远山",
  line: "青山在远 · 行者将至",
  en: "PROLOGUE",
  ghost: "远",
};

const LAKE: Omit<Page, "el"> = {
  idx: "引",
  name: "湖上引",
  line: "雾里认人，刀光与名字",
  en: "INTERLUDE",
  ghost: "湖",
};

const WHEEL_GAP = 44;
const DOWN_EDGE = 0.26;
const COOLDOWN = 420;

function firstGlyph(text: string): string {
  const glyph = Array.from(text).find((ch) => ch.trim().length > 0);
  return glyph ?? "山";
}

function collectPages(): Page[] {
  return $$<HTMLElement>("section[id]").map((el) => {
    if (el.id === "hero") return { el, ...HERO };
    if (el.classList.contains("band--lake")) return { el, ...LAKE };

    const idxNode = el.querySelector<HTMLElement>(".chapter__idx");
    const idx = (idxNode?.childNodes[0]?.textContent ?? "").trim() || "卷";
    const title = el.querySelector<HTMLElement>(".chapter__title")?.textContent?.trim() ?? "";
    const side = el.querySelector<HTMLElement>(".chapter__side")?.textContent?.trim() ?? "";
    const nav = document.querySelector<HTMLAnchorElement>(`.nav a[href="#${el.id}"]`);
    let navLabel = "";
    if (nav) {
      const clone = nav.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("i, em").forEach((node) => node.remove());
      navLabel = clone.textContent?.trim() ?? "";
    }
    const name = navLabel || title || "远山";
    const en = el.querySelector<HTMLElement>(".chapter__en")?.textContent?.trim() ?? "";
    return { el, idx, name, line: side || title, en, ghost: firstGlyph(name) };
  });
}

function pageTop(el: HTMLElement): number {
  return Math.round(el.getBoundingClientRect().top + window.scrollY);
}

export function initTransit(): void {
  const overlay = $<HTMLElement>("[data-tide]");
  if (!overlay) return;

  const sheet = $<HTMLElement>(".tide__sheet", overlay);
  const idxOut = $<HTMLElement>("[data-tide-idx]", overlay);
  const nameOut = $<HTMLElement>("[data-tide-name]", overlay);
  const lineOut = $<HTMLElement>("[data-tide-line]", overlay);
  const enOut = $<HTMLElement>("[data-tide-en]", overlay);
  const ghostOut = $<HTMLElement>("[data-tide-ghost]", overlay);
  const pages = collectPages();

  if (!sheet || !idxOut || !nameOut || !lineOut || !enOut || !ghostOut || pages.length < 2) return;

  let locked = false;
  let cooldownUntil = 0;
  let wheelAcc = 0;
  let wheelAt = 0;
  let scrollRaf = 0;

  const effectsOff = (): boolean => document.documentElement.dataset.fx === "off";

  /* ---- the sheet itself ------------------------------------------------ */
  const paint = (page: Page): void => {
    idxOut.textContent = page.idx;
    nameOut.textContent = page.name;
    lineOut.textContent = page.line;
    enOut.textContent = page.en;
    ghostOut.textContent = page.ghost;
  };

  const glide = (to: number, ms: number): void => {
    const root = document.documentElement;
    const keeping = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    const from = window.scrollY;
    const max = root.scrollHeight - window.innerHeight;
    const target = clamp(to, 0, Math.max(0, max));
    const started = performance.now();

    const step = (now: number): void => {
      const t = Math.min(1, (now - started) / ms);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      window.scrollTo(0, Math.round(from + (target - from) * eased));
      if (t < 1) {
        scrollRaf = window.requestAnimationFrame(step);
      } else {
        root.style.scrollBehavior = keeping;
        scrollRaf = 0;
      }
    };
    scrollRaf = window.requestAnimationFrame(step);
  };

  const play = (page: Page, direction: 1 | -1): void => {
    if (locked) return;
    locked = true;
    const landing = pageTop(page.el);

    const calm = prefersReducedMotion();
    const duration = calm ? 760 : 1180;
    const travel = calm ? 300 : 340;

    paint(page);
    overlay.dataset.dir = direction > 0 ? "down" : "up";
    overlay.style.setProperty("--tide-dur", duration + "ms");
    document.documentElement.classList.add("is-tiding");

    overlay.classList.remove("is-on");
    void overlay.offsetWidth;
    overlay.classList.add("is-on");

    // The page itself changes while the sheet is fully shut, so the switch
    // never shows as a cut. The sheet starts lifting right after.
    window.setTimeout(() => glide(landing, travel), Math.round(duration * 0.3));
    window.setTimeout(() => {
      overlay.classList.remove("is-on");
      document.documentElement.classList.remove("is-tiding");
      locked = false;
      cooldownUntil = performance.now() + COOLDOWN;
    }, duration + 80);
  };

  /* ---- wheel: turn only near a chapter edge ---------------------------- */
  // Only the forward wheel turns a page. Scrolling back up stays native:
  // re-reading a chapter should never be interrupted by a jump to its top.
  const findTarget = (direction: 1 | -1): Page | null => {
    if (direction < 0) return null;
    const y = window.scrollY;
    const vh = window.innerHeight;
    const marks = pages.map((page) => ({ page, top: pageTop(page.el) }));
    const next = marks.find((mark) => mark.top > y + 16);
    if (next && next.top - y <= vh * DOWN_EDGE) return next.page;
    return null;
  };

  const onWheel = (event: WheelEvent): void => {
    if (locked) {
      event.preventDefault();
      return;
    }
    if (effectsOff()) return;
    if (event.ctrlKey || event.metaKey) return;
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

    const now = performance.now();
    if (now < cooldownUntil) {
      // Absorb the tail of a trackpad fling so it cannot drift past the turn.
      event.preventDefault();
      return;
    }

    const dy = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
    if (Math.abs(dy) < 0.5) return;
    if (now - wheelAt > 260) wheelAcc = 0;
    wheelAt = now;
    wheelAcc += dy;
    if (Math.abs(wheelAcc) < WHEEL_GAP) return;

    const direction = wheelAcc > 0 ? 1 : -1;
    wheelAcc = 0;
    const page = findTarget(direction);
    if (!page) return;
    event.preventDefault();
    play(page, direction);
  };

  /* ---- navigation clicks ----------------------------------------------- */
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target as Element | null;
    const link = target?.closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    const raw = link.getAttribute("href") ?? "";
    const id = decodeURIComponent(raw.slice(1));
    if (!id) return;
    const page = pages.find((item) => item.el.id === id);
    if (!page) return;
    if (effectsOff()) return;

    event.preventDefault();
    if (locked) return;

    const top = pageTop(page.el);
    if (Math.abs(top - window.scrollY) < 6) {
      window.history.replaceState(null, "", "#" + id);
      return;
    }
    window.history.pushState(null, "", "#" + id);
    play(page, top > window.scrollY ? 1 : -1);
  };

  window.addEventListener("wheel", onWheel, { passive: false });
  document.addEventListener("click", onClick);

  window.addEventListener("pagehide", () => {
    if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
  });
}
