import fs from "node:fs";
const p = "src/modules/transition.ts";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const old = [
"  /* kill every turn animation and let the stylesheet start it again */",
"  const moving = Array.prototype.slice.call(root.querySelectorAll(RESTART)) as HTMLElement[];",
"  for (let i = 0; i < moving.length; i += 1) moving[i].style.animation = \"none\";",
"  void root.offsetWidth;",
"  for (let i = 0; i < moving.length; i += 1) moving[i].style.animation = \"\";",
].join("\n");
if (!t.includes(old)) throw new Error("restart block not found");
const neu = [
"  restart(root);",
].join("\n");
t = t.replace(old, neu);

const anchor = "function play(spec: TurnSpec): void {";
if (!t.includes(anchor)) throw new Error("play() not found");
const fn = [
"/** Kill every turn animation so the stylesheet can start it again.",
"    The calm / reduced-motion rules declare `animation: … !important`, and an",
"    inline declaration without the important flag loses to them: setting",
"    `style.animation = \"none\"` was silently ignored, so the fade ran once, sat",
"    on its forwards-filled end frame (opacity 0) and every later turn was an",
"    invisible cut. Setting the flag on the inline declaration wins. */",
"function restart(root: HTMLElement): void {",
"  const moving = Array.prototype.slice.call(root.querySelectorAll(RESTART)) as HTMLElement[];",
"  for (let i = 0; i < moving.length; i += 1) moving[i].style.setProperty(\"animation\", \"none\", \"important\");",
"  void root.offsetWidth;",
"  for (let i = 0; i < moving.length; i += 1) moving[i].style.removeProperty(\"animation\");",
"}",
"",
anchor,
].join("\n");
t = t.replace(anchor, fn);
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp3/ok1.txt", "transition patched", "utf8");
