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
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=ridge3" });
await sleep(3200);
const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true }); const rr = r.result.result; return rr && rr.value; };
const runAsync = async (body, timeoutMs = 30000) => {
  await ev("window.__done=false;window.__err=null;window.__r=null;void 0");
  await send("Runtime.evaluate", { expression: "(async()=>{try{" + body + "}catch(e){window.__err=String(e&&e.stack||e)}window.__done=true})();void 0" });
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { await sleep(200); if (await ev("window.__done===true")) break; }
  const err = await ev("window.__err");
  if (err) throw new Error("page: " + err);
  return JSON.parse(await ev("JSON.stringify(window.__r)"));
};
const out = {};
out.ridge = await runAsync(`
  const go = (h) => [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === h).click();
  go('#more'); await new Promise(r => setTimeout(r, 1100));
  const rows = [];
  for (let n = 0; n < 3; n++) {
    go('#index');
    await new Promise(r => setTimeout(r, 110));
    const els = [...document.querySelectorAll('.tx__ridge, .tx__rain, .tx__bar')];
    rows.push({ pass: n, motif: document.querySelector('.tx').dataset.motif,
      running: els.filter(e => e.getAnimations().some(a => a.playState === 'running')).length,
      total: els.length,
      names: [...new Set(els.flatMap(e => e.getAnimations().map(a => a.animationName)))].join(',') });
    await new Promise(r => setTimeout(r, 1060));
  }
  window.__r = rows;
`);
out.hero = await runAsync(`
  const card = document.querySelector('.hero__glass-card');
  const bobEl = document.querySelector('.hero__glass-bob');
  const ys = [];
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 200));
    const m = getComputedStyle(card).transform.match(/matrix3d\\(([^)]+)\\)/);
    ys.push({ s: m ? parseFloat(m[1]) : null, bob: getComputedStyle(bobEl).translate });
  }
  const vals = ys.map(y => parseFloat(String(y.bob).split(' ')[1] || y.bob)).filter(v => !isNaN(v));
  window.__r = { scale: ys[0].s, bobMin: Math.min(...vals), bobMax: Math.max(...vals), n: vals.length };
`, 25000);
fs.writeFileSync(".tmp3/ridge-hero.json", JSON.stringify(out, null, 2), "utf8");
ws.close();
