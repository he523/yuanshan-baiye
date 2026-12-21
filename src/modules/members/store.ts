import { loadSiteConfig } from "../config";
import { normalizeMember, type Member, type MemberDraft, type MemberKind } from "./model";

export type StoreStatus = "cloud" | "demo" | "unconfigured";

export class MemberError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "MemberError";
    this.code = code;
  }
}

export type MemberPatch = Partial<MemberDraft>;

export interface MemberStore {
  status: StoreStatus;
  writable: boolean;
  /** 这一库能不能区分外援；旧库没有 kind 列时为 false。 */
  readonly supportsKind: boolean;
  list(): Promise<Member[]>;
  /** 只取人数，不传名单；首页与「山门」的数字用它，不触发整册加载。 */
  count(): Promise<number>;
  portrait(id: string): Promise<string | null>;
  portraits(ids: string[]): Promise<Map<string, string | null>>;
  /** 只取「谁有照片」的 id：名单不带 portrait，卡面先立住，图再按需补。 */
  portraitIndex(): Promise<Set<string>>;
  create(draft: MemberDraft, code: string, guildCode?: string): Promise<void>;
  update(id: string, patch: MemberPatch, code: string): Promise<void>;
  remove(id: string, code: string, phrase: string): Promise<void>;
}

type SupabaseConfig = { url: string; key: string };

const LIST_BASE = "id,name,role,power,explore,playstyle,online,joined,motto,created_at,updated_at";
/** school 列决定读 school 还是旧 weapon；kind 列决定这一库能不能把外援分开记。 */
const listFields = (school: boolean, kind: boolean): string =>
  LIST_BASE + (school ? ",school" : ",weapon") + (kind ? ",kind" : "");
const RPC = "/rest/v1/rpc/";
/* 云端表有没有 school 列：本标签页记住一次，避免每次进站都先发一条注定 400 的探测。
   否定结论带 6 小时时效：线上库补上列后不用清缓存，过期自动重探。 */
const SCHEMA_TTL = 6 * 60 * 60 * 1000;
const SCHEMA_KEY = "ys-members-columns";
const TABLE = "/rest/v1/members";

const ERROR_TEXT: Record<string, string> = {
  BAD_NAME: "角色名要 1–16 个字。",
  BAD_ROLE: "职位不在名册的范围内。",
  BAD_WEAPON: "流派名最多 12 个字。",
  BAD_SCHOOL: "武学流派不在名册的范围内。",
  BAD_NUMBER: "造诣只能是 0–99999 的数字。",
  BAD_PLAYSTYLE: "常玩标签不在范围内。",
  BAD_ONLINE: "在线时段最多 12 个字。",
  BAD_JOINED: "入伙年月格式不对。",
  BAD_MOTTO: "江湖签名最多 40 个字。",
  BAD_PORTRAIT: "形象照太大或格式不对，换一张试试。",
  BAD_CODE_FORMAT: "密语要 6–32 位。",
  BAD_CODE: "密语不对。再想想，或者问问社主。",
  BAD_GUILD_CODE: "入山暗号不对，去问社主要一个。",
  BAD_PHRASE: "辞行句还差一点，一字不差地再抄一遍。",
  NAME_TAKEN: "这个名字已经有人用了，换一个称呼吧。",
  ROSTER_FULL: "名册已满 200 人，先请社主清一清。",
  NOT_FOUND: "这一页已经从名册上取下了。",
  "Could not find the function": "云端还没装好名册函数，请社主重跑 supabase/schema.sql。",
  PGRST202: "云端还没装好名册函数，请社主重跑 supabase/schema.sql。",
  "permission denied": "云端权限没有配好，请社主检查 RLS 与 grant。",
  "duplicate key": "这个名字已经有人用了，换一个称呼吧。",
};

