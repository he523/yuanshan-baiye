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
  /* 目标值每帧重读 data-count：同袍名册可能在动画播到一半时把真实人数写进来，
     announceRoster 会同步更新 data-count，一次性快照会把结果盖回 0。 */
  if (!Number.isFinite(Number(el.dataset.count ?? "0"))) return;
  const read = (): number => {
    const value = Number(el.dataset.count ?? "0");
    return Number.isFinite(value) ? value : 0;
  };
  if (prefersReducedMotion()) {
    el.textContent = String(read());
    return;
  }
  const duration = 1500;
  const t0 = performance.now();
  const tick = (now: number): void => {
    const target = read();
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(target * eased));
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = String(target);
  };
  el.textContent = "0";
  requestAnimationFrame(tick);
}

/** Reveal everything inside one deck screen. Called by the deck whenever a
    screen becomes active; elements stay revealed afterwards so a screen
    does not re-animate on every visit. */
export function revealScope(scope: ParentNode): void {
  const items = $$<HTMLElement>("[data-reveal], [data-split]", scope);

  items.forEach((el) => {
    if (el.hasAttribute("data-split")) return;
    const parent = el.parentElement;
    if (!parent) return;
    const siblings = Array.from(parent.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute("data-reveal"),
    );
    const index = siblings.indexOf(el);
    if (index > 0) el.style.setProperty("--d", String(Math.min(index, 4)));
  });

  items.forEach((el) => el.classList.add("is-in"));

  $$<CountEl>("[data-count]", scope).forEach((el) => {
    if (el.dataset.counted === "1") return;
    el.dataset.counted = "1";
    countUp(el);
  });
}
