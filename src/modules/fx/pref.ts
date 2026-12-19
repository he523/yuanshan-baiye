/* Ambient-effect preference. "auto" respects the system's reduced-motion
   setting by running the layers in a calmer mode; "on"/"off" are explicit
   choices made with the header switch and persist per browser. */
export type FxPref = "auto" | "on" | "off";

const KEY = "ys-fx";
const VALID: FxPref[] = ["auto", "on", "off"];

export function readFxPref(): FxPref {
  try {
    const value = localStorage.getItem(KEY);
    if (value && (VALID as string[]).includes(value)) return value as FxPref;
  } catch {
    /* private mode or blocked storage: fall back to auto */
  }
  return "auto";
}

export function applyFxPref(pref: FxPref): void {
  document.documentElement.dataset.fx = pref;
}

export function writeFxPref(pref: FxPref): void {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* the page still works without persistence */
  }
  applyFxPref(pref);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Reduced motion renders the same layers with fewer, slower particles
    instead of hiding the site's signature effect. The switch only decides
    whether the layers exist at all, so the calm look stays consistent
    whether the visitor arrived with auto or with an explicit "on". */
export function isCalm(pref: FxPref): boolean {
  return pref !== "off" && prefersReducedMotion();
}
