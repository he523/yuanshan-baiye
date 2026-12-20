import fs from "node:fs";
let css = fs.readFileSync("src/styles/transition.css", "utf8").replace(/\r\n/g, "\n");
const oldCss = `/* ---------- reduced motion: no veil at all, the deck cuts straight over ---------- */
@media (prefers-reduced-motion: reduce) {
  .tx { display: none !important; }
}`;
const newCss = `/* ---------- reduced motion: same cover, zero travel (a plain fade veil) ---------- */
@media (prefers-reduced-motion: reduce) {
  .tx__motif,
  .tx__edge,
  .tx__ticks,
  .tx__flash { display: none !important; }
  .tx__panel {
    animation:
      tx-fade-in var(--tx-c) linear both,
      tx-fade-out var(--tx-r) linear calc(var(--tx-c) + var(--tx-d)) forwards !important;
  }
  .tx__plate {
    animation:
      tx-fade-in var(--tx-c) linear both,
      tx-fade-out var(--tx-r) linear calc(var(--tx-c) + var(--tx-d)) forwards !important;
  }
  .tx__plate .tx__cn span,
  .tx__plate .tx__bar-line i,
  .tx__seal { animation: none !important; opacity: 1 !important; transform: none !important; }
}`;
if (!css.includes(oldCss)) throw new Error("css block not found");
css = css.replace(oldCss, newCss);
fs.writeFileSync("src/styles/transition.css", css.replace(/\n/g, "\r\n"), "utf8");

let dk = fs.readFileSync("src/modules/deck.ts", "utf8").replace(/\r\n/g, "\n");
const oldDk = `    /* first paint, and anyone who asked for calm, get a straight cut */
    if (index < 0 || prefersReducedMotion()) {`;
const newDk = `    /* first paint never animates: the screen is already there */
    if (index < 0) {`;
if (!dk.includes(oldDk)) throw new Error("deck block not found");
dk = dk.replace(oldDk, newDk);
dk = dk.replace(`prefersReducedMotion() ? 320 : 950`, `prefersReducedMotion() ? 480 : 950`);
fs.writeFileSync("src/modules/deck.ts", dk.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp2/ok.txt", "css+deck patched", "utf8");
