import fs from "node:fs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = await (await fetch("http://127.0.0.1:9222/json/new?url=about:blank", { method: "PUT" })).json();
const ws = new WebSocket(j.webSocketDebuggerUrl);
await new Promise((res) => (ws.onopen = res));
let id = 0; const pending = new Map();
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.onmessage = (e) => { const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=ridge" });
await sleep(3200);
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result.result.value;
const out = {};
out.ridge = JSON.parse(await ev(`(async () => {
  const rows = [];
  for (let n = 0; n < 3; n++) {
    [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === '#index').click();
    await new Promise(r => setTimeout(r, 110));
    const els = [...document.querySelectorAll('.tx__ridge, .tx__rain, .tx__bar')];
    rows.push({ pass: n, motif: document.querySelector('.tx').dataset.motif,
      running: els.filter(e => e.getAnimations().some(a => a.playState === 'running')).length,
      total: els.length,
      names: [...new Set(els.flatMap(e => e.getAnimations().map(a => a.animationName)))].join(',') });
    await new Promise(r => setTimeout(r, 1060));
  }
  return JSON.stringify(rows);
})()`));
out.hero = JSON.parse(await ev(`(async () => {
  const card = document.querySelector('.hero__glass-card');
  const ys = [];
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 200));
    const tf = getComputedStyle(card).transform;
    const bob = getComputedStyle(document.querySelector('.hero__glass-bob')).translate;
    const m = tf.match(/matrix3d\\(([^)]+)\\)/);
    ys.push({ s: m ? +m[1].split(', ')[0] : null, bob: bob.split(' ')[1] });
  }
  const vals = ys.map(y => parseFloat(y.bob)).filter(v => !isNaN(v));
  return JSON.stringify({ scale: ys[0].s, bobMin: Math.min(...vals), bobMax: Math.max(...vals), n: vals.length });
})()`));
fs.writeFileSync(".tmp3/ridge-hero.json", JSON.stringify(out, null, 2), "utf8");
ws.close();
