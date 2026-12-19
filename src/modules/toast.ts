let timer = 0;
let node: HTMLElement | null = null;

export function showToast(message: string, duration = 2600): void {
  if (!node) node = document.querySelector<HTMLElement>("[data-toast]");
  if (!node) return;
  node.textContent = message;
  node.classList.add("is-on");
  window.clearTimeout(timer);
  timer = window.setTimeout(() => node?.classList.remove("is-on"), duration);
}
