import { readFile } from "node:fs/promises";

const configUrl = new URL("../public/config.json", import.meta.url);
const config = JSON.parse(await readFile(configUrl, "utf8"));

if (!config.supabaseUrl || !config.supabaseAnonKey) {
  console.log("config empty; skip");
  process.exit(0);
}

const base = String(config.supabaseUrl).replace(/\/+$/, "");
const key = String(config.supabaseAnonKey);
const response = await fetch(base + "/rest/v1/members?select=id&limit=1", {
  headers: { apikey: key, Authorization: "Bearer " + key },
});

console.log("Supabase keep-alive:", response.status);
if (!response.ok) {
  console.error(await response.text());
  process.exit(1);
}
