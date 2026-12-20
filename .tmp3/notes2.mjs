import fs from "node:fs";
const p = "NOTES.md";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
if (t.includes("## 2026-12-20 转场重复失效")) { fs.writeFileSync(".tmp3/ok-notes2.txt", "skip", "utf8"); }
else {
  const add = [
    "",
    "## 2026-12-20 转场重复失效的根因",
    "- 症状：动效关闭 / 系统 reduce 时，第一次切页有淡入淡出，之后每次都是硬切。",
    "- 根因：`.tx__panel` 的「关闭动效」规则是 `animation: … !important`（transition.css:509、:523），而 `restart()` 里写的是不带 flag 的内联 `animation: none` —— 内联声明没有 important 就输给带 important 的样式表规则，等于没清，动画一直停在上一次的 `forwards` 末帧（opacity 0），于是第二次起壳子根本不可见。",
    "- 修法：`restart()` 先对 `getAnimations()` 逐个 `cancel()`（直接丢弃 CSS 动画，下一帧按样式表重建），再把内联清理改成 `style.setProperty('animation','none','important')` → `void offsetWidth` → `removeProperty`。",
    "- 探针教训：`deck.goTo()` 对「点当前页」是 no-op，用连点同一页去测重复转场会得到假阴性（动画对象都不变、startTime 不更新）。测重复必须换页。"
  ].join("\n");
  fs.writeFileSync(p, (t + add).replace(/\n/g, "\r\n"), "utf8");
  fs.writeFileSync(".tmp3/ok-notes2.txt", "notes added", "utf8");
}
