import fs from "node:fs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = await (await fetch("http://127.0.0.1:9222/json/new?url=about:blank", { method: "PUT" })).json();
const ws = new WebSocket(j.webSocketDebuggerUrl);
await new Promise((res) => (ws.onopen = res));
let id = 0; const pending = new Map();
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.onmessage = (e) => { const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
await send("Page.enable"); await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('ys-fx','off')}catch(e){}" });
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=3" });
await sleep(3000);
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result.result.value;
const expr = `(async () => {
  const sample = () => {
    const t = document.querySelector('.tx');
    const p = document.querySelector('.tx__panel');
    return {
      t: Math.round(performance.now() - t0),
      act: document.querySelector('.screen.is-active')?.id,
      tx: t ? (t.className + '|' + (t.dataset.motif||'') + '|' + (t.dataset.dir||'')) : 'none',
      txing: document.documentElement.classList.contains('is-txing'),
      op: p ? getComputedStyle(p).opacity : null,
      an: p ? p.getAnimations().map(a => a.animationName + ':' + a.playState + ':' + Math.round(a.currentTime||0)).join(' ') : '',
    };
  };
  const rows = [];
  const t0 = performance.now();
  const clicks = ['#intel', '#roster', '#world'];
  for (const href of clicks) {
    const a = [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === href);
    a.click();
    for (let k = 0; k < 4; k++) { await new Promise(r => setTimeout(r, 60)); rows.push({ click: href, ...sample() }); }
    await new Promise(r => setTimeout(r, 500));
    rows.push({ click: href, done: true, ...sample() });
  }
  return JSON.stringify(rows);
})()`;
const rows = JSON.parse(await ev(expr));
fs.writeFileSync(".tmp3/timeline.json", JSON.stringify(rows, null, 2), "utf8");
ws.close();
