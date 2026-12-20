import fs from "node:fs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open() {
  const j = await (await fetch("http://127.0.0.1:9222/json/new?url=about:blank", { method: "PUT" })).json();
  const ws = new WebSocket(j.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  ws.onmessage = (e) => { const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  return { ws, send, ev: async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true }); if (!r.result.result) return null; return r.result.result.value; } };
}
const PK = "(()=>{const p=document.querySelector('.tx__panel');const o=p?+getComputedStyle(p).opacity:null;const on=document.documentElement.classList.contains('is-txing')?1:0;return JSON.stringify([o,on])})()";
const pairs = ["#intel", "#roster", "#world", "#media", "#more", "#index"];
const run = async (label, media, pref) => {
  const { ws, send, ev } = await open();
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: media }] });
  await send("Page.navigate", { url: "http://127.0.0.1:5177/?v=" + label });
  await sleep(1900);
  await ev(`localStorage.setItem('ys-fx','${pref}');1`);
  await send("Page.navigate", { url: "http://127.0.0.1:5177/?v=" + label });
  await sleep(2500);
  const head = await ev("JSON.stringify({fx:document.documentElement.dataset.fx,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches})");
  const rows = [];
  for (const h of pairs) {
    await ev("window.__s=[];window.__done=false;void 0");
    await send("Runtime.evaluate", { expression: `(async()=>{
      const a=[...document.querySelectorAll('[data-nav]')].find(x=>x.getAttribute('href')==='${h}');
      a.click();
      const out=[];
      for(let i=0;i<16;i++){ out.push(${PK}); await new Promise(r=>setTimeout(r,55)); }
      window.__s=out; window.__done=true; })();void 0` });
    for (let i = 0; i < 40; i++) { await sleep(60); if (await ev("window.__done===true")) break; }
    const raw = JSON.parse((await ev("JSON.stringify(window.__s)")) || "[]").map((x) => JSON.parse(x));
    const op = raw.map((x) => x[0]).filter((x) => x !== null);
    const onN = raw.reduce((n, x) => n + x[1], 0);
    rows.push({ to: h, panel: op.length ? op.map((v) => v.toFixed(2)).join(" ") : "n/a", onN });
    await sleep(600);
  }
  ws.close();
  return { label, head: JSON.parse(head), rows };
};
const out = {};
out.offNormal = await run("offNormal", "no-preference", "off");
out.offReduce = await run("offReduce", "reduce", "off");
out.calm = await run("calm", "reduce", "auto");
out.fxon = await run("fxon", "reduce", "on");
fs.writeFileSync(".tmp3/final3.json", JSON.stringify(out, null, 1), "utf8");
