import { $, delay, lockScroll, prefersReducedMotion, rafThrottle } from "./util";

/** Header chrome for the fixed-screen deck: mobile menu, hero entrance and
    the pointer glow on the first screen. Screen switching itself lives in
    deck.ts; the navigation highlight is driven from there too. */
export function initChrome(): void {
  const head = $<HTMLElement>("[data-head]");
  const burger = $<HTMLButtonElement>("[data-burger]");
  const menu = $<HTMLElement>("[data-menu]");
  const hero = $<HTMLElement>(".hero");

  let menuOpen = false;
  let closeTimer = 0;

  /* ---- menu ---- */
  const openMenu = (): void => {
    if (!menu || !burger) return;
    menuOpen = true;
    window.clearTimeout(closeTimer);
    menu.hidden = false;
    lockScroll(true);
    burger.classList.add("is-open");
    burger.setAttribute("aria-expanded", "true");
    burger.setAttribute("aria-label", "关闭菜单");
    head?.classList.add("is-open");
    requestAnimationFrame(() => menu.classList.add("is-open"));
    const first = menu.querySelector<HTMLAnchorElement>("a");
    window.setTimeout(() => first?.focus({ preventScroll: true }), 120);
  };

  const closeMenu = (restoreFocus = true): void => {
    if (!menu || !burger) return;
    menuOpen = false;
    menu.classList.remove("is-open");
    burger.classList.remove("is-open");
    burger.setAttribute("aria-expanded", "false");
    burger.setAttribute("aria-label", "打开菜单");
    head?.classList.remove("is-open");
    lockScroll(false);
    if (restoreFocus) burger.focus({ preventScroll: true });
    closeTimer = window.setTimeout(() => {
      if (!menuOpen) menu.hidden = true;
    }, 520);
  };

  burger?.addEventListener("click", () => {
    if (menuOpen) closeMenu();
    else openMenu();
  });

  menu?.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (target?.closest("a")) closeMenu(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuOpen) closeMenu();
  });

  window.addEventListener("resize", rafThrottle(() => {
    if (window.innerWidth > 1024 && menuOpen) closeMenu(false);
  }), { passive: true });

  /* ---- hero entrance ---- */
  const fontReady = "fonts" in document
    ? Promise.race([document.fonts.ready, delay(900)])
    : delay(120);
  void fontReady.then(() => hero?.classList.add("is-ready"));
  window.addEventListener("load", () => hero?.classList.add("is-ready"), { once: true });

  /* ---- pointer glow ---- */
  const glow = $<HTMLElement>("[data-glow]");
  if (glow && hero && !prefersReducedMotion()) {
    hero.addEventListener("pointermove", rafThrottle((event: PointerEvent) => {
      const rect = hero.getBoundingClientRect();
      glow.style.setProperty("--mx", (((event.clientX - rect.left) / rect.width) * 100).toFixed(1) + "%");
      glow.style.setProperty("--my", (((event.clientY - rect.top) / rect.height) * 100).toFixed(1) + "%");
    }), { passive: true });
  }
}
