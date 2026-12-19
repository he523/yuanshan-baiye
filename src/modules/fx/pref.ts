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

/** "auto" follows the system: reduced motion renders the same layers with
    fewer, slower particles and a calm page turn. An explicit "on" is a
    deliberate opt-in to the full motion, and "off" removes the layers. */
export function isCalm(pref: FxPref): boolean {
  return pref === "auto" && prefersReducedMotion();
}
