import fs from "node:fs";
const p = "src/modules/transition.ts";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const start = t.indexOf("function restart(root: HTMLElement): void {");
if (start < 0) throw new Error("restart() missing");
const end = t.indexOf("\n}\n", start) + 3;
const neu = [
"function restart(root: HTMLElement): void {",
"  const moving = Array.prototype.slice.call(root.querySelectorAll(RESTART)) as HTMLElement[];",
"  for (let i = 0; i < moving.length; i += 1) {",
"    const anims = moving[i].getAnimations();",
"    for (let k = 0; k < anims.length; k += 1) {",
"      /* cancel() drops a CSS animation outright; the next style pass rebuilds",
"         it from the stylesheet and it plays from 0 again. This is the only",
"         path that also survives `!important` calm rules and motif-scoped",
"         animations (`.tx[data-motif='ridge'] .tx__ridge`), which an inline",
"         `animation: none` re-set would otherwise leave finished. */",
"      anims[k].cancel();",
"    }",
"    moving[i].style.setProperty(\"animation\", \"none\", \"important\");",
"  }",
"  void root.offsetWidth;",
"  for (let i = 0; i < moving.length; i += 1) moving[i].style.removeProperty(\"animation\");",
"  void root.offsetWidth;",
"}",
""
].join("\n");
t = t.slice(0, start) + neu + t.slice(end);
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp3/ok3.txt", "restart rewritten", "utf8");
