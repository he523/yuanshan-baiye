import fs from "node:fs";
const p = "src/styles/hero.css";
let t = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const pairs = [
  ["  --glass-zoom: 0.8;", "  --glass-zoom: 0.95;"],
  ["  --glass-bob: 9px;", "  --glass-bob: 27px;"],
  ["  .hero__glass { right: 1.6vw; width: min(34vw, 430px); --glass-bob: 7px; }",
   "  .hero__glass { right: 1.6vw; width: min(34vw, 430px); --glass-bob: 21px; }"],
];
for (const [a, b] of pairs) {
  if (!t.includes(a)) throw new Error("missing: " + a);
  t = t.replace(a, b);
}
fs.writeFileSync(p, t.replace(/\n/g, "\r\n"), "utf8");
fs.writeFileSync(".tmp3/ok2.txt", "hero tuned", "utf8");
