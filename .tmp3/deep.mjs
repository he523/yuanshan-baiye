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
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=deep" });
await sleep(3200);
const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true }); return r.result.result && r.result.result.value; };
await ev("window.__done=false;window.__r=null;void 0");
await send("Runtime.evaluate", { expression: `(async()=>{
  const go = (h) => [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === h).click();
  const dump = (tag) => {
    const els = [...document.querySelectorAll('.tx__ridge')];
    return { tag, n: els.length, rows: els.map(e => ({
      mark: e.__mark || 0,
      an: e.getAnimations().map(a => a.animationName + '/' + a.playState + '/' + Math.round(a.currentTime||0) + '/start=' + (a.startTime===null?'null':Math.round(a.startTime))).join(' '),
      cs: getComputedStyle(e).animationName + ' ' + getComputedStyle(e).animationDuration + ' ' + getComputedStyle(e).animationDelay,
      disp: getComputedStyle(e).display })),
      motif: document.querySelector('.tx').dataset.motif };
  };
  go('#more'); await new Promise(r => setTimeout(r, 1100));
  go('#index'); await new Promise(r => setTimeout(r, 120));
  const out = [];
  out.push(dump('pass0'));
  [...document.querySelectorAll('.tx__ridge')].forEach(e => { e.__mark = 1; });
  await new Promise(r => setTimeout(r, 1060));
  go('#index'); await new Promise(r => setTimeout(r, 120));
  out.push(dump('pass1'));
  await new Promise(r => setTimeout(r, 1060));
  go('#index'); await new Promise(r => setTimeout(r, 120));
  out.push(dump('pass2'));
  window.__r = out; window.__done = true;
})();void 0` });
for (let i = 0; i < 40; i++) { await sleep(200); if (await ev("window.__done===true")) break; }
fs.writeFileSync(".tmp3/deep.json", (await ev("JSON.stringify(window.__r)")) || "null", "utf8");
ws.close();
