import { $, $$, lockScroll } from "./util";

export function initGallery(): void {
  const dialog = $<HTMLDialogElement>("[data-light]");
  const gallery = $<HTMLElement>("[data-gallery]");
  if (!dialog || !gallery) return;

  const triggers = $$<HTMLButtonElement>("[data-full]", gallery);
  if (triggers.length === 0) return;

  const image = $<HTMLImageElement>("[data-light-img]", dialog);
  const cap = $<HTMLElement>("[data-light-cap]", dialog);
  const sub = $<HTMLElement>("[data-light-sub]", dialog);
  const counter = $<HTMLElement>("[data-light-count]", dialog);
  const prev = $<HTMLButtonElement>("[data-light-prev]", dialog);
  const next = $<HTMLButtonElement>("[data-light-next]", dialog);
  const closeBtn = $<HTMLButtonElement>("[data-light-close]", dialog);
  const inner = $<HTMLElement>(".light__inner", dialog);
  if (!image || !cap || !sub || !counter) return;

  const pad = (n: number): string => String(n).padStart(2, "0");
  let index = 0;

  const preload = (i: number): void => {
    const source = triggers[(i + triggers.length) % triggers.length].dataset.full;
    if (!source) return;
    const pre = new Image();
    pre.src = source;
  };

  const show = (i: number): void => {
    index = (i + triggers.length) % triggers.length;
    const trigger = triggers[index];
    const source = trigger.dataset.full ?? "";
    const thumb = trigger.querySelector("img");
    image.src = source;
    image.alt = thumb?.alt ?? trigger.dataset.cap ?? "";
    cap.textContent = trigger.dataset.cap ?? "";
    sub.textContent = trigger.dataset.sub ?? "";
    counter.textContent = pad(index + 1) + " / " + pad(triggers.length);
    preload(index + 1);
    preload(index - 1);
  };

  const open = (i: number): void => {
    show(i);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    lockScroll(true);
  };

  triggers.forEach((trigger, i) => {
    trigger.addEventListener("click", () => open(i));
  });

  prev?.addEventListener("click", () => show(index - 1));
  next?.addEventListener("click", () => show(index + 1));
  closeBtn?.addEventListener("click", () => dialog.close());

  dialog.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (target === dialog || target === inner) dialog.close();
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      show(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      show(index + 1);
    }
  });

  dialog.addEventListener("close", () => {
    lockScroll(false);
    triggers[index]?.focus({ preventScroll: true });
  });

  let startX = 0;
  let startY = 0;
  dialog.addEventListener("pointerdown", (event) => {
    startX = event.clientX;
    startY = event.clientY;
  }, { passive: true });
  dialog.addEventListener("pointerup", (event) => {
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      show(dx > 0 ? index - 1 : index + 1);
    }
  }, { passive: true });
}