async function readError(res: Response): Promise<MemberError> {
  let raw = "";
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object") {
      const record = body as Record<string, unknown>;
      raw = String(record.message ?? record.error ?? record.hint ?? "");
    }
  } catch {
    /* non-JSON error body */
  }
  const hit = Object.keys(ERROR_TEXT).find((key) => raw.includes(key));
  if (hit) return new MemberError(hit, ERROR_TEXT[hit]);
  if (res.status === 401 || res.status === 403 || res.status === 404 && raw.includes("relation")) {
    return new MemberError("FORBIDDEN", "云端不让这次读写，检查 anon key 与表权限。");
  }
  if (res.status === 404) {
    return new MemberError("NOT_FOUND", "云端没有找到名册，可能还没执行 schema.sql。");
  }
  if (res.status >= 500) return new MemberError("SERVER", "云端暂时没有回应，过一会儿再试。");
  return new MemberError("HTTP", raw ? "云端说：" + raw : "请求没有成功（" + res.status + "）。");
}

async function readConfig(): Promise<SupabaseConfig | null> {
  const config = await loadSiteConfig();
  const url = config.supabaseUrl;
  const key = config.supabaseAnonKey;
  if (!/^https:\/\/[^\s]+$/i.test(url) || key.length < 20) return null;
  return { url, key };
}

function demoAllowed(): boolean {
  const host = location.hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]" || location.protocol === "file:";
  const flagged = new URLSearchParams(location.search).get("demo") === "1";
  return local || flagged;
}

function payloadOf(draft: MemberDraft, withPortrait: boolean, includeSchool = true): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    kind: draft.kind,
    name: draft.name.trim(),
    role: draft.role,
    weapon: draft.school.trim(),
    power: draft.power,
    explore: draft.explore,
    playstyle: draft.playstyle,
    online: draft.online.trim(),
    joined: draft.joined,
    motto: draft.motto.trim(),
  };
  if (includeSchool) payload.school = draft.school.trim();
  if (withPortrait && draft.portrait !== undefined) payload.portrait = draft.portrait ?? "";
  if (withPortrait && draft.portraitThumb !== undefined) payload.portrait_thumb = draft.portraitThumb ?? "";
  return payload;
}

/** 只送表单真正改动的字段，避免把空值当成新值写回去。 */
function patchOf(patch: MemberPatch, includeSchool = true): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.role !== undefined) payload.role = patch.role;
  if (patch.school !== undefined) {
    if (includeSchool) payload.school = patch.school.trim();
    payload.weapon = patch.school.trim();
  }
  if (patch.power !== undefined) payload.power = patch.power;
  if (patch.explore !== undefined) payload.explore = patch.explore;
  if (patch.playstyle !== undefined) payload.playstyle = patch.playstyle;
  if (patch.online !== undefined) payload.online = patch.online.trim();
  if (patch.joined !== undefined) payload.joined = patch.joined;
  if (patch.motto !== undefined) payload.motto = patch.motto.trim();
  if (patch.kind !== undefined) payload.kind = patch.kind;
  if ("portrait" in patch) payload.portrait = patch.portrait ?? "";
  if ("portraitThumb" in patch) payload.portrait_thumb = patch.portraitThumb ?? "";
  return payload;
}

/** 读回上次的探测结论：两列都在就永久记住；有缺失的 6 小时后重探，库补了列不用清缓存。 */
function readSchemaCache(): { school: boolean; kind: boolean } | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(SCHEMA_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object") return null;
    const record = body as Record<string, unknown>;
    if (record.s === true && record.k === true) return { school: true, kind: true };
    const at = Number(record.at);
    if (!Number.isFinite(at) || Date.now() - at > SCHEMA_TTL) return null;
    return { school: record.s === true, kind: record.k === true };
  } catch {
    return null;
  }
}

class CloudStore implements MemberStore {
  readonly status = "cloud" as const;
  readonly writable = true;
  #config: SupabaseConfig;
  #schoolColumn: boolean | null = null;
  #kindColumn: boolean | null = null;
  /* 形象照按 id 缓存在 store 层：名册卡面、详情、影集三处共用同一份，
     同一张 base64 不会因为三个界面各持一份缓存而被重复下载。 */
  #portraitCache = new Map<string, string | null>();
  #portraitPending = new Map<string, Promise<string | null>>();
  #portraitResolvers = new Map<string, { resolve: (value: string | null) => void; reject: (error: unknown) => void }>();
  #portraitQueue = new Set<string>();
  #portraitTimer = 0;
  #thumbColumn: boolean | null = null;
  #thumbCache = new Map<string, string | null>();
  #thumbPending = new Map<string, Promise<string | null>>();
  #thumbResolvers = new Map<string, { resolve: (value: string | null) => void; reject: (error: unknown) => void }>();
  #thumbQueue = new Set<string>();
  #thumbTimer = 0;

