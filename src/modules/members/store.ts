import { loadSiteConfig } from "../config";
import { normalizeMember, type Member, type MemberDraft } from "./model";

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
  list(): Promise<Member[]>;
  portrait(id: string): Promise<string | null>;
  portraits(ids: string[]): Promise<Map<string, string | null>>;
  create(draft: MemberDraft, code: string, guildCode?: string): Promise<void>;
  update(id: string, patch: MemberPatch, code: string): Promise<void>;
  remove(id: string, code: string, phrase: string): Promise<void>;
}

type SupabaseConfig = { url: string; key: string };

const LIST_FIELDS = "id,name,role,school,power,explore,playstyle,online,joined,motto,created_at,updated_at";
const LEGACY_LIST_FIELDS = "id,name,role,weapon,power,explore,playstyle,online,joined,motto,created_at,updated_at";
const RPC = "/rest/v1/rpc/";
/* 云端表有没有 school 列：本标签页记住一次，避免每次进站都先发一条注定 400 的探测。
   否定结论带 6 小时时效：线上库补上列后不用清缓存，过期自动重探。 */
const SCHEMA_TTL = 6 * 60 * 60 * 1000;
const SCHEMA_KEY = "ys-members-school-column";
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
  if ("portrait" in patch) payload.portrait = patch.portrait ?? "";
  return payload;
}

/** 读回上次的探测结论；否定结论过期或格式老旧时当作没记过，重探一次。 */
function readSchemaCache(): boolean | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(SCHEMA_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  if (raw === "1") return true;
  const cut = raw.indexOf(":");
  if (cut < 0) return null;
  const at = Number(raw.slice(cut + 1));
  if (!Number.isFinite(at) || Date.now() - at > SCHEMA_TTL) return null;
  return false;
}

class CloudStore implements MemberStore {
  readonly status = "cloud" as const;
  readonly writable = true;
  #config: SupabaseConfig;
  #schoolColumn: boolean | null = null;

  constructor(config: SupabaseConfig) {
    this.#config = config;
    this.#schoolColumn = readSchemaCache();
  }

