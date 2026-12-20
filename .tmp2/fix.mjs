import fs from "node:fs";
const p = "src/modules/transition.ts";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
t = t.replace('import { prefersReducedMotion } from "./util";`r`n`r`nexport type TurnDir', 'import { prefersReducedMotion } from "./util";\n\nexport type TurnDir');
t = t.replace(
  '  root.dataset.motif = MOTIF[spec.to.id] || "ridge";\n  root.dataset.dir = spec.dir;',
  '  /* calm requesters get the same cover without any travel: a plain fade veil */\n  const calm = prefersReducedMotion();\n  const c = calm ? 140 : C;\n  const d = calm ? 60 : D;\n  const r = calm ? 220 : R;\n  root.dataset.motif = calm ? "cut" : MOTIF[spec.to.id] || "ridge";\n  root.dataset.dir = spec.dir;\n  root.style.setProperty("--tx-c", c + "ms");\n  root.style.setProperty("--tx-d", d + "ms");\n  root.style.setProperty("--tx-r", r + "ms");'
);
t = t.replace(
  "  tCommit = window.setTimeout(fireCommit, C + LAG);\n  tReveal = window.setTimeout(fireReveal, C + D + LAG);\n  tEnd = window.setTimeout(finish, C + D + R + LAG * 2);",
  "  tCommit = window.setTimeout(fireCommit, c + LAG);\n  tReveal = window.setTimeout(fireReveal, c + d + LAG);\n  tEnd = window.setTimeout(finish, c + d + r + LAG * 2);"
);
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
const out = t.split("\n").filter((l) => /calm|prefersReducedMotion|timeout\(fire|dataset\.motif|setProperty\("--tx/.test(l));
fs.writeFileSync(".tmp2/ts-check.txt", out.join("\n"), "utf8");
