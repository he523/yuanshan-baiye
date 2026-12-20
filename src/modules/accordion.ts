import { $$ } from "./util";

/** The four full-height cards on the last screen. Only one card is open at a
    time; the open card grows via flex-grow and reveals its body. */
export function initAccordion(): void {
  $$<HTMLElement>("[data-accordion]").forEach((root) => {
    const cards = $$<HTMLElement>(".card", root);
    if (cards.length === 0) return;
    const buttons = cards.map((card) => card.querySelector<HTMLButtonElement>(".card__btn"));

    const apply = (index: number, focus = false): void => {
      cards.forEach((card, i) => {
        const on = i === index;
        card.classList.toggle("is-open", on);
        const button = buttons[i];
        if (button) {
          button.setAttribute("aria-expanded", String(on));
          if (on && focus) button.focus({ preventScroll: true });
        }
        const body = card.querySelector<HTMLElement>(".card__body");
        if (body) body.inert = !on;
      });
    };

    const initial = Math.max(0, cards.findIndex((card) => card.classList.contains("is-open")));
    apply(initial);

    buttons.forEach((button, i) => {
      if (!button) return;
      button.addEventListener("click", () => apply(i));
      button.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowRight") {
          event.preventDefault();
          apply((i + 1) % cards.length, true);
        } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
          event.preventDefault();
          apply((i - 1 + cards.length) % cards.length, true);
        }
      });
    });
  });
}
