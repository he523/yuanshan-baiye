export const ROLES = ["社主", "副社主", "执事", "社众", "外援"] as const;
export type Role = (typeof ROLES)[number];

/* 名册分两册：本社同袍（member）与受邀外援（ally）。
   两册字段完全一致，只有这一列区别身份；外援的档位固定记作「外援」。 */
export type MemberKind = "member" | "ally";
export const ALLY_ROLE: Role = "外援";
/** PVE 常玩。 */
export const PLAY_PVE = ["百业战", "首领挑战", "探索收集", "闲趣生活", "货运经营", "拍照游历"] as const;
/** PVP 常玩：全部取自「同游 → 止戈」的八个入口，与游戏内名称一致。 */
export const PLAY_PVP = ["论剑", "争锋", "群策", "演武", "天下争鸣", "觉障林", "渡尘墟", "砺兵台"] as const;
export const PLAYS = [...PLAY_PVE, ...PLAY_PVP] as const;
export type Play = (typeof PLAYS)[number];
export const PVP_PLAYS: readonly string[] = PLAY_PVP;
export const isPvp = (play: string): boolean => PVP_PLAYS.includes(play);

/* 武学流派：按当前版本的四门十二流收录。
   图标用「流派单字印」：每个流派一个独立的字与门色，
   不依赖外部图标库，离线也能显示。 */
export const SCHOOL_FAMILIES = {
  mingjin: { label: "鸣金", tone: "#a9793f" },
  lieshi: { label: "裂石", tone: "#9a5845" },
  qiansi: { label: "牵丝", tone: "#5c7d69" },
  pozhu: { label: "破竹", tone: "#536b7d" },
} as const;

export type SchoolFamily = keyof typeof SCHOOL_FAMILIES;

export type SchoolInfo = {
  id: string;
  name: string;
  family: SchoolFamily;
  glyph: string;
  weapons: string;
  note: string;
};

export const SCHOOLS = [
  { id: "mingjin-hong", name: "鸣金·虹", family: "mingjin", glyph: "虹", weapons: "剑 · 枪", note: "剑意破势，虹光贯阵" },
  { id: "mingjin-ying", name: "鸣金·影", family: "mingjin", glyph: "影", weapons: "剑 · 枪", note: "影随剑走，进退无痕" },
  { id: "mingjin-ting", name: "鸣金·霆", family: "mingjin", glyph: "霆", weapons: "长枪", note: "枪出如霆，决狱悬锋" },
  { id: "lieshi-wei", name: "裂石·威", family: "lieshi", glyph: "威", weapons: "陌刀 · 枪", note: "陌刀压阵，威震山河" },
  { id: "lieshi-jun", name: "裂石·钧", family: "lieshi", glyph: "钧", weapons: "唐横刀", note: "横刀斩雪，十方破阵" },
  { id: "qiansi-yu", name: "牵丝·玉", family: "qiansi", glyph: "玉", weapons: "扇 · 伞", note: "扇起清风，伞落玉声" },
  { id: "qiansi-lin", name: "牵丝·霖", family: "qiansi", glyph: "霖", weapons: "扇 · 伞", note: "引魂成霖，药典回春" },
  { id: "qiansi-yi", name: "牵丝·翊", family: "qiansi", glyph: "翊", weapons: "扇 · 伞", note: "翊羽轻扬，攻守相生" },
  { id: "pozhu-feng", name: "破竹·风", family: "pozhu", glyph: "风", weapons: "双刀 · 绳镖", note: "双刃乘风，绳镖夺隙" },
  { id: "pozhu-chen", name: "破竹·尘", family: "pozhu", glyph: "尘", weapons: "绳镖 · 鞭", note: "尘烟扰阵，远势制敌" },
  { id: "pozhu-zun", name: "破竹·樽", family: "pozhu", glyph: "樽", weapons: "拳甲", note: "一樽烈酒，拳破千军" },
  { id: "pozhu-yuan", name: "破竹·鸢", family: "pozhu", glyph: "鸢", weapons: "手甲 · 重拳", note: "鸢飞戾天，重拳落岳" },
] as const satisfies readonly SchoolInfo[];

export type School = (typeof SCHOOLS)[number]["name"];

const SCHOOL_BY_NAME = new Map<string, SchoolInfo>(SCHOOLS.map((school) => [school.name, school]));

export const isSchool = (value: unknown): value is School =>
  typeof value === "string" && SCHOOL_BY_NAME.has(value);

export const schoolInfo = (value: string): SchoolInfo | undefined => SCHOOL_BY_NAME.get(value);

/** 双选流派以 " + " 连接；单个流派仍保持原样，兼容旧数据。 */
export const SCHOOL_SEPARATOR = " + ";
export const SCHOOL_LIMIT = 2;
const SCHOOL_SPLIT = /\s*\+\s*/;

/** 解析 0–2 个合法且不重复的流派；格式不对返回 null。 */
export function parseSchoolSelection(value: string): School[] | null {
  const raw = value.trim();
  if (!raw) return [];
  const parts = raw.split(SCHOOL_SPLIT).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 1 || parts.length > SCHOOL_LIMIT) return null;
  if (new Set(parts).size !== parts.length) return null;
  if (!parts.every(isSchool)) return null;
  return parts;
}

/** 宽松读取：坏数据当作未填写，供旧记录兜底。 */
export const splitSchools = (value: string): School[] => parseSchoolSelection(value) ?? [];

export function joinSchools(values: readonly string[]): string {
  const unique = Array.from(new Set(values.filter(isSchool))).slice(0, SCHOOL_LIMIT);
  return unique.join(SCHOOL_SEPARATOR);
}

