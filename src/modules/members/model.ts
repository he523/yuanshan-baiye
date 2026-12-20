export const ROLES = ["社主", "副社主", "执事", "社众"] as const;
export type Role = (typeof ROLES)[number];

export const PLAYS = ["百业战", "首领挑战", "探索收集", "闲趣生活", "货运经营", "拍照游历"] as const;
export type Play = (typeof PLAYS)[number];

export const WEAPONS = ["剑", "双刀", "枪", "陌刀", "绳镖", "扇", "伞", "唐横刀", "手甲", "舞绫鼓"];

export const ONLINE = ["白日", "傍晚", "深夜", "周末", "不定"];

export type Member = {
  id: string;
  name: string;
  role: Role;
  weapon: string;
  power: number;
  explore: number;
  playstyle: Play[];
  online: string;
  joined: string;
  motto: string;
  /** undefined = 列表没有取这张照片；null = 没有形象照 */
  portrait?: string | null;
  created_at?: string;
};

export type MemberDraft = {
  name: string;
  role: Role;
  weapon: string;
  power: number;
  explore: number;
  playstyle: Play[];
  online: string;
  joined: string;
  motto: string;
  portrait?: string | null;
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
  return {
    id,
    name,
    role: isRole(raw.role) ? raw.role : "社众",
    weapon: typeof raw.weapon === "string" ? raw.weapon : "",
    power: int(raw.power),
    explore: int(raw.explore),
    playstyle: Array.from(new Set(plays)),
    online: typeof raw.online === "string" ? raw.online : "",
    joined: typeof raw.joined === "string" ? raw.joined : "",
    motto: typeof raw.motto === "string" ? raw.motto : "",
    portrait: "portrait" in raw
      ? (typeof raw.portrait === "string" && raw.portrait.length > 0 ? raw.portrait : null)
      : undefined,
    created_at: typeof raw.created_at === "string" ? raw.created_at : undefined,
  };
}

export const joinedLabel = (value: string): string => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  return match ? `${match[1]}.${match[2]}` : "";
};

export const roleOf = (value: string): Role => (isRole(value) ? value : "社众");

/** 出问题时该高亮哪一栏。 */
export type DraftField = "name" | "role" | "weapon" | "playstyle" | "motto" | "joined" | "portrait";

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
  if (draft.weapon.length > 12) return { message: "兵器名最多 12 个字。", field: "weapon" };
  if (draft.playstyle.length < 1) return { message: "至少选一项常玩。", field: "playstyle" };
  if (draft.motto.length > 40) return { message: "江湖签名最多 40 个字。", field: "motto" };
  if (draft.joined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.joined)) return { message: "入伙年月格式不对。", field: "joined" };
  if (mode === "create" && draft.portrait && draft.portrait.length > 300000) return { message: "形象照太大，换一张小些的。", field: "portrait" };
  return null;
}

export const PHRASE = "江湖路远，有缘再见";

export const FILTER_ALL = "all";