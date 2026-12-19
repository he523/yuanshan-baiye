import { initInk, type InkHandle } from "./ink";
import { initSnow3D, type Snow3DHandle } from "./snow3d";

export type EffectsOptions = {
  calm?: boolean;
  onSnow3d?: () => void;
};

export type EffectsController = {
  pause: () => void;
  resume: () => void;
  setCalm: (value: boolean) => void;
};

/** Boot whichever layers this device can actually render. Each module owns its
    own visibility guards; failures stay silent and the CSS fallbacks (or the
    2D snow canvas) remain in place. The returned controller lets the page
    switch the layers off without tearing down the contexts. */
export function initEffects(options: EffectsOptions = {}): EffectsController {
  let calm = options.calm === true;
  let paused = false;
  let snow: Snow3DHandle | null = null;
  let ink: InkHandle | null = null;

  const hero = document.querySelector<HTMLElement>(".hero");
  const snowCanvas = document.querySelector<HTMLCanvasElement>("[data-snow3d]");
  if (hero && snowCanvas) {
    snow = initSnow3D(snowCanvas, hero, { calm });
    if (!snow) snowCanvas.remove();
    else options.onSnow3d?.();
  }

  const band = document.querySelector<HTMLElement>(".band--lake");
  const inkCanvas = document.querySelector<HTMLCanvasElement>("[data-ink]");
  if (!band || !inkCanvas) {
    return {
      pause: () => {
        paused = true;
        snow?.setEnabled(false);
      },
      resume: () => {
        paused = false;
        snow?.setEnabled(true);
      },
      setCalm: (value: boolean) => {
        calm = value;
        snow?.setCalm(value);
      },
    };
  }

  const startInk = (): void => {
    const created = initInk(inkCanvas, band, { calm });
    if (!created) {
      inkCanvas.remove();
      return;
    }
    ink = created;
    band.classList.add("is-live");
    if (paused) created.setEnabled(false);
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

  return {
    pause: () => {
      paused = true;
      snow?.setEnabled(false);
      ink?.setEnabled(false);
    },
    resume: () => {
      paused = false;
      snow?.setEnabled(true);
      ink?.setEnabled(true);
    },
    setCalm: (value: boolean) => {
      calm = value;
      snow?.setCalm(value);
      ink?.setCalm(value);
    },
  };
}
