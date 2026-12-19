import { initSnow3D } from "./snow3d";
import { initInk } from "./ink";

/** Boot whichever layers this device can actually render. Each module owns its
    own visibility and reduced-motion guards; failures stay silent and the CSS
    fallbacks (or the 2D snow canvas) remain in place. */
export function initEffects(onSnow3d?: () => void): void {
  const hero = document.querySelector<HTMLElement>(".hero");
  const snowCanvas = document.querySelector<HTMLCanvasElement>("[data-snow3d]");
  if (hero && snowCanvas) {
    const snow = initSnow3D(snowCanvas, hero);
    if (!snow) snowCanvas.remove();
    else onSnow3d?.();
  }

  const band = document.querySelector<HTMLElement>(".band--lake");
  const inkCanvas = document.querySelector<HTMLCanvasElement>("[data-ink]");
  if (!band || !inkCanvas) return;

  const startInk = (): void => {
    const ink = initInk(inkCanvas, band);
    if (ink) band.classList.add("is-live");
    else inkCanvas.remove();
  };

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        startInk();
      }
    }, { rootMargin: "520px 0px" });
    observer.observe(band);
  } else {
    startInk();
  }
}
