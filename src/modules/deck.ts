import { $, $$, clamp } from "./util";
import { isCalm, readFxPref } from "./fx/pref";
import { revealScope } from "./reveal";
import { initTurn } from "./transition";

type DeckOptions = {
  /** Called when a screen actually takes over (at full cover, or at once). */
  onChange?: (id: string, index: number) => void;
  /** Called the moment a turn starts, before anything moves. */
  onTurnStart?: (from: string, to: string) => void;
  /** Called when the cover starts to lift off the new screen. */
  onReveal?: (id: string, index: number) => void;
};

type DeckApi = {
  goTo: (target: string | number) => void;
  next: () => void;
  prev: () => void;
  current: () => string;
  index: () => number;
};

const pad = (n: number): string => String(n).padStart(2, "0");

/** Full-viewport screen deck: one screen at a time, switched by wheel, keys,
    touch or the top navigation. Hash (#intel, #roster …) stays in sync. */
export function initDeck(options: DeckOptions = {}): DeckApi {
  const screens = $$<HTMLElement>("[data-screen]");
  if (screens.length === 0) {
    return { goTo: () => {}, next: () => {}, prev: () => {}, current: () => "", index: () => 0 };
  }

  const ids = screens.map((el) => el.id);
  const turn = initTurn();
  let index = -1;
  let lockedUntil = 0;

  /* ---- right-edge counter rail (created here so the markup stays lean) ---- */
  const rail = document.createElement("div");
  rail.className = "deck-rail";
  rail.setAttribute("aria-hidden", "true");
  rail.innerHTML =
    '<span class="deck-rail__no"></span>' +
    '<span class="deck-rail__meta"><span class="deck-rail__total"></span><span class="deck-rail__label"></span></span>' +
    '<span class="deck-rail__cn"></span>' +
    '<span class="deck-rail__bar"><i></i></span>';
  document.body.appendChild(rail);
  const railNo = $<HTMLElement>(".deck-rail__no", rail);
  const railTotal = $<HTMLElement>(".deck-rail__total", rail);
  const railLabel = $<HTMLElement>(".deck-rail__label", rail);
  const railCn = $<HTMLElement>(".deck-rail__cn", rail);
  const railBar = $<HTMLElement>(".deck-rail__bar i", rail);
  if (railTotal) railTotal.textContent = "// " + pad(screens.length);

  const navLinks = $$<HTMLAnchorElement>("[data-nav]");

  /* where the pointer last was: the ink turn blooms from there */
  const pointer = { x: 0.64, y: 0.42 };
  window.addEventListener("pointermove", (event) => {
    pointer.x = event.clientX / Math.max(1, window.innerWidth);
    pointer.y = event.clientY / Math.max(1, window.innerHeight);
  }, { passive: true });

  const setActiveNav = (id: string): void => {
    navLinks.forEach((link) => {
      const on = link.dataset.nav === id;
      link.classList.toggle("is-active", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  };

  const isOverlayOpen = (): boolean => {
    if (document.querySelector("dialog[open]")) return true;
    const menu = $<HTMLElement>("[data-menu]");
    if (menu && !menu.hidden) return true;
    return false;
  };

  /* the actual swap: runs under full cover, or immediately when there is no cover */
  const apply = (next: number, silent: boolean): void => {
    const changed = next !== index;
    index = next;
    const active = screens[index];
    const id = active.id;

    screens.forEach((screen, i) => {
      const on = i === index;
      screen.classList.toggle("is-active", on);
      screen.inert = !on;
      screen.setAttribute("aria-hidden", String(!on));
    });

    setActiveNav(id);

    if (railNo) railNo.textContent = pad(index + 1);
    if (railLabel) railLabel.textContent = active.dataset.label ?? "";
    if (railCn) railCn.textContent = active.dataset.cn ?? "";
    if (railBar) railBar.style.setProperty("--p", ((index + 1) / screens.length).toFixed(4));

    if (!silent) {
      try {
        history.replaceState(null, "", "#" + id);
      } catch {
        /* file:// or sandboxed frames may refuse: the deck still works */
      }
    }

    if (changed || !active.dataset.revealed) {
      active.dataset.revealed = "1";
      // Let the class change paint first so the reveal transitions run.
      requestAnimationFrame(() => requestAnimationFrame(() => revealScope(active)));
    }

    options.onChange?.(id, index);
  };

  const goTo = (target: string | number, silent = false): void => {
    let next = typeof target === "number" ? target : ids.indexOf(target);
    if (next < 0 || next >= screens.length) return;
    next = clamp(next, 0, screens.length - 1);
    if (next === index) return;

    /* first paint never animates: the screen is already there */
    if (index < 0) {
      apply(next, silent);
      options.onReveal?.(ids[next], next);
      return;
    }
    if (turn.busy()) return;

    const dir: "fwd" | "back" = next > index ? "fwd" : "back";
    options.onTurnStart?.(ids[index], ids[next]);
    turn.play({
      to: screens[next],
      index: next,
      total: screens.length,
      dir,
      origin: pointer,
      commit: () => apply(next, silent),
      reveal: () => options.onReveal?.(ids[next], next),
    });
  };

  const step = (delta: number): void => {
    const next = index + delta;
    if (next < 0 || next >= screens.length) return;
    goTo(next);
  };

  const canScroll = (el: Element | null, deltaY: number): boolean => {
    let node: Element | null = el;
    while (node && node !== document.body && node !== document.documentElement) {
      if (node instanceof HTMLElement) {
        const style = getComputedStyle(node);
        const overflowY = style.overflowY;
        if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 4) {
          if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 4) return true;
          if (deltaY < 0 && node.scrollTop > 4) return true;
        }
      }
      node = node.parentElement;
    }
    return false;
  };

  /* ---- wheel ---- */
  let wheelAccum = 0;
  let wheelReset = 0;
  window.addEventListener("wheel", (event) => {
    if (event.ctrlKey || isOverlayOpen()) return;
    // Horizontal trackpad swipes are ignored; vertical wheel drives the deck.
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.2) return;
    const delta = event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
    if (canScroll(event.target as Element | null, delta)) {
      wheelAccum = 0;
      return;
    }
    event.preventDefault();
    const now = performance.now();
    if (now < lockedUntil || turn.busy()) return;
    wheelAccum += delta;
    window.clearTimeout(wheelReset);
    wheelReset = window.setTimeout(() => { wheelAccum = 0; }, 180);
    if (Math.abs(wheelAccum) < 24) return;
    const dir = wheelAccum > 0 ? 1 : -1;
    wheelAccum = 0;
    const before = index;
    step(dir);
    if (index !== before || turn.busy()) lockedUntil = now + (readFxPref() === "off" || isCalm(readFxPref()) ? 480 : 1425);
  }, { passive: false });

  /* ---- keyboard ---- */
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (isOverlayOpen() || turn.busy()) return;
    const target = event.target as Element | null;
    if (target?.closest("input, textarea, select, [contenteditable='true']")) return;

    let delta = 0;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
      case "PageDown":
        delta = 1;
        break;
      case "ArrowUp":
      case "ArrowLeft":
      case "PageUp":
        delta = -1;
        break;
      case "Home":
        event.preventDefault();
        goTo(0);
        return;
      case "End":
        event.preventDefault();
        goTo(screens.length - 1);
        return;
      default:
        return;
    }
    // Inside a scrollable panel, arrow keys should scroll it first.
    if (target?.closest(".panel, .roster__scroll, .card__body, .menu") && canScroll(target, delta * 40)) return;
    event.preventDefault();
    step(delta);
  });

  /* ---- touch ---- */
  let touchX = 0;
  let touchY = 0;
  let touchAt = 0;
  let touchScroll: HTMLElement | null = null;
  let touchScrollTop = 0;
  const findScrollable = (el: Element | null): HTMLElement | null => {
    let node: Element | null = el;
    while (node && node !== document.body && node !== document.documentElement) {
      if (node instanceof HTMLElement) {
        const overflowY = getComputedStyle(node).overflowY;
        if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 4) return node;
      }
      node = node.parentElement;
    }
    return null;
  };
  window.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1) return;
    touchX = event.touches[0].clientX;
    touchY = event.touches[0].clientY;
    touchAt = performance.now();
    touchScroll = findScrollable(event.target as Element | null);
    touchScrollTop = touchScroll ? touchScroll.scrollTop : 0;
  }, { passive: true });

  window.addEventListener("touchend", (event) => {
    if (isOverlayOpen() || turn.busy()) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchX;
    const dy = touch.clientY - touchY;
    if (performance.now() - touchAt > 900) return;
    if (Math.abs(dy) < 56 || Math.abs(dy) < Math.abs(dx) * 1.3) return;
    // If the gesture scrolled an inner panel, let that scroll stand alone.
    if (touchScroll && Math.abs(touchScroll.scrollTop - touchScrollTop) > 2) return;
    // Swipe up = next screen; swipe down = previous.
    if (canScroll(event.target as Element | null, -dy)) return;
    step(dy < 0 ? 1 : -1);
  }, { passive: true });

  /* ---- navigation clicks (header, menu, in-page links, CTA buttons) ---- */
  document.addEventListener("click", (event) => {
    const anchor = (event.target as Element | null)?.closest("a[href^='#']");
    if (!anchor) return;
    const raw = anchor.getAttribute("href") ?? "";
    const id = raw.slice(1);
    if (!id || !ids.includes(id)) return;
    event.preventDefault();
    if (turn.busy()) return;
    goTo(id);
  });

  /* ---- hash / history ---- */
  const fromHash = (): number => {
    const id = decodeURIComponent(location.hash.replace(/^#/, ""));
    return ids.indexOf(id);
  };
  window.addEventListener("hashchange", () => {
    const next = fromHash();
    if (next >= 0 && next !== index && !turn.busy()) goTo(next, true);
  });
  window.addEventListener("popstate", () => {
    const next = fromHash();
    if (next >= 0 && next !== index && !turn.busy()) goTo(next, true);
  });

  const initial = fromHash();
  goTo(initial >= 0 ? initial : 0, initial < 0);

  return {
    goTo: (target) => goTo(target),
    next: () => step(1),
    prev: () => step(-1),
    current: () => ids[index] ?? "",
    index: () => index,
  };
}
