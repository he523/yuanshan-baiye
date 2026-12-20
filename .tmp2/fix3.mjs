import fs from "node:fs";
const p = "docs/TRANSITION.md";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const oldRow = "| `prefers-reduced-motion: reduce` | 完全不建遮罩，页面直接换 | `initDeck` 里 `apply()` 后立即 `onReveal()`；CSS 侧 `.tx { display: none }` |";
const newRow = "| `prefers-reduced-motion: reduce` | **保留遮罩，只保留淡入淡出**：无位移、无碎片、无错峰，140ms 淡入 / 60ms 停留 / 220ms 淡出 | `transition.ts` 里 `calm` 分支把母题切成 `cut`、把 `--tx-c/d/r` 覆盖为 140/60/220；CSS 的 reduce 分支关掉 `.tx__motif/.tx__edge/.tx__ticks/.tx__flash`，面板与铭牌只跑 `tx-fade-in/out` |";
if (!t.includes(oldRow)) throw new Error("row not found");
t = t.replace(oldRow, newRow);
t = t.replace("| 键盘 | 导航仍是原生 `<a>`，转场不劫持焦点、不移动焦点 | `tabindex` 未改动 |",
  "| 键盘 | 导航仍是原生 `<a>`，转场不劫持焦点、不移动焦点 | `tabindex` 未改动 |\n\n> **为什么 reduce 不是「直接切」**：Windows「辅助功能 → 视觉效果 → 动画效果」关闭、macOS「减弱动态效果」开启、以及不少企业镜像默认就是 reduce。若此时完全不给遮罩，用户看到的是「页面闪一下」，既没有转场语言、也无法判断方向。把「位移」去掉、只留「一次淡入遮罩」，既满足无位移的无障碍要求，又保住翻页的因果感。");
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp2/ok2.txt", "doc patched", "utf8");
