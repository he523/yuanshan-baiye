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
await send("Page.navigate", { url: "http://127.0.0.1:5177/?probe=why" });
await sleep(3200);
const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true }); return r.result.result && r.result.result.value; };
await ev("window.__done=false;window.__r=null;void 0");
await send("Runtime.evaluate", { expression: `(async()=>{
  const go = (h) => [...document.querySelectorAll('[data-nav]')].find(x => x.getAttribute('href') === h).click();
  go('#more'); await new Promise(r => setTimeout(r, 1100));
  go('#index'); await new Promise(r => setTimeout(r, 110));
  const rid = document.querySelector('.tx__ridge');
  const first = { html: rid.outerHTML.slice(0, 160), matches: rid.matches('.tx__motif > i'),
    parent: rid.parentElement.className, tag: rid.tagName,
    anims: rid.getAnimations().map(a => a.animationName + ':' + a.playState).join(','),
    subtreeAnims: rid.getAnimations({ subtree: true }).length,
    cs: getComputedStyle(rid).animationName + '|' + getComputedStyle(rid).clipPath.slice(0, 30) };
  await new Promise(r => setTimeout(r, 1060));
  go('#index'); await new Promise(r => setTimeout(r, 110));
  const rid2 = document.querySelector('.tx__ridge');
  const second = { anims: rid2.getAnimations().map(a => a.animationName + ':' + a.playState + ':' + Math.round(a.currentTime||0)).join(','),
    subtree: rid2.getAnimations({subtree:true}).map(a=>a.animationName+':'+a.playState).join(','),
    cs: getComputedStyle(rid2).animationName, count: document.querySelectorAll('.tx__ridge').length };
  window.__r = { first, second }; window.__done = true;
})();void 0` });
for (let i = 0; i < 40; i++) { await sleep(200); if (await ev("window.__done===true")) break; }
const raw = await ev("JSON.stringify(window.__r)");
fs.writeFileSync(".tmp3/why.json", raw || "null", "utf8");
ws.close();
