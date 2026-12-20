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
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=manual" });
await sleep(3200);
const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true }); return r.result.result && r.result.result.value; };
await ev("window.__done=false;window.__r=null;void 0");
await send("Runtime.evaluate", { expression: `(async()=>{
  const go = (h) => [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === h).click();
  const st = (e) => e.getAnimations().map(a => a.animationName + '/' + a.playState + '/' + Math.round(a.currentTime||0) + '/s=' + Math.round(a.startTime||0)).join(' ') || 'none';
  go('#more'); await new Promise(r => setTimeout(r, 1150));
  go('#index'); await new Promise(r => setTimeout(r, 1150));
  const rid = document.querySelector('.tx__ridge');
  const before = st(rid);
  // A: cancel only
  rid.getAnimations().forEach(a => a.cancel());
  const afterCancelImmediate = st(rid);
  await new Promise(r => requestAnimationFrame(r));
  const afterCancelFrame = st(rid);
  // B: inline none -> reflow -> remove
  rid.style.setProperty('animation', 'none', 'important');
  const mid = getComputedStyle(rid).animationName;
  void document.body.offsetWidth;
  rid.style.removeProperty('animation');
  const afterInline = st(rid);
  await new Promise(r => requestAnimationFrame(r));
  const afterInlineFrame = st(rid);
  // C: toggle data-motif
  const tx = document.querySelector('.tx');
  tx.removeAttribute('data-motif'); void tx.offsetWidth; tx.dataset.motif = 'ridge';
  await new Promise(r => requestAnimationFrame(r));
  const afterAttr = st(rid);
  window.__r = { before, afterCancelImmediate, afterCancelFrame, mid, afterInline, afterInlineFrame, afterAttr };
  window.__done = true;
})();void 0` });
for (let i = 0; i < 40; i++) { await sleep(200); if (await ev("window.__done===true")) break; }
const raw = await ev("JSON.stringify(window.__r)");
fs.writeFileSync(".tmp3/manual.json", raw || "null", "utf8");
ws.close();