/* 旧数据只有兵器名；按兵器归到最接近的流派，读出来不再显示「兵器未录」。 */
const LEGACY_SCHOOL: Array<[RegExp, School]> = [
  [/唐横刀|斩雪/, "裂石·钧"],
  [/陌刀|十方/, "裂石·威"],
  [/双刀/, "破竹·风"],
  [/绳镖|鞭/, "破竹·尘"],
  [/手甲|拳/, "破竹·鸢"],
  [/舞绫鼓|鼓/, "牵丝·翊"],
  [/扇/, "牵丝·玉"],
  [/伞/, "牵丝·霖"],
  [/枪/, "鸣金·霆"],
  [/剑/, "鸣金·虹"],
  [/刀/, "裂石·威"],
];

export function schoolFromLegacy(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  const parsed = parseSchoolSelection(raw);
  if (parsed && parsed.length) return joinSchools(parsed);
  if (isSchool(raw)) return raw;
  for (const [pattern, school] of LEGACY_SCHOOL) {
    if (pattern.test(raw)) return school;
  }
  return "";
}

export type Member = {
  id: string;
  kind: MemberKind;
  name: string;
  role: Role;
  school: string;
  power: number;
  explore: number;
  playstyle: Play[];
  online: string;
  joined: string;
  motto: string;
  /** undefined = 列表没有取这张照片；null = 没有形象照 */
  portrait?: string | null;
  /** 240x320 缩略图；undefined = 没取，null = 没有 */
  portraitThumb?: string | null;
  created_at?: string;
  /** 更新时间，用来给形象照做缓存版本号 */
  updatedAt?: string;
};

export type MemberDraft = {
  kind: MemberKind;
  name: string;
  role: Role;
  school: string;
  power: number;
  explore: number;
  playstyle: Play[];
  online: string;
  joined: string;
  motto: string;
  portrait?: string | null;
  portraitThumb?: string | null;
};

export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && (ROLES as readonly string[]).includes(value);

export const isPlay = (value: unknown): value is Play =>
  typeof value === "string" && (PLAYS as readonly string[]).includes(value);

const int = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(99999, Math.round(n))) : 0;
};

export function normalizeMember(raw: Record<string, unknown>): Member | null {
  const id = typeof raw.id === "string" ? raw.id : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name) return null;
  const plays = Array.isArray(raw.playstyle) ? raw.playstyle.filter(isPlay) : [];
  const explicitSchool = typeof raw.school === "string" ? raw.school.trim() : "";
  const parsedSchool = parseSchoolSelection(explicitSchool);
  const school = parsedSchool && parsedSchool.length
    ? joinSchools(parsedSchool)
    : schoolFromLegacy(typeof raw.weapon === "string" ? raw.weapon : "");
  return {
    id,
    kind: raw.kind === "ally" ? "ally" : "member",
    name,
    role: isRole(raw.role) ? raw.role : "社众",
    school,
    power: int(raw.power),
    explore: int(raw.explore),
    playstyle: Array.from(new Set(plays)),
    online: typeof raw.online === "string" ? raw.online : "",
    joined: typeof raw.joined === "string" ? raw.joined : "",
    motto: typeof raw.motto === "string" ? raw.motto : "",
    portrait: "portrait" in raw
      ? (typeof raw.portrait === "string" && raw.portrait.length > 0 ? raw.portrait : null)
      : undefined,
    portraitThumb: "portrait_thumb" in raw
      ? (typeof raw.portrait_thumb === "string" && raw.portrait_thumb.length > 0 ? raw.portrait_thumb : null)
      : undefined,
    created_at: typeof raw.created_at === "string" ? raw.created_at : undefined,
    updatedAt: typeof raw.updated_at === "string" ? raw.updated_at : undefined,
  };
}

export const joinedLabel = (value: string): string => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  return match ? `${match[1]}.${match[2]}` : "";
};

/** 出问题时该高亮哪一栏。 */
export type DraftField = "name" | "role" | "school" | "playstyle" | "motto" | "joined" | "portrait";

export interface DraftIssue {
  message: string;
  field: DraftField;
}

/** 客户端先挡一遍，服务端仍会再验一次。field 决定红哪一栏，别一股脑算到角色名头上。 */
export function draftProblem(draft: MemberDraft, mode: "create" | "edit"): DraftIssue | null {
  const name = draft.name.trim();
  if (name.length < 1) return { message: "先写一个角色名。", field: "name" };
  if ([...name].length > 16) return { message: "角色名最多 16 个字。", field: "name" };
  if (!isRole(draft.role)) return { message: "职位不在名册的范围内。", field: "role" };
  if (draft.school.trim()) {
    const parts = draft.school.trim().split(SCHOOL_SPLIT).filter(Boolean);
    if (parts.length > SCHOOL_LIMIT) return { message: "武学流派最多选两个。", field: "school" };
    const selection = parseSchoolSelection(draft.school);
    if (!selection || selection.length === 0) return { message: "武学流派不在名册的范围内。", field: "school" };
  }
  if (draft.playstyle.length < 1) return { message: "至少选一项常玩。", field: "playstyle" };
  if (draft.motto.length > 40) return { message: "江湖签名最多 40 个字。", field: "motto" };
  if (draft.joined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.joined)) return { message: "入伙年月格式不对。", field: "joined" };
  if (mode === "create" && draft.portrait && draft.portrait.length > 300000) return { message: "形象照太大，换一张小些的。", field: "portrait" };
  if (draft.portraitThumb && draft.portraitThumb.length > 30000) return { message: "缩略图太大，重新裁一次。", field: "portrait" };
  return null;
}

export const PHRASE = "江湖路远，有缘再见";

export const FILTER_ALL = "all";
