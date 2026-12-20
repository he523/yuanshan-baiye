/* 站点配置只读一次：音频与名册共享同一个请求，避免重复拉 config.json。 */
export type SiteConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  bgm: string;
};

const EMPTY: SiteConfig = { supabaseUrl: "", supabaseAnonKey: "", bgm: "" };
let pending: Promise<SiteConfig> | null = null;

export function loadSiteConfig(): Promise<SiteConfig> {
  if (!pending) {
    pending = (async (): Promise<SiteConfig> => {
      try {
        const response = await fetch(new URL("config.json", document.baseURI).href, { cache: "no-store" });
        if (!response.ok) return EMPTY;
        const body: unknown = await response.json();
        if (!body || typeof body !== "object") return EMPTY;
        const record = body as Record<string, unknown>;
        return {
          supabaseUrl: String(record.supabaseUrl ?? "").trim().replace(/\/+$/, ""),
          supabaseAnonKey: String(record.supabaseAnonKey ?? "").trim(),
          bgm: String(record.bgm ?? "").trim(),
        };
      } catch {
        return EMPTY;
      }
    })();
  }
  return pending;
}