  constructor(config: SupabaseConfig) {
    this.#config = config;
    const cached = readSchemaCache();
    this.#schoolColumn = cached ? cached.school : null;
    this.#kindColumn = cached ? cached.kind : null;
  }

  /** 旧库没有 kind 列时前台不开放「外援登记」，免得外援被悄悄记成社众。 */
  get supportsKind(): boolean {
    return this.#kindColumn !== false;
  }

  #setColumns(school: boolean, kind: boolean): void {
    this.#schoolColumn = school;
    this.#kindColumn = kind;
    try {
      sessionStorage.setItem(SCHEMA_KEY, JSON.stringify({ s: school, k: kind, at: Date.now() }));
    } catch {
      /* 隐私模式下写不进去，只是退回每次探测一遍。 */
    }
  }

  /** 单次 REST 请求 5 秒；读请求最多重试一次，总预算封顶 10 秒。 */
  async #fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new MemberError("TIMEOUT", "云端 5 秒没有回应，请稍后重试。");
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  }

  /** 读请求超时再试一次（合计 ≤10 秒）；写请求不重试，免得重复入册。 */
  async #read(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    try {
      return await this.#fetch(input, init);
    } catch (error) {
      if (error instanceof MemberError && error.code === "TIMEOUT") return this.#fetch(input, init);
      throw error;
    }
  }

  #headers(): HeadersInit {
    return {
      apikey: this.#config.key,
      Authorization: "Bearer " + this.#config.key,
      "Content-Type": "application/json",
    };
  }

  /** 读请求把 anon key 放进查询串：不带自定义头，跨域 GET 就不会先发 OPTIONS。
      key 本来就是公开的（config.json），RLS 仍按 anon 角色裁决；写请求继续走头部。 */
  #publicUrl(url: string): string {
    return url + (url.includes("?") ? "&" : "?") + "apikey=" + encodeURIComponent(this.#config.key);
  }

  async #listAttempt(fields: string): Promise<{ response: Response; rows?: unknown }> {
    const url = this.#config.url + TABLE + "?select=" + fields + "&order=created_at.asc&limit=200";
    const response = await this.#read(this.#publicUrl(url), { cache: "no-store" });
    if (!response.ok) return { response };
    return { response, rows: await response.json() };
  }

  async list(): Promise<Member[]> {
    /* 不再先发探测：第一条 select 就带上已知（或推测）的列，400 时按 kind → school 退。
       新库一次成功；旧库最多三次，与原来「探测 2 次 + 列表 1 次」持平，但没有缓存时少一个 RTT。 */
    let useSchool = this.#schoolColumn !== false;
    let useKind = this.#kindColumn !== false;
    let attempt = await this.#listAttempt(listFields(useSchool, useKind));
    /* 缓存可能已经过期（库被回滚，或补列后还没重探）：按 kind → school 依次退。 */
    if (attempt.rows === undefined && attempt.response.status === 400) {
      if (useKind) {
        useKind = false;
        attempt = await this.#listAttempt(listFields(useSchool, false));
      }
      if (attempt.rows === undefined && attempt.response.status === 400 && useSchool) {
        useSchool = false;
        attempt = await this.#listAttempt(listFields(false, false));
      }
    }
    if (attempt.rows === undefined) throw await readError(attempt.response);
    /* 只在结论变化时写缓存，避免每次进站都把「否定结论」的 6 小时时效往后推。 */
    if (this.#schoolColumn !== useSchool || this.#kindColumn !== useKind) {
      this.#setColumns(useSchool, useKind);
    }
    const rows = attempt.rows;
    if (!Array.isArray(rows)) throw new MemberError("BAD_RESPONSE", "云端名册返回了看不懂的数据。");
    return rows
      .map((row) => (row && typeof row === "object" ? normalizeMember(row as Record<string, unknown>) : null))
      .filter((row): row is Member => row !== null);
  }

  async portrait(id: string): Promise<string | null> {
    return this.#portraitValue(id);
  }

  #portraitValue(id: string): Promise<string | null> {
    const cached = this.#portraitCache.get(id);
    if (cached !== undefined) return Promise.resolve(cached);
    const pending = this.#portraitPending.get(id);
    if (pending) return pending;
    const promise = new Promise<string | null>((resolve, reject) => {
      this.#portraitResolvers.set(id, { resolve, reject });
    });
    this.#portraitPending.set(id, promise);
    this.#portraitQueue.add(id);
    if (!this.#portraitTimer) {
      this.#portraitTimer = window.setTimeout(() => {
        this.#portraitTimer = 0;
        void this.#flushPortraits();
      }, 0);
    }
    return promise;
  }

  /** 同一轮事件里来自卡面、详情、影集的 id 合并成一条 in.(...)，最多 40 个一块。 */
  async #flushPortraits(): Promise<void> {
    const ids = Array.from(this.#portraitQueue);
    this.#portraitQueue.clear();
    for (let start = 0; start < ids.length; start += 40) {
      const chunk = ids.slice(start, start + 40);
      try {
        const found = await this.#portraitChunk(chunk);
        for (const id of chunk) {
          const value = found.get(id) ?? null;
          this.#portraitCache.set(id, value);
          this.#settlePortrait(id, value, null);
        }
      } catch (error) {
        for (const id of chunk) this.#settlePortrait(id, null, error);
      }
    }
  }

  #settlePortrait(id: string, value: string | null, error: unknown): void {
    const waiter = this.#portraitResolvers.get(id);
    this.#portraitResolvers.delete(id);
    this.#portraitPending.delete(id);
    if (!waiter) return;
    if (error) waiter.reject(error);
    else waiter.resolve(value);
  }

  /**
   * 批量取形象照：PostgREST 的 in.(...) 一次最多 40 个 id。
   * 单张请求先进入队列，由 #flushPortraits 合并后再发；已取到的 id 直接命中缓存。
   */
  async portraits(ids: string[]): Promise<Map<string, string | null>> {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length > 0)));
    const out = new Map<string, string | null>();
    await Promise.all(
      unique.map(async (id) => {
        out.set(id, await this.#thumbValue(id));
      }),
    );
    return out;
  }

  #thumbValue(id: string): Promise<string | null> {
    /* 迁移尚未执行时 portrait_thumb 列不存在：退回原图，保证上线不空墙。 */
    if (this.#thumbColumn === false) return this.#portraitValue(id);
    const cached = this.#thumbCache.get(id);
    if (cached !== undefined) return Promise.resolve(cached);
    const pending = this.#thumbPending.get(id);
    if (pending) return pending;
    const promise = new Promise<string | null>((resolve, reject) => {
      this.#thumbResolvers.set(id, { resolve, reject });
    });
    this.#thumbPending.set(id, promise);
    this.#thumbQueue.add(id);
    if (!this.#thumbTimer) {
      this.#thumbTimer = window.setTimeout(() => {
        this.#thumbTimer = 0;
        void this.#flushThumbs();
      }, 0);
    }
    return promise;
  }

  async #flushThumbs(): Promise<void> {
    const ids = Array.from(this.#thumbQueue);
    this.#thumbQueue.clear();
    for (let start = 0; start < ids.length; start += 40) {
      const chunk = ids.slice(start, start + 40);
      try {
        const found = await this.#thumbChunk(chunk);
        /* 迁移后旧记录 thumb 仍为空：回退原图，避免影集把有照片的人画成字印。 */
        const missing = chunk.filter((id) => (found.get(id) ?? null) === null);
        if (missing.length > 0) {
          const full = await this.#portraitChunk(missing);
          for (const id of missing) {
            const value = full.get(id) ?? null;
            found.set(id, value);
            this.#portraitCache.set(id, value);
          }
        }
        for (const id of chunk) {
          const value = found.get(id) ?? null;
          this.#thumbCache.set(id, value);
          this.#settleThumb(id, value, null);
        }
      } catch (error) {
        if (this.#thumbColumn === false) {
          for (const id of chunk) {
            try {
              const value = await this.#portraitValue(id);
              this.#thumbCache.set(id, value);
              this.#settleThumb(id, value, null);
            } catch (fullError) {
              this.#settleThumb(id, null, fullError);
            }
          }
        } else {
          for (const id of chunk) this.#settleThumb(id, null, error);
        }
      }
    }
  }

  #settleThumb(id: string, value: string | null, error: unknown): void {
    const waiter = this.#thumbResolvers.get(id);
    this.#thumbResolvers.delete(id);
    this.#thumbPending.delete(id);
    if (!waiter) return;
    if (error) waiter.reject(error);
    else waiter.resolve(value);
  }

  async #thumbChunk(chunk: string[]): Promise<Map<string, string | null>> {
    const found = new Map<string, string | null>();
    const filter = "id=in.(" + chunk.map((id) => encodeURIComponent(id)).join(",") + ")";
    const url = this.#config.url + TABLE + "?select=id,portrait_thumb&" + filter + "&limit=" + chunk.length;
    const response = await this.#read(this.#publicUrl(url), { cache: "no-store" });
    if (!response.ok) {
      if (response.status === 400) this.#thumbColumn = false;
      throw await readError(response);
    }
    this.#thumbColumn = true;
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) return found;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      if (typeof record.id !== "string") continue;
      const thumb = record.portrait_thumb;
      found.set(record.id, typeof thumb === "string" && thumb.length > 0 ? thumb : null);
    }
    return found;
  }

  async portraitIndex(): Promise<Set<string>> {
    const url = this.#config.url + TABLE + "?select=id&portrait=not.is.null&limit=200";
    try {
      const response = await this.#read(this.#publicUrl(url), { cache: "no-store" });
      if (!response.ok) return new Set();
      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) return new Set();
      const ids = new Set<string>();
      for (const row of rows) {
        if (row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string") {
          ids.add((row as { id: string }).id);
        }
      }
      return ids;
    } catch {
      return new Set();
    }
  }

  async #portraitChunk(chunk: string[]): Promise<Map<string, string | null>> {
    const found = new Map<string, string | null>();
    const filter = "id=in.(" + chunk.map((id) => encodeURIComponent(id)).join(",") + ")";
    const url = this.#config.url + TABLE + "?select=id,portrait&" + filter + "&limit=" + chunk.length;
    const response = await this.#read(this.#publicUrl(url), { cache: "no-store" });
    if (!response.ok) throw await readError(response);
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) return found;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      if (typeof record.id !== "string") continue;
      found.set(record.id, typeof record.portrait === "string" && record.portrait.length > 0 ? record.portrait : null);
    }
    return found;
  }

  async create(draft: MemberDraft, code: string, guildCode?: string): Promise<void> {
    const includeSchool = this.#schoolColumn !== false;
    const body = {
      p_payload: payloadOf(draft, true, includeSchool),
      p_code: code,
      p_guild_code: guildCode && guildCode.trim() ? guildCode.trim() : null,
    };
    try {
      await this.#rpc("member_create", body);
    } catch (error) {
      /* 旧库已有 school 列但白名单还是单流派：退回只写 weapon，读取端会从 weapon 还原。
         新库支持双选时不会走到这里。 */
      if (!includeSchool || !(error instanceof MemberError) || error.code !== "BAD_SCHOOL") throw error;
      await this.#rpc("member_create", {
        ...body,
        p_payload: { ...payloadOf(draft, true, false), school: "" },
      });
      this.#setColumns(false, this.#kindColumn === true);
    }
  }

  async update(id: string, patch: MemberPatch, code: string): Promise<void> {
    // 只把表单真正带上的字段送上去；portrait 的 undefined 表示保持原图。
    const includeSchool = this.#schoolColumn !== false;
    const body = { p_id: id, p_payload: patchOf(patch, includeSchool), p_code: code };
    try {
      await this.#rpc("member_update", body);
    } catch (error) {
      if (!includeSchool || !(error instanceof MemberError) || error.code !== "BAD_SCHOOL" || patch.school === undefined) throw error;
      await this.#rpc("member_update", {
        ...body,
        p_payload: { ...patchOf(patch, false), school: "" },
      });
      this.#setColumns(false, this.#kindColumn === true);
    }
    if ("portrait" in patch || "portraitThumb" in patch) {
      this.#portraitCache.delete(id);
      this.#thumbCache.delete(id);
    }
  }

  async remove(id: string, code: string, phrase: string): Promise<void> {
    await this.#rpc("member_delete", { p_id: id, p_code: code, p_phrase: phrase });
    this.#portraitCache.delete(id);
    this.#thumbCache.delete(id);
  }

  async #rpc(name: string, body: Record<string, unknown>): Promise<void> {
    const response = await this.#fetch(this.#config.url + RPC + name, {
      method: "POST",
      headers: { ...this.#headers(), Prefer: "return=minimal" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await readError(response);
  }

  /**
   * 轻量人数：只取 id 列，首页一个数字不该拉整册字段。
   * 用普通 GET（key 在查询串）而不是 HEAD + Prefer，避免跨域预检。
   */
  async count(): Promise<number> {
    const base = this.#config.url + TABLE + "?select=id&limit=200";
    const read = (filter: string) => this.#read(this.#publicUrl(base + filter), { cache: "no-store" });
    let response = this.#kindColumn === false ? await read("") : await read("&kind=eq.member");
    if (!response.ok && response.status === 400 && this.#kindColumn !== false) {
      if (this.#schoolColumn === true) this.#setColumns(true, false);
      response = await read("");
    }
    if (response.ok) {
      const rows: unknown = await response.json();
      if (Array.isArray(rows)) return rows.length;
    }
    const rows = await this.list();
    return rows.filter((member) => member.kind !== "ally").length;
  }
}