  #setSchoolColumn(value: boolean): void {
    this.#schoolColumn = value;
    try {
      sessionStorage.setItem(SCHEMA_KEY, value ? "1" : "0:" + Date.now());
    } catch {
      /* 隐私模式下写不进去，只是退回每次探测一遍。 */
    }
  }

  /** 所有 REST 请求共用 8 秒超时，避免骨架屏无限转圈。 */
  async #fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new MemberError("TIMEOUT", "云端 8 秒没有回应，请稍后重试。");
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  }

  #headers(): HeadersInit {
    return {
      apikey: this.#config.key,
      Authorization: "Bearer " + this.#config.key,
      "Content-Type": "application/json",
    };
  }

  async #listAttempt(fields: string): Promise<{ response: Response; rows?: unknown }> {
    const url = this.#config.url + TABLE + "?select=" + fields + "&order=created_at.asc&limit=200";
    const response = await this.#fetch(url, { headers: this.#headers(), cache: "no-store" });
    if (!response.ok) return { response };
    return { response, rows: await response.json() };
  }

  async list(): Promise<Member[]> {
    /* 新装 schema 以 school 列为准，旧表只有 weapon。先用 school 探一次并记住结论，
       之后每条请求只走一种列。（旧实现固定先读 weapon：表里明明有 school 也永远读不到，
       双选流派只是靠 weapon 里顺手存的流派名兜回来的。） */
    const useSchool = this.#schoolColumn !== false;
    let attempt = await this.#listAttempt(useSchool ? LIST_FIELDS : LEGACY_LIST_FIELDS);
    if (attempt.rows !== undefined) this.#setSchoolColumn(useSchool);
    else if (attempt.response.status === 400) {
      const detail: unknown = await attempt.response.clone().json().catch(() => null);
      const text = JSON.stringify(detail);
      if (useSchool && (text.includes("school") || text.includes("updated_at"))) {
        attempt = await this.#listAttempt(LEGACY_LIST_FIELDS);
        if (attempt.rows !== undefined) this.#setSchoolColumn(false);
      }
    }
    if (attempt.rows === undefined) throw await readError(attempt.response);
    const rows = attempt.rows;
    if (!Array.isArray(rows)) throw new MemberError("BAD_RESPONSE", "云端名册返回了看不懂的数据。");
    return rows
      .map((row) => (row && typeof row === "object" ? normalizeMember(row as Record<string, unknown>) : null))
      .filter((row): row is Member => row !== null);
  }

  async portrait(id: string): Promise<string | null> {
    const map = await this.portraits([id]);
    return map.get(id) ?? null;
  }

  /**
   * 批量取形象照：PostgREST 的 in.(...) 一次最多 40 个 id。
   * 相比逐个 portrait()，16 人从 16 条连接降到 1 条；200 人从 200 条降到 5 条。
   * 分块并行发：串行时 200 人要等 5 个往返首尾相接，并行只等最慢的一块。
   */
  async portraits(ids: string[]): Promise<Map<string, string | null>> {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length > 0)));
    const chunks: string[][] = [];
    for (let start = 0; start < unique.length; start += 40) chunks.push(unique.slice(start, start + 40));
    const parts = await Promise.all(chunks.map((chunk) => this.#portraitChunk(chunk)));
    const out = new Map<string, string | null>();
    for (const part of parts) for (const [id, portrait] of part) out.set(id, portrait);
    for (const id of unique) if (!out.has(id)) out.set(id, null);
    return out;
  }

  async #portraitChunk(chunk: string[]): Promise<Map<string, string | null>> {
    const found = new Map<string, string | null>();
    const filter = "id=in.(" + chunk.map((id) => encodeURIComponent(id)).join(",") + ")";
    const url = this.#config.url + TABLE + "?select=id,portrait&" + filter + "&limit=" + chunk.length;
    const response = await this.#fetch(url, { headers: this.#headers(), cache: "no-store" });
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

  async #hasSchoolColumn(): Promise<boolean> {
    if (this.#schoolColumn !== null) return this.#schoolColumn;
    const url = this.#config.url + TABLE + "?select=school&limit=1";
    const response = await this.#fetch(url, { headers: this.#headers(), cache: "no-store" });
    if (response.ok) { this.#setSchoolColumn(true); return true; }
    if (response.status === 400 || response.status === 404) { this.#setSchoolColumn(false); return false; }
    throw await readError(response);
  }

  async create(draft: MemberDraft, code: string, guildCode?: string): Promise<void> {
    const includeSchool = await this.#hasSchoolColumn();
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
      this.#schoolColumn = false;
    }
  }

  async update(id: string, patch: MemberPatch, code: string): Promise<void> {
    // 只把表单真正带上的字段送上去；portrait 的 undefined 表示保持原图。
    const includeSchool = await this.#hasSchoolColumn();
    const body = { p_id: id, p_payload: patchOf(patch, includeSchool), p_code: code };
    try {
      await this.#rpc("member_update", body);
    } catch (error) {
      if (!includeSchool || !(error instanceof MemberError) || error.code !== "BAD_SCHOOL" || patch.school === undefined) throw error;
      await this.#rpc("member_update", {
        ...body,
        p_payload: { ...patchOf(patch, false), school: "" },
      });
      this.#schoolColumn = false;
    }
  }

  async remove(id: string, code: string, phrase: string): Promise<void> {
    await this.#rpc("member_delete", { p_id: id, p_code: code, p_phrase: phrase });
  }

  async #rpc(name: string, body: Record<string, unknown>): Promise<void> {
    const response = await this.#fetch(this.#config.url + RPC + name, {
      method: "POST",
      headers: { ...this.#headers(), Prefer: "return=minimal" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await readError(response);
  }
}

const DEMO_KEY = "ys-roster-v1";
export const DEMO_CODE = "yuanshan";

type LocalRecord = Member & { code: string };

const SEED: Array<Omit<LocalRecord, "id" | "code" | "portrait" | "created_at"> & { portrait?: null }> = [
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
];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const uid = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "m-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
};

function seedRecords(): LocalRecord[] {
  return SEED.map((entry, index) => ({
    ...entry,
    id: uid(),
    portrait: null,
    code: DEMO_CODE,
    created_at: new Date(Date.UTC(2023, 11, 1 + index, 12)).toISOString(),
  }));
}

class LocalStore implements MemberStore {
  readonly status = "demo" as const;
  readonly writable = true;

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

  async list(): Promise<Member[]> {
    return clone(this.#all().map((record) => ({
      id: record.id,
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
      created_at: record.created_at,
    })));
  }

  async portrait(id: string): Promise<string | null> {
    return this.#all().find((record) => record.id === id)?.portrait ?? null;
  }

  async portraits(ids: string[]): Promise<Map<string, string | null>> {
    const records = this.#all();
    const out = new Map<string, string | null>();
    for (const id of new Set(ids)) out.set(id, records.find((record) => record.id === id)?.portrait ?? null);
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
  async list(): Promise<Member[]> {
    return SEED.map((entry, index) => ({
      ...clone(entry),
      id: "seed-" + (index + 1),
      portrait: null,
      created_at: new Date(Date.UTC(2023, 11, 1 + index, 12)).toISOString(),
    }));
  }
  async portrait(): Promise<string | null> { return null; }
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
