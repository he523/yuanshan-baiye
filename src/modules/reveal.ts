import { $$, prefersReducedMotion } from "./util";

export function splitTitles(): void {
  $$<HTMLElement>("[data-split]").forEach((el) => {
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) return;
    el.setAttribute("aria-label", text);
    el.textContent = "";
    Array.from(text).forEach((char, i) => {
      const span = document.createElement("span");
      span.className = "ch";
      span.setAttribute("aria-hidden", "true");
      span.style.setProperty("--i", String(i));
      span.textContent = char === " " ? "\u00A0" : char;
      el.appendChild(span);
    });
  });
}

type CountEl = HTMLElement & { dataset: DOMStringMap };

function countUp(el: CountEl): void {
  const target = Number(el.dataset.count ?? "0");
  if (!Number.isFinite(target)) return;
  if (prefersReducedMotion()) {
    el.textContent = String(target);
    return;
  }
  const duration = 1500;
  const t0 = performance.now();
  const tick = (now: number): void => {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(target * eased));
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = String(target);
  };
  el.textContent = "0";
  requestAnimationFrame(tick);
}

export function initReveal(): void {
  const items = $$<HTMLElement>("[data-reveal], [data-split]").filter(
    (el) => !el.closest(".hero"),
  );

  items.forEach((el) => {
    const parent = el.parentElement;
    if (!parent) return;
    const siblings = Array.from(parent.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute("data-reveal"),
    );
    const index = siblings.indexOf(el);
    if (index > 0) el.style.setProperty("--d", String(Math.min(index, 4)));
  });

  const showAll = (): void => items.forEach((el) => el.classList.add("is-in"));

  if (!("IntersectionObserver" in window)) {
    showAll();
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    items.forEach((el) => io.observe(el));
  }

  const counts = $$<CountEl>("[data-count]");
  if (!("IntersectionObserver" in window) || prefersReducedMotion()) {
    counts.forEach((el) => { el.textContent = String(Number(el.dataset.count ?? "0")); });
    return;
  }
  const countIo = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        countUp(entry.target as CountEl);
        countIo.unobserve(entry.target);
      }
    },
    { threshold: 0.55 },
  );
  counts.forEach((el) => countIo.observe(el));
}