const DEMO_KEY = "ys-roster-v1";
export const DEMO_CODE = "yuanshan";

type LocalRecord = Member & { code: string };

const SEED: Array<Omit<LocalRecord, "id" | "code" | "portrait" | "created_at" | "kind"> & { kind?: MemberKind }> = [
  { name: "沈砚", role: "社主", school: "裂石·钧", power: 12800, explore: 9600, playstyle: ["百业战", "首领挑战"], online: "深夜", joined: "2023-12", motto: "刀要快，话要少，人要到。" },
  { name: "顾长风", role: "副社主", school: "鸣金·虹", power: 10400, explore: 8800, playstyle: ["货运经营", "闲趣生活"], online: "傍晚", joined: "2023-12", motto: "账要清，酒要温。" },
  { name: "白露", role: "执事", school: "牵丝·玉", power: 7200, explore: 11200, playstyle: ["探索收集", "闲趣生活"], online: "深夜", joined: "2024-01", motto: "先救跑得慢的。" },
  { name: "谢无咎", role: "社众", school: "破竹·尘", power: 9800, explore: 7400, playstyle: ["百业战", "探索收集"], online: "不定", joined: "2024-01", motto: "路是我埋的，别踩。" },
  { name: "江停云", role: "社众", school: "破竹·风", power: 8600, explore: 10600, playstyle: ["探索收集", "拍照游历"], online: "周末", joined: "2024-02", motto: "我先去看，你们再走。" },
  { name: "陆知雪", role: "执事", school: "牵丝·霖", power: 6900, explore: 9200, playstyle: ["闲趣生活", "拍照游历"], online: "傍晚", joined: "2024-02", motto: "别逞强，坐下。" },
  { name: "温九", role: "执事", school: "裂石·威", power: 7600, explore: 8300, playstyle: ["货运经营", "百业战"], online: "白日", joined: "2024-03", motto: "钱要花在刀刃上。" },
  { name: "阿箬", role: "社众", school: "破竹·鸢", power: 9100, explore: 6100, playstyle: ["百业战", "首领挑战"], online: "深夜", joined: "2024-03", motto: "拆得比埋得快。" },
  { name: "秦照", role: "社众", school: "鸣金·霆", power: 11700, explore: 5900, playstyle: ["百业战", "首领挑战"], online: "深夜", joined: "2024-04", motto: "跟我走，别回头。" },
  { name: "叶青崖", role: "社众", school: "鸣金·虹", power: 8300, explore: 9800, playstyle: ["探索收集", "拍照游历"], online: "周末", joined: "2024-04", motto: "山里有路，只是不好走。" },
  { name: "许棠", role: "社众", school: "牵丝·翊", power: 6400, explore: 8700, playstyle: ["闲趣生活", "首领挑战"], online: "傍晚", joined: "2024-05", motto: "药苦，命甜。" },
  { name: "裴照夜", role: "社众", school: "裂石·钧", power: 10200, explore: 6700, playstyle: ["百业战"], online: "深夜", joined: "2024-06", motto: "夜长，刀短。" },
  { name: "小满", role: "执事", school: "牵丝·玉", power: 5800, explore: 9400, playstyle: ["货运经营", "闲趣生活"], online: "白日", joined: "2024-06", motto: "短陌钱也是钱。" },
  { name: "闻人渡", role: "社众", school: "鸣金·霆", power: 7900, explore: 7900, playstyle: ["探索收集", "货运经营"], online: "不定", joined: "2024-07", motto: "过河先看水。" },
  { name: "苏合", role: "社众", school: "牵丝·霖", power: 5200, explore: 10100, playstyle: ["闲趣生活", "拍照游历"], online: "傍晚", joined: "2024-08", motto: "来了就是客。" },
  { name: "灰先生", role: "社众", school: "破竹·鸢", power: 4700, explore: 7200, playstyle: ["闲趣生活", "探索收集"], online: "深夜", joined: "2024-09", motto: "打不过就钓会儿鱼。" },
  { name: "云停", role: "外援", kind: "ally", school: "牵丝·霖", power: 6100, explore: 4300, playstyle: ["首领挑战", "闲趣生活"], online: "不定", joined: "2025-03", motto: "路过，搭把手。" },
  { name: "陆三更", role: "外援", kind: "ally", school: "破竹·尘", power: 8800, explore: 5200, playstyle: ["百业战", "探索收集"], online: "深夜", joined: "2025-06", motto: "灯亮着，我就来。" },
];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const uid = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "m-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
};

