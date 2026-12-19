import { $, $$ } from "./util";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

export function initRoster(): void {
  const list = $<HTMLElement>("[data-roster]");
  if (!list) return;

  const members = $$<HTMLElement>(".member", list);
  const chips = $$<HTMLButtonElement>("[data-filter]");
  const buttons = members
    .map((member) => member.querySelector<HTMLButtonElement>(".member__btn"))
    .filter((btn): btn is HTMLButtonElement => btn !== null);

  const closeAll = (): void => {
    members.forEach((member) => {
      member.classList.remove("is-open");
      member.querySelector<HTMLButtonElement>(".member__btn")?.setAttribute("aria-expanded", "false");
    });
  };

  const apply = (filter: string): void => {
    closeAll();
    members.forEach((member) => {
      member.hidden = filter !== "all" && member.dataset.role !== filter;
    });
    chips.forEach((chip) => {
      const on = chip.dataset.filter === filter;
      chip.classList.toggle("is-on", on);
      chip.setAttribute("aria-pressed", String(on));
    });
  };

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const filter = chip.dataset.filter ?? "all";
      const doc = document as ViewTransitionDocument;
      if (typeof doc.startViewTransition === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        doc.startViewTransition(() => apply(filter));
      } else {
        apply(filter);
      }
    });
  });

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const member = btn.closest<HTMLElement>(".member");
      if (!member) return;
      const wasOpen = member.classList.contains("is-open");
      closeAll();
      if (!wasOpen) {
        member.classList.add("is-open");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  });

  list.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAll();
  });

  apply("all");
}
