import { $, $$, clamp, delay, lockScroll, prefersReducedMotion, rafThrottle } from "./util";

const SECTION_IDS = ["mountgate", "craft", "roster", "records", "gallery", "join"] as const;

export function initChrome(): void {
  const head = $<HTMLElement>("[data-head]");
  const burger = $<HTMLButtonElement>("[data-burger]");
  const menu = $<HTMLElement>("[data-menu]");
  const progress = $<HTMLElement>("[data-progress]");
  const hero = $<HTMLElement>(".hero");
  const navLinks = $$<HTMLAnchorElement>(".nav a, .menu__nav a");
  const railLinks = $$<HTMLAnchorElement>("[data-rail]");
  const sections = SECTION_IDS
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => el !== null);
  const parallaxEls = $$<HTMLElement>("[data-parallax]");

  let menuOpen = false;
  let lastY = window.scrollY;
  let closeTimer = 0;

  const setActive = (): void => {
    const probe = window.scrollY + window.innerHeight * 0.34;
    let current = "";
    for (const section of sections) {
      if (section.getBoundingClientRect().top + window.scrollY <= probe) current = section.id;
    }
    navLinks.forEach((link) => {
      const id = (link.getAttribute("href") ?? "").replace("#", "");
      link.classList.toggle("is-active", id === current);
      if (id === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    railLinks.forEach((link) => {
      link.classList.toggle("is-active", link.dataset.rail === current);
    });
  };

  const updateParallax = (): void => {
    if (prefersReducedMotion() || parallaxEls.length === 0) return;
    const viewport = window.innerHeight;
    for (const el of parallaxEls) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < -240 || rect.top > viewport + 240) continue;
      const speed = Number(el.dataset.parallax ?? "0.1");
      const centered = (rect.top + rect.height / 2 - viewport / 2) / viewport;
      const offset = clamp(centered * viewport * speed * -1, -130, 130);
      el.style.setProperty("--py", offset.toFixed(1) + "px");
    }
  };

  const onScroll = rafThrottle(() => {
    const y = window.scrollY;
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    if (progress) progress.style.transform = "scaleX(" + (max > 0 ? clamp(y / max, 0, 1).toFixed(4) : "0") + ")";

    if (head) {
      head.classList.toggle("is-solid", y > 28);
      if (!menuOpen && y > 360 && y > lastY + 6) head.classList.add("is-hidden");
      else if (y < lastY - 6 || y < 220) head.classList.remove("is-hidden");
    }
    lastY = y;
    setActive();
    updateParallax();
  });

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", rafThrottle(() => {
    updateParallax();
    if (window.innerWidth > 900 && menuOpen) closeMenu(false);
  }), { passive: true });

  setActive();
  updateParallax();
  requestAnimationFrame(onScroll);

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
    head?.classList.remove("is-hidden");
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
