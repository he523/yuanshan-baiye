import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://api.cloudflare.com/client/v4";
const SCRIPT = "yuanshan-api";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? "" : (process.argv[index + 1] || "");
}

function hasFlag(name) {
  return process.argv.indexOf(name) !== -1;
}

function fail(message) {
  console.error("x " + message);
  process.exit(1);
}

async function main() {
  let token = (process.env.CF_API_TOKEN || "").trim();
  if (!token) {
    try {
      token = (await readFile(path.join(ROOT, "_tmp/cf-token.txt"), "utf8")).trim();
    } catch (error) {
      token = "";
    }
  }
  if (!token) {
    fail("缺少 Cloudflare API Token。请把 scoped token 放到 _tmp/cf-token.txt，或设置 CF_API_TOKEN。");
  }

  const site = option("--site") || process.env.SITE_URL || "";
  const zoneArg = option("--zone") || process.env.CF_ZONE || "";
  const dryRun = hasFlag("--dry-run");

  const zones = await cf(token, "/zones?per_page=50");
  if (!Array.isArray(zones) || !zones.length) fail("这个 token 看不到任何 Cloudflare zone。");

  let zone = null;
  if (zoneArg) zone = zones.find(function (item) { return item.name === zoneArg; });
  if (!zone && site) {
    const host = new URL(site).hostname;
    zone = zones
      .filter(function (item) { return host === item.name || host.endsWith("." + item.name); })
      .sort(function (a, b) { return b.name.length - a.name.length; })[0] || null;
  }
  if (!zone && zones.length === 1) zone = zones[0];
  if (!zone) {
    console.error("可用 zone：");
    zones.forEach(function (item) { console.error("  - " + item.name); });
    fail("无法判断站点属于哪个 zone；请加 --zone example.com 或 --site https://your.domain。");
  }

  const siteHost = site ? new URL(site).hostname : zone.name;
  const base = siteHost.replace(/^www\./, "");
  const apiHost = "api." + base;
  const accountId = (zone.account && zone.account.id) || (await cf(token, "/accounts"))[0].id;

  const allowed = [];
  if (site) allowed.push(new URL(site).origin);
  ["https://" + zone.name, "https://www." + zone.name, "https://" + base, "https://www." + base, "https://he523.github.io"].forEach(function (item) {
    if (allowed.indexOf(item) === -1) allowed.push(item);
  });
  [5173, 5177, 4173, 4175].forEach(function (port) {
    ["http://localhost:" + port, "http://127.0.0.1:" + port].forEach(function (item) {
      if (allowed.indexOf(item) === -1) allowed.push(item);
    });
  });

  console.log("zone    " + zone.name + " (" + zone.id + ")");
  console.log("account " + accountId);
  console.log("worker  " + SCRIPT);
  console.log("host    " + apiHost);
  console.log("allow   " + allowed.join(", "));

  if (dryRun) {
    console.log("dry run: 未上传、未改 DNS。");
    return;
  }

  const source = await readFile(path.join(ROOT, "cloudflare/worker.js"), "utf8");
  const metadata = {
    main_module: "worker.js",
    bindings: [{ type: "plain_text", name: "ALLOWED_ORIGINS", text: allowed.join(",") }]
  };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("worker.js", new Blob([source], { type: "application/javascript+module" }), "worker.js");

  await cf(token, "/accounts/" + accountId + "/workers/scripts/" + SCRIPT, {
    method: "PUT",
    body: form
  });
  console.log("uploaded worker");

  let customDomain = true;
  try {
    await cf(token, "/accounts/" + accountId + "/workers/domains", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hostname: apiHost, service: SCRIPT, environment: "production" })
    });
    console.log("custom domain " + apiHost);
  } catch (error) {
    customDomain = false;
    console.warn("custom domain failed: " + error.message);
    console.warn("fallback: create proxied DNS + Worker route");
    await ensureDns(token, zone.id, apiHost);
    await ensureRoute(token, zone.id, apiHost);
  }

  const config = JSON.parse(await readFile(path.join(ROOT, "public/config.json"), "utf8"));
  let key = (config.supabaseAnonKey || "").trim();
  if (!key) {
    try {
      key = (await readFile(path.join(ROOT, "_tmp/supabase-anon.txt"), "utf8")).trim();
    } catch (error) {
      key = "";
    }
  }
  if (!key) {
    console.log("no anon key in public/config.json; skip live probe");
    return;
  }

  const url = "https://" + apiHost + "/rest/v1/members?select=id&limit=1";
  let last = "";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt) await new Promise(function (resolve) { setTimeout(resolve, 4000); });
    try {
      const response = await fetch(url, {
        headers: { apikey: key, Authorization: "Bearer " + key }
      });
      last = response.status + " " + (await response.text()).slice(0, 240);
      console.log("probe " + last);
      if (response.ok) break;
    } catch (error) {
      last = String(error && error.message ? error.message : error);
      console.log("probe waiting: " + last);
    }
  }

  console.log("proxy " + "https://" + apiHost);
  console.log("next: 把 public/config.json 的 supabaseUrl 改为 https://" + apiHost + "，然后 npm run build / 提交部署。");
  if (!customDomain && last.indexOf("200") !== 0) {
    console.warn("如果 probe 不是 200，检查 DNS 是否已代理、证书是否签发；必要时在 Cloudflare 里删除旧的 api 记录再重跑。");
  }
}

async function cf(token, pathname, init) {
  const headers = new Headers(init && init.headers ? init.headers : {});
  headers.set("Authorization", "Bearer " + token);
  const response = await fetch(API + pathname, Object.assign({}, init, { headers: headers }));
  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    payload = null;
  }
  if (!response.ok || !payload || payload.success === false) {
    const detail = payload && payload.errors && payload.errors.length
      ? payload.errors.map(function (item) { return item.code + " " + item.message; }).join("; ")
      : text.slice(0, 300);
    throw new Error(response.status + " " + detail);
  }
  return payload.result;
}

async function ensureDns(token, zoneId, host) {
  const records = await cf(token, "/zones/" + zoneId + "/dns_records?type=AAAA&name=" + encodeURIComponent(host));
  if (records.length) return;
  await cf(token, "/zones/" + zoneId + "/dns_records", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "AAAA", name: host, content: "100::", proxied: true, ttl: 1 })
  });
}

async function ensureRoute(token, zoneId, host) {
  const routes = await cf(token, "/zones/" + zoneId + "/workers/routes");
  const pattern = host + "/*";
  if (routes.some(function (item) { return item.pattern === pattern; })) return;
  await cf(token, "/zones/" + zoneId + "/workers/routes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pattern: pattern, script: SCRIPT })
  });
}

main().catch(function (error) {
  fail(error && error.message ? error.message : String(error));
});