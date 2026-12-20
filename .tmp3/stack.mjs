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
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=stack" });
await sleep(3200);
const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true }); return r.result.result && r.result.result.value; };
await ev("window.__done=false;window.__r=null;window.__log=[];void 0");
await send("Runtime.evaluate", { expression: `(async()=>{
  const go = (h) => [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === h).click();
  go('#more'); await new Promise(r => setTimeout(r, 1150));
  go('#index'); await new Promise(r => setTimeout(r, 1150));
  const log = [];
  const rid = () => document.querySelector('.tx__ridge--a');
  const ok = (a) => a && a.animationName === 'tx-ridge-rise';
  const of = Animation.prototype.finish, oc = Animation.prototype.cancel, op = Animation.prototype.pause, ofs = Object.getOwnPropertyDescriptor(Animation.prototype, 'playbackRate');
  Animation.prototype.finish = function(){ if (ok(this)) log.push({ k: 'finish', t: performance.now()|0, stack: (new Error()).stack.split('\\n').slice(1,5).join(' <- ') }); return of.apply(this, arguments); };
  Animation.prototype.cancel = function(){ if (ok(this)) log.push({ k: 'cancel', t: performance.now()|0, stack: (new Error()).stack.split('\\n').slice(1,5).join(' <- ') }); return oc.apply(this, arguments); };
  Animation.prototype.pause = function(){ if (ok(this)) log.push({ k: 'pause', t: performance.now()|0, stack: (new Error()).stack.split('\\n').slice(1,5).join(' <- ') }); return op.apply(this, arguments); };
  const t0 = performance.now();
  go('#index');
  const samples = [];
  for (let i = 0; i < 14; i++) {
    await new Promise(r => setTimeout(r, 25));
    const a = rid().getAnimations()[0];
    if (a) samples.push({ t: (performance.now()-t0)|0, s: a.playState, ct: Math.round(a.currentTime||0), st: a.startTime===null?null:Math.round(a.startTime), cf: a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming().progress });
  }
  window.__r = { log, samples };
  window.__done = true;
})();void 0` });
for (let i = 0; i < 40; i++) { await sleep(200); if (await ev("window.__done===true")) break; }
fs.writeFileSync(".tmp3/stack.json", (await ev("JSON.stringify(window.__r)")) || "null", "utf8");
ws.close();
