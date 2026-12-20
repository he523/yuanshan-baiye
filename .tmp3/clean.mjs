import fs from "node:fs";
const p = "src/modules/transition.ts";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const s = t.indexOf("  const dbg = moving.filter");
if (s < 0) throw new Error("dbg block missing");
const e = t.indexOf("};", s);
if (e < 0) throw new Error("dbg end missing");
t = t.slice(0, s) + t.slice(e + 2).replace(/^\n+/, "\n");
const oldDoc = [
"/** Kill every turn animation so the stylesheet can start it again.",
"    The calm / reduced-motion rules declare `animation: … !important`, and an",
"    inline declaration without the important flag loses to them: setting",
"    `style.animation = \"none\"` was silently ignored, so the fade ran once, sat",
"    on its forwards-filled end frame (opacity 0) and every later turn was an",
"    invisible cut. Setting the flag on the inline declaration wins. */"
].join("\n");
const newDoc = [
"/** Kill every turn animation so the stylesheet can start it again.",
"    Two things have to be cleared, and neither is enough on its own:",
"    1. `cancel()` on the running/finished animations — the calm and",
"       reduced-motion rules declare `animation: … !important`, so an inline",
"       `animation: none` without the flag is silently ignored and the rule",
"       would sit forever on its forwards-filled end frame (opacity 0);",
"    2. the inline `animation: none !important` → reflow → remove dance, which",
"       rebuilds the animation on the same nodes for the motif-scoped rules.",
"    (Clicking the nav of the page you are already on is a no-op in `goTo`, so",
"    a repeated turn is only produced by actually changing pages.) */"
].join("\n");
if (!t.includes(oldDoc)) throw new Error("doc block missing");
t = t.replace(oldDoc, newDoc);
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp3/ok6.txt", "clean", "utf8");
