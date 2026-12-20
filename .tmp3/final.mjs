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
const HEAD = "(()=>{const t=document.querySelector('.tx');const cs=t?getComputedStyle(t):null;return JSON.stringify({fx:document.documentElement.dataset.fx,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,tx:cs?cs.display:'none'})})()";
const PK = "(()=>{const t=document.querySelector('.tx');const cs=t?getComputedStyle(t):null;const sc=document.querySelector('.screen.is-active');const so=sc?+getComputedStyle(sc).opacity:1;const to=cs&&cs.display!=='none'?+cs.opacity:0;return +(to+so).toFixed(3)})()";
const pairs = ["#intel", "#roster", "#world", "#media", "#more", "#index"];
const run = async (label, media, url) => {
  const { ws, send, ev } = await open();
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: media }] });
  await send("Page.navigate", { url });
  await sleep(2200);
  await ev("try{localStorage.clear()}catch(e){};1");
  await send("Page.navigate", { url });
  await sleep(2600);
  const head = JSON.parse((await ev(HEAD)) || "{}");
  const rows = [];
  for (const h of pairs) {
    await ev("window.__s=[];window.__done=false;void 0");
    await send("Runtime.evaluate", { expression: `(async()=>{
      const a=[...document.querySelectorAll('[data-nav]')].find(x=>x.getAttribute('href')==='${h}');
      a.click();
      const out=[];
      for(let i=0;i<10;i++){ out.push(${PK}); await new Promise(r=>setTimeout(r,30)); }
      window.__s=out; window.__done=true; })();void 0` });
    for (let i = 0; i < 30; i++) { await sleep(60); if (await ev("window.__done===true")) break; }
    const s = JSON.parse((await ev("JSON.stringify(window.__s)")) || "[]");
    const spread = s.length ? +(Math.max(...s) - Math.min(...s)).toFixed(2) : -1;
    rows.push({ to: h, spread, s });
    await sleep(700);
  }
  ws.close();
  return { label, head, rows };
};
const calm = await run("calm", "reduce", "http://127.0.0.1:5177/?v=f1");
const fxon = await run("fxon", "reduce", "http://127.0.0.1:5177/?fx=on&v=f1");
const normal = await run("normal", "no-preference", "http://127.0.0.1:5177/?v=f2");
fs.writeFileSync(".tmp3/final.json", JSON.stringify({ calm, fxon, normal }, null, 1), "utf8");
