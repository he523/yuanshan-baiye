import { $, $$ } from "./util";
import { showToast } from "./toast";

const KEY = "ys-weekly-v1";
const TOTAL = 12;

type State = { week: string; done: string[] };

function weekKey(): string {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const shift = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - shift);
  return [
    monday.getFullYear(),
    String(monday.getMonth() + 1).padStart(2, "0"),
    String(monday.getDate()).padStart(2, "0"),
  ].join("-");
}

function load(): State {
  const fresh: State = { week: weekKey(), done: [] };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as Partial<State>;
    if (parsed.week !== fresh.week || !Array.isArray(parsed.done)) return fresh;
    return { week: parsed.week, done: parsed.done.filter((id): id is string => typeof id === "string") };
  } catch {
    return fresh;
  }
}

function save(state: State): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

export function initWeekly(): void {
  const root = $<HTMLElement>("[data-weekly]");
  if (!root) return;

  const inputs = $$<HTMLInputElement>("input[data-task]", root);
  const ring = $<HTMLElement>("[data-ring]", root);
  const ringFg = $<SVGCircleElement>("[data-ring-fg]", root);
  const num = $<HTMLElement>("[data-weekly-num]", root);
  const reset = $<HTMLButtonElement>("[data-weekly-reset]", root);
  let state = load();

  const render = (): void => {
    const done = new Set(state.done);
    let count = 0;
    inputs.forEach((input) => {
      const on = done.has(input.dataset.task ?? "");
      input.checked = on;
      if (on) count += 1;
    });
    const ratio = count / TOTAL;
    ring?.style.setProperty("--p", ratio.toFixed(4));
    if (ringFg) ringFg.style.strokeDashoffset = String(226.2 - 226.2 * ratio);
    if (num && num.firstChild) num.firstChild.textContent = String(count);
  };

  const persist = (): void => {
    state = { week: weekKey(), done: inputs.filter((i) => i.checked).map((i) => i.dataset.task ?? "") };
    save(state);
    render();
  };

  inputs.forEach((input) => input.addEventListener("change", persist));

  reset?.addEventListener("click", () => {
    inputs.forEach((input) => { input.checked = false; });
    persist();
    showToast("本周课表已重置");
  });

  render();
}
