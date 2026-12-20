import fs from "node:fs";
const p = "src/modules/transition.ts";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const old = `const RESTART = [
  ".tx__panel",
  ".tx__motif > i",
  ".tx__plate",
  ".tx__plate .tx__cn span",
  ".tx__plate .tx__bar-line i",
  ".tx__ticks",
  ".tx__flash",
].join(", ");`;
if (!t.includes(old)) throw new Error("RESTART block missing");
const neu = `/* Every animated node, whole subtrees included: listing children one by one
   meant a motif whose parts were tagged differently (ridge's <i> vs the panels
   own pseudo layers) silently kept its finished animation on later turns. */
const RESTART = [".tx__panel", ".tx__panel *", ".tx__plate", ".tx__plate *", ".tx__ticks", ".tx__flash"].join(", ");`;
t = t.replace(old, neu);
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp3/ok4.txt", "restart selector widened", "utf8");
