/* ============================================================
   「切山」 — the deck screen turn.
   cover C -> hold D -> reveal R. The deck swaps screens at full
   cover, so two pages never share the stage and no text is ever
   read through the wipe.
   ============================================================ */
import { isCalm, readFxPref } from "./fx/pref";

export type TurnDir = "fwd" | "back";

export type TurnSpec = {
  /** the screen that is about to become active */
  to: HTMLElement;
  index: number;
  total: number;
  dir: TurnDir;
  /** where the turn was asked for, 0..1 in viewport space */
  origin: { x: number; y: number };
  /** runs at full cover: swap classes, nav, rail, history */
  commit: () => void;
  /** runs when the cover starts to lift off the new screen */
  reveal?: () => void;
};

export type Turn = {
  play: (spec: TurnSpec) => void;
  /** cut straight to the end state */
  skip: () => void;
  busy: () => boolean;
};

/** keep in sync with --tx-c / --tx-d / --tx-r in transition.css */
const C = 300;
const D = 160;
const R = 400;
/** a css animation starts after the next style flush: allow one frame */
const LAG = 20;

const MOTIF: Record<string, string> = {
  index: "ridge",
  intel: "blade",
  roster: "plate",
  world: "ink",
  media: "film",
  more: "gate",
};

const RESTART = [
  ".tx__panel",
  ".tx__motif > i",
  ".tx__plate",
  ".tx__plate .tx__cn span",
  ".tx__plate .tx__bar-line i",
  ".tx__ticks",
  ".tx__flash",
].join(", ");

let layer: HTMLElement | null = null;
let plateNo: HTMLElement | null = null;
let plateEn: HTMLElement | null = null;
let plateCn: HTMLElement | null = null;

let tCommit = 0;
let tReveal = 0;
let tEnd = 0;
let running = false;
let committed = false;
let revealed = false;
let pendingCommit: (() => void) | null = null;
let pendingReveal: (() => void) | null = null;

const pad = (n: number): string => (n < 10 ? "0" + n : String(n));

function piece(host: HTMLElement, cls: string, n: number, extra?: (el: HTMLElement, i: number) => void): void {
  for (let i = 0; i < n; i += 1) {
    const el = document.createElement("i");
    el.className = "tx__" + cls;
    el.style.setProperty("--i", String(i));
    if (extra) extra(el, i);
    host.appendChild(el);
  }
}

function build(): void {
  const root = document.createElement("div");
  root.className = "tx";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = [
    '<div class="tx__cover">',
    '<div class="tx__panel"><i class="tx__edge"></i><div class="tx__motif"></div></div>',
    "</div>",
    '<div class="tx__plate">',
    '<span class="tx__no"><b></b><i></i><span class="tx__seal">山</span></span>',
    '<span class="tx__en"></span>',
    '<span class="tx__cn"></span>',
    '<span class="tx__bar-line"><i></i></span>',
    "</div>",
    '<div class="tx__flash"></div>',
    '<div class="tx__ticks"><i></i><i></i><i></i><i></i></div>',
  ].join("");
  document.body.appendChild(root);

  layer = root;
  plateNo = root.querySelector(".tx__no") as HTMLElement;
  plateEn = root.querySelector(".tx__en") as HTMLElement;
  plateCn = root.querySelector(".tx__cn") as HTMLElement;

  const motif = root.querySelector(".tx__motif") as HTMLElement;
  piece(motif, "ridge", 3, (el, i) => el.classList.add("tx__ridge--" + "abc".charAt(i)));
  piece(motif, "slash", 3);
  piece(motif, "rain", 10);
  piece(motif, "bar", 8, (el, i) => {
    el.dataset.no = pad(i + 1);
  });
  piece(motif, "ring", 2);
  piece(motif, "strip", 6);
  piece(motif, "leaf", 2, (el, i) => el.classList.add(i === 0 ? "tx__leaf--l" : "tx__leaf--r"));
  piece(motif, "seam", 1);
}

function fireCommit(): void {
  if (committed) return;
  committed = true;
  const fn = pendingCommit;
  pendingCommit = null;
  if (fn) fn();
}

function fireReveal(): void {
  if (!committed) fireCommit();
  if (revealed) return;
  revealed = true;
  const fn = pendingReveal;
  pendingReveal = null;
  if (fn) fn();
}

function finish(): void {
  window.clearTimeout(tCommit);
  window.clearTimeout(tReveal);
  window.clearTimeout(tEnd);
  tCommit = 0;
  tReveal = 0;
  tEnd = 0;
  fireReveal();
  running = false;
  document.documentElement.classList.remove("is-txing");
  if (layer) layer.classList.remove("is-on");
}

function play(spec: TurnSpec): void {
  if (!layer) build();
  const root = layer as HTMLElement;
  if (running) finish();

  /* calm requesters get the same cover without any travel: a plain fade veil */
  /* explicit "on" beats the system setting; "off" is a calm veil too */
  const pref = readFxPref();
  const calm = pref === "off" || isCalm(pref);
  const c = calm ? 140 : C;
  const d = calm ? 60 : D;
  const r = calm ? 220 : R;
  root.dataset.motif = calm ? "cut" : MOTIF[spec.to.id] || "ridge";
  root.dataset.dir = spec.dir;
  root.style.setProperty("--tx-c", c + "ms");
  root.style.setProperty("--tx-d", d + "ms");
  root.style.setProperty("--tx-r", r + "ms");

  /* the ink blooms where the pointer was, but never hard against an edge */
  const x = Math.min(0.9, Math.max(0.1, spec.origin.x));
  const y = Math.min(0.86, Math.max(0.14, spec.origin.y));
  root.style.setProperty("--tx-x", (x * 100).toFixed(1) + "%");
  root.style.setProperty("--tx-y", (y * 100).toFixed(1) + "%");

  if (plateNo) {
    const b = plateNo.querySelector("b") as HTMLElement | null;
    const i = plateNo.querySelector("i") as HTMLElement | null;
    if (b) b.textContent = pad(spec.index + 1);
    if (i) i.textContent = "/ " + pad(spec.total);
  }
  if (plateEn) plateEn.textContent = spec.to.dataset.label || "";

  if (plateCn) {
    plateCn.textContent = "";
    const cn = spec.to.dataset.cn || "";
    for (let i = 0; i < cn.length; i += 1) {
      const s = document.createElement("span");
      s.textContent = cn.charAt(i);
      s.style.setProperty("--i", String(i));
      plateCn.appendChild(s);
    }
  }

  pendingCommit = spec.commit;
  pendingReveal = spec.reveal || null;
  committed = false;
  revealed = false;
  running = true;

  document.documentElement.classList.add("is-txing");

  /* kill every turn animation and let the stylesheet start it again */
  const moving = Array.prototype.slice.call(root.querySelectorAll(RESTART)) as HTMLElement[];
  for (let i = 0; i < moving.length; i += 1) moving[i].style.animation = "none";
  void root.offsetWidth;
  for (let i = 0; i < moving.length; i += 1) moving[i].style.animation = "";

  root.classList.add("is-on");

  tCommit = window.setTimeout(fireCommit, c + LAG);
  tReveal = window.setTimeout(fireReveal, c + d + LAG);
  tEnd = window.setTimeout(finish, c + d + r + LAG * 2);
}

function skip(): void {
  if (!running) return;
  finish();
}

export function initTurn(): Turn {
  return {
    play,
    skip,
    busy: () => running,
  };
}

export const TURN_MS = C + D + R;