function seedRecords(): LocalRecord[] {
  return SEED.map((entry, index) => ({
    ...entry,
    kind: entry.kind ?? "member",
    id: uid(),
    portrait: null,
    code: DEMO_CODE,
    created_at: new Date(Date.UTC(2023, 11, 1 + index, 12)).toISOString(),
  }));
}

class LocalStore implements MemberStore {
  readonly status = "demo" as const;
  readonly writable = true;
  readonly supportsKind = true;

  #read(): LocalRecord[] | null {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(DEMO_KEY);
    } catch {
      return null;
    }
    if (!raw) return null;
    try {
      const body: unknown = JSON.parse(raw);
      if (!body || typeof body !== "object") return null;
      const members = (body as { members?: unknown }).members;
      if (!Array.isArray(members)) return null;
      return members
        .map((row) => (row && typeof row === "object" ? this.#normalize(row as Record<string, unknown>) : null))
        .filter((row): row is LocalRecord => row !== null);
    } catch {
      return null;
    }
  }

  #normalize(raw: Record<string, unknown>): LocalRecord | null {
    const base = normalizeMember(raw);
    if (!base) return null;
    return { ...base, code: typeof raw.code === "string" ? raw.code : "" };
  }

  #all(): LocalRecord[] {
    const current = this.#read();
    if (current) return current;
    const seed = seedRecords();
    this.#write(seed);
    return seed;
  }

  #write(records: LocalRecord[]): void {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify({ v: 1, members: records }));
    } catch {
      throw new MemberError("QUOTA", "这台设备的存储满了，撤掉一张形象照再试。");
    }
  }

  #requireCode(record: LocalRecord, code: string): void {
    if (!record.code || record.code !== code) {
      throw new MemberError("BAD_CODE", ERROR_TEXT.BAD_CODE);
    }
  }

  #requireUnique(records: LocalRecord[], name: string, except?: string): void {
    const wanted = name.trim().toLowerCase();
    if (records.some((record) => record.id !== except && record.name.trim().toLowerCase() === wanted)) {
      throw new MemberError("NAME_TAKEN", ERROR_TEXT.NAME_TAKEN);
    }
  }

  async count(): Promise<number> {
    return this.#all().filter((record) => record.kind !== "ally").length;
  }

  async list(): Promise<Member[]> {
    return clone(this.#all().map((record) => ({
      id: record.id,
      kind: record.kind,
      name: record.name,
      role: record.role,
      school: record.school,
      power: record.power,
      explore: record.explore,
      playstyle: record.playstyle,
      online: record.online,
      joined: record.joined,
      motto: record.motto,
      portrait: record.portrait ?? null,
      portraitThumb: record.portraitThumb ?? null,
      created_at: record.created_at,
    })));
  }

  async portrait(id: string): Promise<string | null> {
    return this.#all().find((record) => record.id === id)?.portrait ?? null;
  }

  async portraitIndex(): Promise<Set<string>> {
    return new Set(
      this.#all()
        .filter((record) => Boolean(record.portrait || record.portraitThumb))
        .map((record) => record.id),
    );
  }

  async portraits(ids: string[]): Promise<Map<string, string | null>> {
    const records = this.#all();
    const out = new Map<string, string | null>();
    for (const id of new Set(ids)) {
      const record = records.find((item) => item.id === id);
      out.set(id, record?.portraitThumb ?? record?.portrait ?? null);
    }
    return out;
  }

  async create(draft: MemberDraft, code: string): Promise<void> {
    if (code.length < 6 || code.length > 32) throw new MemberError("BAD_CODE_FORMAT", ERROR_TEXT.BAD_CODE_FORMAT);
    const records = this.#all();
    this.#requireUnique(records, draft.name);
    if (records.length >= 200) throw new MemberError("ROSTER_FULL", ERROR_TEXT.ROSTER_FULL);
    const next = records.concat({
      ...draft,
      name: draft.name.trim(),
      school: draft.school.trim(),
      online: draft.online.trim(),
      motto: draft.motto.trim(),
      portrait: draft.portrait ?? null,
      id: uid(),
      code,
      created_at: new Date().toISOString(),
    });
    this.#write(next);
  }

  async update(id: string, patch: MemberPatch, code: string): Promise<void> {
    const records = this.#all();
    const index = records.findIndex((record) => record.id === id);
    if (index < 0) throw new MemberError("NOT_FOUND", ERROR_TEXT.NOT_FOUND);
    this.#requireCode(records[index], code);
    const merged: LocalRecord = {
      ...records[index],
      ...patch,
      name: (patch.name ?? records[index].name).trim(),
      school: (patch.school ?? records[index].school).trim(),
      online: (patch.online ?? records[index].online).trim(),
      motto: (patch.motto ?? records[index].motto).trim(),
      portrait: "portrait" in patch ? patch.portrait ?? null : records[index].portrait ?? null,
    };
    this.#requireUnique(records, merged.name, id);
    const next = records.slice();
    next[index] = merged;
    this.#write(next);
  }

  async remove(id: string, code: string, phrase: string): Promise<void> {
    if (phrase.trim() !== "江湖路远，有缘再见") throw new MemberError("BAD_PHRASE", ERROR_TEXT.BAD_PHRASE);
    const records = this.#all();
    const index = records.findIndex((record) => record.id === id);
    if (index < 0) throw new MemberError("NOT_FOUND", ERROR_TEXT.NOT_FOUND);
    this.#requireCode(records[index], code);
    const next = records.slice();
    next.splice(index, 1);
    this.#write(next);
  }
}

