import fs from "node:fs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = await (await fetch("http://127.0.0.1:9222/json/new?url=about:blank", { method: "PUT" })).json();
const ws = new WebSocket(j.webSocketDebuggerUrl);
await new Promise((res) => (ws.onopen = res));
let id = 0; const pending = new Map();
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.onmessage = (e) => { const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
await send("Page.enable"); await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('ys-fx','on')}catch(e){}" });
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=sweep" });
await sleep(3200);
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result.result.value;
const rows = JSON.parse(await ev(`(async () => {
  const rows = [];
  const seq = ['#intel', '#roster', '#world', '#media', '#more', '#index'];
  const probeOf = {
    ridge: '.tx__ridge--a', blade: '.tx__slash', plate: '.tx__plate',
    ink: '.tx__ring', film: '.tx__strip', gate: '.tx__leaf--l',
  };
  for (const href of seq) {
    const a = [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === href);
    a.click();
    await new Promise(r => setTimeout(r, 90));
    const t = document.querySelector('.tx');
    const p = document.querySelector('.tx__panel');
    const sel = probeOf[t.dataset.motif];
    const el = sel ? document.querySelector(sel) : null;
    const running = (e) => e ? e.getAnimations().filter(x => x.playState === 'running').map(x => x.animationName).join(',') : 'none';
    rows.push({ href, motif: t.dataset.motif, panel: running(p), child: running(el), screen: document.querySelector('.screen.is-active').id });
    await new Promise(r => setTimeout(r, 800));
  }
  return JSON.stringify(rows);
})()`));
fs.writeFileSync(".tmp3/sweep.json", JSON.stringify(rows, null, 2), "utf8");
ws.close();
