import fs from "node:fs";
const p = "src/modules/transition.ts";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const anchor = '  for (let i = 0; i < moving.length; i += 1) moving[i].style.removeProperty("animation");\n  void root.offsetWidth;\n}';
if (!t.includes(anchor)) throw new Error("anchor missing");
const neu = '  for (let i = 0; i < moving.length; i += 1) moving[i].style.removeProperty("animation");\n  void root.offsetWidth;\n  const dbg = moving.filter((el) => el.classList.contains("tx__ridge"));\n  (window as unknown as Record<string, unknown>).__dbg = {\n    moving: moving.length,\n    ridge: dbg.length,\n    ridgeAn: dbg.map((el) => el.getAnimations().map((a) => a.playState).join("|")),\n    motif: (root as HTMLElement).dataset.motif,\n  };\n}';
t = t.replace(anchor, neu);
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp3/ok5.txt", "debug hook in", "utf8");
