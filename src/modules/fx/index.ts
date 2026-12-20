import { initInk, type InkHandle } from "./ink";
import { initSnow3D, type Snow3DHandle } from "./snow3d";

export type EffectsOptions = {
  calm?: boolean;
  onSnow3d?: () => void;
  /** Deck screen that is active right now (defaults to "index"). */
  screen?: string;
};

export type EffectsController = {
  pause: () => void;
  resume: () => void;
  setCalm: (value: boolean) => void;
  /** Tell the effects which deck screen is showing: the 3D snow only runs on
      the index screen, the lake ink only on the world screen. */
  setScreen: (id: string) => void;
};

/** Boot whichever layers this device can actually render. Each module owns its
    own visibility guards; failures stay silent and the CSS fallbacks (or the
    2D snow canvas) remain in place. The returned controller lets the page
    switch the layers off without tearing down the contexts. */
export function initEffects(options: EffectsOptions = {}): EffectsController {
  let calm = options.calm === true;
  let paused = false;
  let screen = options.screen ?? "index";
  let snow: Snow3DHandle | null = null;
  let ink: InkHandle | null = null;

  const snowOn = (): boolean => !paused && screen === "index";
  const inkOn = (): boolean => !paused && screen === "world";

  const hero = document.querySelector<HTMLElement>(".hero");
  const snowCanvas = document.querySelector<HTMLCanvasElement>("[data-snow3d]");
  if (hero && snowCanvas) {
    snow = initSnow3D(snowCanvas, hero, { calm });
    if (!snow) snowCanvas.remove();
    else {
      options.onSnow3d?.();
      snow.setEnabled(snowOn());
    }
  }

  const band = document.querySelector<HTMLElement>(".band--lake");
  const inkCanvas = document.querySelector<HTMLCanvasElement>("[data-ink]");

  const startInk = (): void => {
    if (!band || !inkCanvas || ink) return;
    const created = initInk(inkCanvas, band, { calm });
    if (!created) {
      inkCanvas.remove();
      return;
    }
    ink = created;
    band.classList.add("is-live");
    created.setEnabled(inkOn());
  };

  if (band && inkCanvas) {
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

  return {
    pause: () => {
      paused = true;
      snow?.setEnabled(false);
      ink?.setEnabled(false);
    },
    resume: () => {
      paused = false;
      snow?.setEnabled(snowOn());
      ink?.setEnabled(inkOn());
    },
    setCalm: (value: boolean) => {
      calm = value;
      snow?.setCalm(value);
      ink?.setCalm(value);
    },
    setScreen: (id: string) => {
      screen = id;
      snow?.setEnabled(snowOn());
      ink?.setEnabled(inkOn());
    },
  };
}