class UnconfiguredStore implements MemberStore {
  readonly status = "unconfigured" as const;
  readonly writable = false;
  readonly supportsKind = false;
  async count(): Promise<number> {
    return SEED.filter((entry) => (entry.kind ?? "member") !== "ally").length;
  }
  async list(): Promise<Member[]> {
    return SEED.map((entry, index) => ({
      ...clone(entry),
      kind: entry.kind ?? "member",
      id: "seed-" + (index + 1),
      portrait: null,
      created_at: new Date(Date.UTC(2023, 11, 1 + index, 12)).toISOString(),
    }));
  }
  async portrait(): Promise<string | null> { return null; }
  async portraitIndex(): Promise<Set<string>> { return new Set(); }
  async portraits(ids: string[]): Promise<Map<string, string | null>> { return new Map(ids.map((id) => [id, null])); }
  async create(): Promise<void> { throw new MemberError("UNCONFIGURED", "云端名册还没接通。"); }
  async update(): Promise<void> { throw new MemberError("UNCONFIGURED", "云端名册还没接通。"); }
  async remove(): Promise<void> { throw new MemberError("UNCONFIGURED", "云端名册还没接通。"); }
}

let cached: Promise<MemberStore> | null = null;

export function loadMemberStore(): Promise<MemberStore> {
  if (!cached) {
    cached = (async () => {
      const config = await readConfig();
      if (config) return new CloudStore(config);
      if (demoAllowed()) return new LocalStore();
      return new UnconfiguredStore();
    })();
  }
  return cached;
}

export type { Member, MemberDraft };
