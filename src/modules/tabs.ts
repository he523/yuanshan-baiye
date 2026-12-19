import { $, $$ } from "./util";

export function initTabs(): void {
  const root = $<HTMLElement>("[data-tabs]");
  if (!root) return;

  const tabs = $$<HTMLButtonElement>("[data-tab]", root);
  const panels = $$<HTMLElement>("[data-panel]", root);
  if (tabs.length === 0) return;

  let current = Math.max(0, tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"));

  const activate = (next: number, focus = false): void => {
    current = (next + tabs.length) % tabs.length;
    const key = tabs[current].dataset.tab;
    tabs.forEach((tab, i) => {
      const on = i === current;
      tab.classList.toggle("is-on", on);
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    });
    panels.forEach((panel) => {
      const on = panel.dataset.panel === key;
      panel.hidden = !on;
      panel.classList.toggle("is-on", on);
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(index));
    tab.addEventListener("keydown", (event) => {
      const handled = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
      if (!handled.includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Home") activate(0, true);
      else if (event.key === "End") activate(tabs.length - 1, true);
      else if (event.key === "ArrowDown" || event.key === "ArrowRight") activate(current + 1, true);
      else activate(current - 1, true);
    });
  });

  activate(current);
}
