// Cloudflare Worker: a narrow reverse proxy for the Supabase REST API.
// Optional fallback for networks where the project API host is unreachable;
// if https://<ref>.supabase.co/rest/v1 works, call it directly instead.

const SUPABASE_ORIGIN = "https://zmjgwrbijksrfgibbzgc.supabase.co";

const ALLOW_HEADERS = [
  "apikey",
  "authorization",
  "content-type",
  "accept",
  "prefer",
  "accept-profile",
  "content-profile",
  "x-client-info",
  "x-supabase-api-version"
].join(", ");

const EXPOSE_HEADERS = "content-range, content-profile, x-client-info";

function origins(env) {
  const raw = (env && env.ALLOWED_ORIGINS) || "";
  const list = raw.split(",").map(function (item) { return item.trim(); }).filter(Boolean);
  if (list.length) return list;
  return ["https://he523.github.io"];
}

function originAllowed(origin, env) {
  if (!origin) return true;
  if (origins(env).indexOf(origin) !== -1) return true;
  try {
    const url = new URL(origin);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  } catch (error) {
    return false;
  }
}

function cors(origin, env) {
  const headers = new Headers();
  if (origin && originAllowed(origin, env)) headers.set("Access-Control-Allow-Origin", origin);
  else if (!origin) headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, POST, PATCH, DELETE, OPTIONS");
  headers.set("Access-Control-Allow-Headers", ALLOW_HEADERS);
  headers.set("Access-Control-Expose-Headers", EXPOSE_HEADERS);
  headers.set("Access-Control-Max-Age", "86400");
  return headers;
}

function reply(status, payload, origin, env) {
  const headers = cors(origin, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(payload), { status: status, headers: headers });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = originAllowed(origin, env);

    if (request.method === "OPTIONS") {
      if (!allowed) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors(origin, env) });
    }

    if (!allowed) return reply(403, { message: "origin not allowed" }, origin, env);

    const url = new URL(request.url);
    if (url.pathname === "/__health") {
      return reply(200, { ok: true, service: "yuanshan-api", upstream: SUPABASE_ORIGIN }, origin, env);
    }

    if (url.pathname !== "/rest/v1" && url.pathname.indexOf("/rest/v1/") !== 0) {
      return reply(404, { message: "only /rest/v1 is proxied" }, origin, env);
    }

    const target = new URL(url.pathname + url.search, SUPABASE_ORIGIN);
    const headers = new Headers(request.headers);
    const strip = [
      "host", "origin", "referer",
      "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor",
      "x-forwarded-for", "x-real-ip",
      "content-length", "connection", "keep-alive", "transfer-encoding", "upgrade"
    ];
    strip.forEach(function (name) { headers.delete(name); });

    const init = { method: request.method, headers: headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;

    let upstream;
    try {
      upstream = await fetch(target.toString(), init);
    } catch (error) {
      return reply(502, { message: "upstream unreachable" }, origin, env);
    }

    const out = new Headers();
    upstream.headers.forEach(function (value, key) {
      const name = key.toLowerCase();
      if (name === "content-encoding" || name === "content-length" || name === "transfer-encoding" || name === "connection") return;
      out.set(key, value);
    });
    cors(origin, env).forEach(function (value, key) { out.set(key, value); });
    out.set("Cache-Control", "no-store");

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: out
    });
  }
};
