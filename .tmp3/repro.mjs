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
await send("Page.navigate", { url: "http://127.0.0.1:5177/" });
await sleep(2500);
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true })).result.result.value;
await ev("localStorage.setItem('ys-fx','off');location.reload();1");
await sleep(3000);
const probe = `(()=>{const t=document.querySelector('.tx');const p=document.querySelector('.tx__panel');const cs=p?getComputedStyle(p):null;const anims=p?p.getAnimations().map(a=>a.animationName+':'+a.playState+':'+(a.currentTime|0)):[];return JSON.stringify({fx:document.documentElement.dataset.fx,motif:t?t.dataset.motif:null,on:t?t.className:null,txing:document.documentElement.classList.contains('is-txing'),op:cs?cs.opacity:null,anims})})()`;
const out = [];
for (let i = 0; i < 3; i++) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await sleep(80);
  out.push({ turn: i + 1, mid: await ev(probe) });
  await sleep(700);
  out.push({ turn: i + 1, after: await ev(probe), screen: await ev("document.querySelector('.screen.is-active').id") });
}
fs.writeFileSync(".tmp3/repro.json", JSON.stringify(out, null, 2), "utf8");
ws.close();
