import { $, $$, prefersReducedMotion } from "./util";
import { showToast } from "./toast";
import {
  DEMO_CODE,
  MemberError,
  loadMemberStore,
  type MemberPatch,
  type MemberStore,
} from "./members/store";
import {
  FILTER_ALL,
  PHRASE,
  PLAYS,
  SCHOOLS,
  draftProblem,
  isPvp,
  joinedLabel,
  type DraftField,
  type Member,
  type MemberDraft,
  type Play,
  type Role,
  type MemberKind,
  type SchoolInfo,
  SCHOOL_LIMIT,
  ALLY_ROLE,
  joinSchools,
  parseSchoolSelection,
  schoolInfo,
  splitSchools,
} from "./members/model";
import { cropPortrait } from "./members/crop";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

const need = <T extends Element>(selector: string, root: ParentNode = document): T => {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error("名册缺少元素：" + selector);
  return el;
};

const text = (el: Element | null, value: string): void => {
  if (el) el.textContent = value;
};

const errorText = (error: unknown): string => {
  if (error instanceof MemberError) return error.message;
  if (error instanceof TypeError) return "网络不通，请稍后再试。";
  if (error instanceof Error) return error.message;
  return "出了点岔子，再试一次。";
};

const numberText = (value: number): string => (value > 0 ? value.toLocaleString("zh-CN") : "未录");

const pad = (value: number): string => String(value).padStart(2, "0");

const isAlly = (member: Member): boolean => member.kind === "ally";

export function initRoster(): void {
  const root = $<HTMLElement>("[data-roster-root]");
  if (!root) return;

  const list = need<HTMLUListElement>("[data-roster]", root);
  const filters = need<HTMLElement>("[data-roster-filters]", root);
  const stateEl = need<HTMLElement>("[data-roster-state]", root);
  const retryBtn = need<HTMLButtonElement>("[data-roster-retry]", root);
  const addBtn = need<HTMLButtonElement>("[data-roster-add]", root);
  const notice = need<HTMLElement>("[data-roster-notice]", root);
  const modeEl = need<HTMLElement>("[data-roster-mode]", root);
  const empty = need<HTMLElement>("[data-roster-empty]", root);
  const emptyMark = need<HTMLElement>("[data-empty-mark]", root);
  const emptyTitle = need<HTMLElement>("[data-empty-title]", root);
  const emptyText = need<HTMLElement>("[data-empty-text]", root);
  const emptyBtn = need<HTMLButtonElement>("[data-empty-add]", root);
  const allySection = need<HTMLElement>("[data-ally-section]", root);
  const allyList = need<HTMLUListElement>("[data-roster-ally]", root);
  const allyEmpty = need<HTMLElement>("[data-ally-empty]", root);
  const allyAdd = need<HTMLButtonElement>("[data-ally-add]", root);
  const allyCount = need<HTMLElement>("[data-ally-count]", root);
  const allyNote = need<HTMLElement>("[data-ally-note]", root);

  const detail = need<HTMLDialogElement>("[data-member-dialog]");
  const formDialog = need<HTMLDialogElement>("[data-member-form-dialog]");
  const deleteDialog = need<HTMLDialogElement>("[data-member-delete-dialog]");

  const detailPortrait = need<HTMLElement>("[data-member-portrait]", detail);
  const detailName = need<HTMLElement>("[data-member-name]", detail);
  const detailRole = need<HTMLElement>("[data-member-role]", detail);
  const detailKind = need<HTMLElement>("[data-member-kind]", detail);
  const detailSchool = need<HTMLElement>("[data-member-school]", detail);
  const detailNo = need<HTMLElement>("[data-member-no]", detail);
  const detailMotto = need<HTMLElement>("[data-member-motto]", detail);
  const detailPower = need<HTMLElement>("[data-member-power]", detail);
  const detailExplore = need<HTMLElement>("[data-member-explore]", detail);
  const detailTags = need<HTMLElement>("[data-member-tags]", detail);
  const detailMeta = need<HTMLElement>("[data-member-meta]", detail);
  const detailJoined = need<HTMLElement>("[data-member-joined]", detail);
  const editBtn = need<HTMLButtonElement>("[data-member-edit]", detail);
  const removeBtn = need<HTMLButtonElement>("[data-member-remove]", detail);

  const form = need<HTMLFormElement>("[data-member-form]", formDialog);
  const formTitle = need<HTMLElement>("[data-form-title]", formDialog);
  const formKicker = need<HTMLElement>("[data-form-kicker]", formDialog);
  const formSubmit = need<HTMLButtonElement>("[data-form-submit]", formDialog);
  const formError = need<HTMLElement>("[data-form-error]", formDialog);
  const formNotice = need<HTMLElement>("[data-form-notice]", formDialog);
  const confirmRow = need<HTMLElement>("[data-confirm-row]", formDialog);
  const guildRow = need<HTMLElement>("[data-guild-row]", formDialog);
  const codeLabel = need<HTMLElement>("[data-code-label]", formDialog);
  const codeInput = need<HTMLInputElement>('input[name="code"]', formDialog);
  const code2Input = need<HTMLInputElement>('input[name="code2"]', formDialog);
  const nameInput = need<HTMLInputElement>('input[name="name"]', formDialog);
  const roleSelect = need<HTMLSelectElement>('select[name="role"]', formDialog);
  const roleLabel = need<HTMLElement>("[data-role-label]", formDialog);
  const kindInput = need<HTMLInputElement>('input[name="kind"]', formDialog);
  const schoolGrid = need<HTMLElement>("[data-school-grid]", formDialog);
  const powerInput = need<HTMLInputElement>('input[name="power"]', formDialog);
  const exploreInput = need<HTMLInputElement>('input[name="explore"]', formDialog);
  const onlineSelect = need<HTMLSelectElement>('select[name="online"]', formDialog);
  const joinedInput = need<HTMLInputElement>('input[name="joined"]', formDialog);
  const mottoInput = need<HTMLTextAreaElement>('textarea[name="motto"]', formDialog);
  const guildInput = need<HTMLInputElement>('input[name="guild"]', formDialog);
  const nameCount = need<HTMLElement>('[data-count-for="name"]', formDialog);
  const mottoCount = need<HTMLElement>('[data-count-for="motto"]', formDialog);
  const schoolPicked = need<HTMLElement>("[data-school-picked]", formDialog);
  const draftName = need<HTMLElement>("[data-preview-name]", formDialog);
  const draftMeta = need<HTMLElement>("[data-preview-meta]", formDialog);
  const draftMotto = need<HTMLElement>("[data-preview-motto]", formDialog);
  const draftBadge = need<HTMLElement>("[data-preview-badge]", formDialog);
  const code2Hint = need<HTMLElement>("[data-code2-hint]", formDialog);
  const preview = need<HTMLElement>("[data-portrait-preview]", formDialog);
  const pickBtn = need<HTMLButtonElement>("[data-portrait-pick]", formDialog);
  const picksEl = need<HTMLElement>(".picks", formDialog);
  const uploadEl = need<HTMLElement>(".upload", formDialog);
  const clearBtn = need<HTMLButtonElement>("[data-portrait-clear]", formDialog);
  const recropBtn = need<HTMLButtonElement>("[data-portrait-recrop]", formDialog);
  const fileInput = need<HTMLInputElement>("[data-portrait-file]", formDialog);

  const deleteName = need<HTMLElement>("[data-delete-name]", deleteDialog);
  const phraseInput = need<HTMLInputElement>("[data-delete-phrase]", deleteDialog);
  const deleteCode = need<HTMLInputElement>("[data-delete-code]", deleteDialog);
  const deleteError = need<HTMLElement>("[data-delete-error]", deleteDialog);
  const deleteConfirm = need<HTMLButtonElement>("[data-delete-confirm]", deleteDialog);
  const deleteMatch = need<HTMLElement>("[data-delete-match]", deleteDialog);

  let store: MemberStore | null = null;
  let members: Member[] = [];
  let filter: string = FILTER_ALL;
  let current: Member | null = null;
  let trigger: HTMLElement | null = null;
  let deleteTarget: Member | null = null;
  let editing: Member | null = null;
  /* 编辑既有成员时，已存的照片留着给「重裁」用。 */
  let basePortrait: string | null = null;
  let formMode: "create" | "edit" = "create";
  let portraitValue: string | null | undefined;
  /* 与 portraitValue 同步生成的 240×320 缩略图；undefined = 保持旧图。 */
  let portraitThumbValue: string | null | undefined;
  let formBusy = false;
  let deleteBusy = false;
  let loaded = false;
  let announced = "";
  const portraits = new Map<string, string | null>();
  /* 影集按这个版本号只淘汰「照片真换过」的那一格；改名字、改签名不重下图片。 */
  const portraitRev = new Map<string, number>();
  let portraitSeq = 0;

  /* ---------------- 渲染 ---------------- */

  const chip = (key: string, label: string, count: number): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip" + (filter === key ? " is-on" : "");
    button.dataset.filter = key;
    if (isPvp(key)) button.dataset.family = "pvp";
    button.setAttribute("aria-pressed", String(filter === key));
    button.append(document.createTextNode(label + " "));
    const badge = document.createElement("span");
    badge.textContent = pad(count);
    button.append(badge);
    return button;
  };

  const renderFilters = (): void => {
    filters.replaceChildren();
    /* 外援不在「在册的人」里，筛选计数只算百业成员，避免「16 人 / 全部 18」对不上。 */
    const roster = members.filter((member) => member.kind !== "ally");
    if (roster.length === 0) {
      filters.hidden = true;
      return;
    }
    filters.hidden = false;
    const entries: Array<{ key: string; label: string; count: number }> = [
      { key: FILTER_ALL, label: "全部", count: roster.length },
    ];
    for (const play of PLAYS) {
      const count = roster.filter((member) => member.playstyle.includes(play)).length;
      if (count > 0) entries.push({ key: play, label: play, count });
    }
    if (!entries.some((entry) => entry.key === filter)) filter = FILTER_ALL;
    for (const entry of entries) filters.append(chip(entry.key, entry.label, entry.count));
  };

  const tag = (label: string): HTMLElement => {
    const el = document.createElement("i");
    el.textContent = label;
    return el;
  };

  /* 流派印：每个流派一个字、一个门色；不依赖外部图标文件。 */
  const schoolBadge = (name: string, extra = ""): HTMLElement => {
    const info = schoolInfo(name);
    const badge = document.createElement("span");
    badge.className = "school-ico" + (extra ? " " + extra : "");
    badge.dataset.family = info?.family ?? "none";
    badge.textContent = info?.glyph ?? "未";
    badge.setAttribute("aria-hidden", "true");
    return badge;
  };

  const renderSchoolChoices = (): void => {
    schoolGrid.replaceChildren();
    for (const info of SCHOOLS) {
      const choice = document.createElement("label");
      choice.className = "school-pick";
      choice.dataset.family = info.family;
      choice.title = info.note;
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "school";
      input.value = info.name;
      input.dataset.schoolChoice = info.name;
      const ico = document.createElement("span");
      ico.className = "school-pick__ico";
      ico.dataset.family = info.family;
      ico.textContent = info.glyph;
      ico.setAttribute("aria-hidden", "true");
      const copy = document.createElement("span");
      copy.className = "school-pick__text";
      const name = document.createElement("b");
      name.textContent = info.name;
      const meta = document.createElement("small");
      meta.textContent = info.weapons;
      copy.append(name, meta);
      choice.append(input, ico, copy);
      schoolGrid.append(choice);
    }
    const none = document.createElement("button");
    none.type = "button";
    none.className = "school-pick school-pick--none";
    none.dataset.schoolClear = "";
    none.title = "清空流派选择";
    none.setAttribute("aria-pressed", "true");
    const noneIco = document.createElement("span");
    noneIco.className = "school-pick__ico";
    noneIco.textContent = "未";
    noneIco.setAttribute("aria-hidden", "true");
    const noneCopy = document.createElement("span");
    noneCopy.className = "school-pick__text";
    const noneName = document.createElement("b");
    noneName.textContent = "暂不填写";
    const noneMeta = document.createElement("small");
    noneMeta.textContent = "清空双选";
    noneCopy.append(noneName, noneMeta);
    none.append(noneIco, noneCopy);
    schoolGrid.append(none);
  };

  renderSchoolChoices();

  const selectedSchoolInputs = (): HTMLInputElement[] =>
    $$<HTMLInputElement>('input[name="school"]:checked', schoolGrid);

  const selectedSchoolInfos = (): SchoolInfo[] => {
    const infos: SchoolInfo[] = [];
    for (const input of selectedSchoolInputs()) {
      const info = schoolInfo(input.value);
      if (info) infos.push(info);
    }
    return infos;
  };

  /** 选满两个后锁住其余卡片；已选中的仍可取消。 */
  const syncSchoolLimit = (): void => {
    const count = selectedSchoolInputs().length;
    const full = count >= SCHOOL_LIMIT;
    schoolGrid.classList.toggle("is-full", full);
    $$<HTMLInputElement>('input[name="school"]', schoolGrid).forEach((input) => {
      const disabled = full && !input.checked;
      input.disabled = disabled;
      input.closest<HTMLElement>(".school-pick")?.classList.toggle("is-disabled", disabled);
    });
    schoolGrid.querySelector<HTMLButtonElement>("[data-school-clear]")
      ?.setAttribute("aria-pressed", String(count === 0));
  };

  schoolGrid.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.name !== "school") return;
    if (selectedSchoolInputs().length > SCHOOL_LIMIT) {
      target.checked = false;
      schoolPicked.textContent = "最多选两个流派，先取消一个再选。";
    }
    syncDraftPreview();
  });

  schoolGrid.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest("[data-school-clear]")) return;
    $$<HTMLInputElement>('input[name="school"]', schoolGrid).forEach((input) => {
      input.checked = false;
      input.disabled = false;
    });
    syncDraftPreview();
  });

  /* ---------------- 头像 ---------------- */
  /* 名单只带「有没有照片」，像素等卡面立住后再按 8 张一批补，
     首屏不为几张几百 KB 的图停住；取不到就维持无图卡面。 */
  const portraitSlots = new Map<string, HTMLImageElement[]>();
  const portraitLoaded = new Map<string, string | null>();
  const portraitQueue: string[] = [];
  let portraitTimer: number | undefined;
  /* 卡面照片只在滚到附近时才取：200 人时不会在打开名册的瞬间排 25 个请求。 */
  let portraitObserver: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window) {
    portraitObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const image = entry.target as HTMLImageElement;
          portraitObserver?.unobserve(image);
          const id = image.dataset.portraitId;
          if (id) queuePortrait(id, image);
        }
      },
      { rootMargin: "240px 0px" },
    );
  }

  const applyPortrait = (id: string, url: string | null): void => {
    if (!url) return;
    for (const image of portraitSlots.get(id) ?? []) image.src = url;
  };

  const flushPortraits = async (): Promise<void> => {
    portraitTimer = undefined;
    const chunk = portraitQueue.splice(0, 8);
    if (!chunk.length || !store) return;
    try {
      const found = await store.portraits(chunk);
      for (const id of chunk) {
        const url = found.get(id) ?? null;
        /* portraits 只放详情原图；卡面这里拿到的是缩略图，不能混进原图缓存。 */
        portraitLoaded.set(id, url);
        if (url) applyPortrait(id, url);
      }
    } catch {
      /* 图取不到就保持无图卡面，不打断名册 */
    }
    if (portraitQueue.length) portraitTimer = window.setTimeout(flushPortraits, 80);
  };

  const queuePortrait = (id: string, image: HTMLImageElement): void => {
    const slots = portraitSlots.get(id) ?? [];
    slots.push(image);
    portraitSlots.set(id, slots);
    if (portraitLoaded.has(id)) {
      const cached = portraitLoaded.get(id);
      if (cached) image.src = cached;
      return;
    }
    if (!portraitQueue.includes(id)) portraitQueue.push(id);
    if (portraitTimer === undefined && portraitQueue.length) {
      portraitTimer = window.setTimeout(flushPortraits, 120);
    }
  };

  const buildCard = (member: Member, index: number, ally = false): HTMLLIElement => {
    const item = document.createElement("li");
    item.className = ally ? "member member--ally" : "member";
    item.dataset.plays = member.playstyle.join(" ");
    item.dataset.id = member.id;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "member__btn";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", "查看 " + member.name + " 的名册");

    const no = document.createElement("span");
    no.className = "member__no";
    no.textContent = ally ? "客 " + pad(index + 1) : pad(index + 1);

    const name = document.createElement("span");
    name.className = "member__name";
    name.textContent = member.name;

    /* 有照片就先看人：照片铺满卡面，昵称让位给画面（aria-label 与详情页仍可读到名字）。 */
    if (member.portrait || portraitIds.has(member.id)) {
      item.classList.add("member--portrait");
      button.classList.add("has-portrait");
      name.hidden = true;
      const image = document.createElement("img");
      image.className = "member__portrait";
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.draggable = false;
      image.addEventListener("load", () => image.classList.add("is-ready"), { once: true });
      if (member.portrait) image.src = member.portrait;
      else if (portraitObserver) {
        image.dataset.portraitId = member.id;
        portraitObserver.observe(image);
      } else {
        queuePortrait(member.id, image);
      }
      button.append(image);
    }

    const role = document.createElement("span");
    role.className = "member__role";
    if (ally) {
      /* 外援的身份已由右上角小印与分区标题说清，这一行让给流派，不再重复「外援」。 */
      role.textContent = member.school || "流派未录";
    } else if (member.school) {
      /* 双流派挤不进一行：第一行徽记 + 职位，第二行流派全名，不再拦腰折断。 */
      const names = splitSchools(member.school);
      if (names.length) names.forEach((name) => role.append(schoolBadge(name, "school-ico--card")));
      else role.append(schoolBadge(member.school, "school-ico--card"));
      role.append(document.createTextNode(member.role));
      const schoolLine = document.createElement("span");
      schoolLine.className = "member__school";
      schoolLine.textContent = member.school;
      role.append(schoolLine);
    } else {
      role.textContent = member.role;
    }

    const more = document.createElement("span");
    more.className = "member__more";
    if (member.motto) {
      const motto = document.createElement("span");
      motto.className = "member__motto";
      motto.textContent = member.motto;
      more.append(motto);
    }
    if (member.playstyle.length) {
      const tags = document.createElement("span");
      tags.className = "member__tags";
      member.playstyle.slice(0, 2).forEach((play) => tags.append(tag(play)));
      more.append(tags);
    }

    button.append(no, name, role, more);
    if (ally) {
      const seal = document.createElement("span");
      seal.className = "member__seal";
      seal.textContent = "外援";
      seal.setAttribute("aria-hidden", "true");
      button.append(seal);
    }
    item.append(button);
    return item;
  };

  /* 卡面按 id 复用：写册/刷新只重建真正变了的卡，200 人时不再整墙重建。 */
  const cardCache = new Map<string, { sig: string; node: HTMLLIElement }>();
  const cardFor = (member: Member, index: number, ally = false): HTMLLIElement => {
    const sig = [
      member.id,
      member.name,
      member.role,
      member.school,
      member.power,
      member.explore,
      member.online,
      member.joined,
      member.motto,
      member.playstyle.join("|"),
      member.portrait ? "p" : "",
      member.portraitThumb ? "t" : "",
      ally,
    ].join("\u0001");
    const hit = cardCache.get(member.id);
    if (hit && hit.sig === sig) {
      /* 序号会随插入/删除整体平移，只改数字，不因序号重建整张卡。 */
      const no = hit.node.querySelector<HTMLElement>(".member__no");
      if (no) no.textContent = ally ? "客 " + pad(index + 1) : pad(index + 1);
      return hit.node;
    }
    const node = buildCard(member, index, ally);
    cardCache.set(member.id, { sig, node });
    return node;
  };

  /* 按 id 复用节点后按目标顺序就位：只插入/移动真正错位的卡，避免整墙重排。 */
  const reconcile = (container: HTMLElement, nodes: HTMLElement[]): void => {
    const keep = new Set(nodes);
    for (const child of [...container.children] as HTMLElement[]) {
      if (!keep.has(child)) child.remove();
    }
    nodes.forEach((node, index) => {
      const at = container.children[index] as HTMLElement | undefined;
      if (at !== node) container.insertBefore(node, at ?? null);
    });
  };

  const renderEmpty = (mode: "empty" | "offline" | "error", message?: string): void => {
    empty.hidden = false;
    if (mode === "offline") {
      emptyMark.textContent = "云";
      emptyTitle.textContent = "云端名册还没接通";
      emptyText.textContent = "社主按 docs/DATABASE.md 建好 Supabase 后，这一页会自动亮起来。";
      emptyBtn.hidden = true;
    } else if (mode === "error") {
      emptyMark.textContent = "…";
      emptyTitle.textContent = "名册没有取回来";
      emptyText.textContent = message ?? "云端没有回应，过一会儿再试。";
      emptyBtn.hidden = true;
    } else {
      emptyMark.textContent = "待";
      emptyTitle.textContent = "名册还是空的";
      emptyText.textContent = "第一笔由谁写？登名之后，同袍可以在这里改自己的流派、造诣与签名。";
      emptyBtn.hidden = false;
    }
  };

  const announceRoster = (force = false): void => {
    if (!loaded) return;
    const roster = members.filter((member) => !isAlly(member));
    const allies = members.filter(isAlly);
    const signature = members
      .map((member) => [member.id, member.name, member.school, member.role, member.motto, member.portrait ? "1" : "0", member.updatedAt ?? ""].join("\u0001"))
      .join("\u0002");
    if (!force && signature === announced) return;
    announced = signature;
    $$<HTMLElement>("[data-member-count]").forEach((el) => {
      el.dataset.count = String(roster.length);
      el.textContent = String(roster.length);
    });
    document.dispatchEvent(
      new CustomEvent("roster:change", {
        detail: {
          members: [...roster, ...allies].map((member) => ({
            id: member.id,
            kind: member.kind,
            name: member.name,
            school: member.school,
            role: member.role,
            motto: member.motto,
            /* 照片统一走 portraits() 的内存缓存，事件里不再复制 base64。 */
            portrait: null,
          })),
          versions: Object.fromEntries(members.map((member) => [member.id, portraitRev.get(member.id) ?? 0])),
          portrait: (id: string) => (store ? store.portrait(id) : Promise.resolve(null)),
          portraitThumbs: (ids: string[]) =>
            store ? store.portraits(ids) : Promise.resolve(new Map(ids.map((id) => [id, null]))),
        },
      }),
    );
  };
  document.addEventListener("gallery:ready", () => announceRoster(true));

  const render = (): void => {
    renderFilters();
    const oldImages = [
      ...$$<HTMLImageElement>("img[data-portrait-id]", list),
      ...$$<HTMLImageElement>("img[data-portrait-id]", allyList),
    ];
    list.classList.remove("is-loading");
    const roster = members.filter((member) => !isAlly(member));
    const allies = members.filter(isAlly);
    list.hidden = roster.length === 0;
    filters.hidden = members.length === 0;
    if (members.length === 0) {
      renderEmpty("empty");
    } else {
      empty.hidden = true;
    }
    reconcile(list, roster.map((member, index) => cardFor(member, index)));
    reconcile(allyList, allies.map((member, index) => cardFor(member, index, true)));

    /* 只为真正离开文档的图解除观察，复用的卡面保持原观察状态。 */
    for (const image of oldImages) {
      if (!image.isConnected) portraitObserver?.unobserve(image);
    }
    const live = new Set(members.map((member) => member.id));
    for (const id of cardCache.keys()) if (!live.has(id)) cardCache.delete(id);
    for (const [id, images] of portraitSlots) {
      const connected = images.filter((image) => image.isConnected);
      if (connected.length) portraitSlots.set(id, connected);
      else portraitSlots.delete(id);
    }

    const kindReady = store?.supportsKind !== false;
    allySection.hidden = !kindReady;
    allyEmpty.hidden = allies.length > 0;
    allyCount.textContent = pad(allies.length);
    allyAdd.hidden = !(kindReady && store?.writable === true);
    allyNote.textContent = kindReady
      ? "不问出处，只记这一程同行；登记方式与百业成员相同。"
      : "这一库还没有外援位：在 Supabase 里重跑 supabase/schema.sql 之后即可登记。";

    const total = roster.length;
    if (store?.status === "unconfigured") {
      text(stateEl, total > 0 ? total + " 人 · 示例名册" : "云端名册未接通");
      text(modeEl, total > 0 ? "只读示例 · 尚未接通云端" : "名册未接通");
      addBtn.hidden = true;
      notice.hidden = total === 0;
      if (total > 0) {
        notice.classList.add("is-warn");
        notice.textContent = "云端名册还没接通，当前展示示例。社主接通后，同袍就能在这里自己登记。";
      }
    } else if (store?.status === "demo") {
      text(stateEl, total + " 人 · 本地演示");
      text(modeEl, "本地演示 · 数据不离开这台设备");
      addBtn.hidden = false;
      notice.hidden = false;
      notice.classList.add("is-warn");
      notice.textContent = "本地演示：登记只保存在这台设备，密语统一为 " + DEMO_CODE + "。接通 Supabase 后自动改为云端。";
    } else {
      text(stateEl, total + " 人 · 云端同步");
      text(modeEl, "云端名册 · 实时同步");
      addBtn.hidden = false;
      notice.hidden = true;
    }
    retryBtn.hidden = true;
    applyFilter(filter, false);
    announceRoster();
  };

  const skeleton = (): void => {
    list.replaceChildren();
    list.hidden = false;
    list.classList.add("is-loading");
    empty.hidden = true;
    filters.hidden = true;
    allySection.hidden = true;
    for (let index = 0; index < 8; index += 1) {
      const item = document.createElement("li");
      item.className = "member member--ghost";
      const block = document.createElement("div");
      block.className = "member__ghost";
      item.append(block);
      list.append(item);
    }
    text(stateEl, "正在取册…");
    retryBtn.hidden = true;
  };

  const applyFilter = (key: string, animate: boolean): void => {
    filter = key;
    $$<HTMLButtonElement>("[data-filter]", filters).forEach((button) => {
      const on = button.dataset.filter === key;
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-pressed", String(on));
    });
    /* 筛选点一次就会遍历全部卡面：先建 id 索引，别在循环里 find 成 O(n²)。 */
    const byId = new Map(members.map((member) => [member.id, member]));
    const toggle = (): void => {
      [...$$<HTMLLIElement>(".member", list), ...$$<HTMLLIElement>(".member", allyList)].forEach((item) => {
        if (item.classList.contains("member--ghost")) return;
        const member = item.dataset.id ? byId.get(item.dataset.id) : undefined;
        item.hidden = key !== FILTER_ALL && !(member?.playstyle.includes(key as Play) ?? false);
      });
    };
    const doc = document as ViewTransitionDocument;
    if (animate && typeof doc.startViewTransition === "function" && !prefersReducedMotion()) {
      doc.startViewTransition(toggle);
    } else {
      toggle();
    }
  };

  const renderError = (error: unknown): void => {
    list.replaceChildren();
    list.hidden = true;
    filters.hidden = true;
    empty.hidden = false;
    renderEmpty("error", errorText(error));
    text(stateEl, "取册失败");
    retryBtn.hidden = false;
    addBtn.hidden = true;
    notice.hidden = false;
    notice.classList.add("is-warn");
    notice.textContent = "没有连上云端名册。" + errorText(error);
    text(modeEl, "名册未同步");
  };

  /* ---------------- 详情 ---------------- */

  const paintPortrait = (source: string | null): void => {
    detailPortrait.replaceChildren();
    detailPortrait.classList.toggle("has-image", Boolean(source));
    if (source) {
      const image = document.createElement("img");
      image.src = source;
      image.alt = (current?.name ?? "同袍") + " 的形象照";
      image.decoding = "async";
      image.addEventListener("error", () => {
        detailPortrait.classList.remove("has-image");
        detailPortrait.replaceChildren(monogram(current?.name ?? "山"));
      });
      detailPortrait.append(image);
    } else {
      detailPortrait.append(monogram(current?.name ?? "山"));
    }
  };

  const monogram = (name: string): HTMLElement => {
    const span = document.createElement("span");
    span.className = "mdialog__mono";
    span.setAttribute("aria-hidden", "true");
    span.textContent = [...name][0] ?? "山";
    return span;
  };

  const fillDetail = (member: Member, index: number): void => {
    detailName.textContent = member.name;
    detailKind.hidden = !isAlly(member);
    detailRole.textContent = member.role;
    detailSchool.replaceChildren();
    if (member.school) {
      const names = splitSchools(member.school);
      if (names.length) names.forEach((name) => detailSchool.append(schoolBadge(name, "school-ico--detail")));
      else detailSchool.append(schoolBadge(member.school, "school-ico--detail"));
      detailSchool.append(document.createTextNode(" " + member.school));
    } else {
      detailSchool.textContent = "流派未录";
    }
    detailNo.textContent = "NO. " + pad(index + 1);
    detailJoined.textContent = member.joined ? joinedLabel(member.joined) + " 入伙" : "入伙未录";
    detailMotto.textContent = member.motto || "尚未留下签名。";
    detailPower.textContent = numberText(member.power);
    detailExplore.textContent = numberText(member.explore);
    detailTags.replaceChildren();
    for (const play of member.playstyle) detailTags.append(tag(play));
    detailTags.hidden = member.playstyle.length === 0;
    const bits: string[] = [];
    if (member.joined) bits.push(joinedLabel(member.joined) + " 入伙");
    if (member.online) bits.push("常在 " + member.online);
    detailMeta.textContent = bits.join(" · ") || "入伙年月未录";
    editBtn.hidden = !store?.writable;
    removeBtn.hidden = !store?.writable;
  };

  const loadPortrait = async (member: Member): Promise<void> => {
    if (member.portrait !== undefined) {
      paintPortrait(member.portrait);
      return;
    }
    /* 详情只认原图；portraitLoaded 是卡面缩略图，放大到详情会糊。 */
    if (portraits.has(member.id)) {
      paintPortrait(portraits.get(member.id) ?? null);
      return;
    }
    detailPortrait.classList.add("is-loading");
    detailPortrait.replaceChildren(monogram(member.name));
    try {
      const source = (await store?.portrait(member.id)) ?? null;
      portraits.set(member.id, source);
      portraitLoaded.set(member.id, source);
      if (current?.id === member.id) paintPortrait(source);
    } catch {
      if (current?.id === member.id) paintPortrait(null);
    } finally {
      detailPortrait.classList.remove("is-loading");
    }
  };

  const openMember = (member: Member, origin: HTMLElement): void => {
    if (!store) return;
    current = member;
    trigger = origin;
    fillDetail(member, members.findIndex((entry) => entry.id === member.id));
    if (!detail.open) detail.showModal();
    syncLock();
    void loadPortrait(member);
  };

  /* ---------------- 表单 ---------------- */

  const setFormError = (message: string, field?: HTMLElement | null): void => {
    formError.hidden = false;
    if (!field) {
      formError.textContent = message;
      return;
    }
    field.setAttribute("aria-invalid", "true");
    const inline = field.closest(".field")?.querySelector<HTMLElement>("[data-field-error]");
    formError.textContent = inline ? "请检查标红的栏位。" : message;
    if (inline) {
      inline.textContent = message;
      inline.hidden = false;
    }
    const focusable = field.matches("input, select, textarea, button")
      ? field
      : field.querySelector<HTMLElement>("input, select, textarea, button");
    const target = focusable ?? field;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  /** 把校验结果落到对应那一栏，而不是永远怪角色名。 */
  const draftFieldEl = (field: DraftField): HTMLElement => {
    switch (field) {
      case "name": return nameInput;
      case "role": return roleSelect;
      case "school": return schoolGrid;
      case "motto": return mottoInput;
      case "joined": return joinedInput;
      case "playstyle": return picksEl;
      case "portrait": return uploadEl;
    }
  };

  const clearFormError = (): void => {
    formError.textContent = "";
    formError.hidden = true;
    $$<HTMLElement>("[aria-invalid]", formDialog).forEach((el) => el.removeAttribute("aria-invalid"));
    $$<HTMLElement>("[data-field-error]", formDialog).forEach((el) => {
      el.textContent = "";
      el.hidden = true;
    });
  };

  /* 一动手就撤掉红字与提示：红过的栏位不该一直红着。 */
  const clearErrorOnEdit = (): void => {
    if (formError.textContent) clearFormError();
  };

  const syncDraftPreview = (): void => {
    const infos = selectedSchoolInfos();
    const names = infos.map((info) => info.name);
    const name = nameInput.value.trim();
    const motto = mottoInput.value.trim();
    draftName.textContent = name || "未具名";
    draftName.classList.toggle("is-muted", !name);
    draftMeta.textContent = (roleSelect.value || "社众") + " · " + (names.join(" + ") || "流派未录");
    draftMotto.textContent = motto || "一句话，让同袍记住你。";
    draftMotto.classList.toggle("is-muted", !motto);
    draftBadge.textContent = infos[0]?.glyph ?? "未";
    draftBadge.dataset.family = infos[0]?.family ?? "none";
    nameCount.textContent = "必填 · " + nameInput.value.length + " / 16";
    mottoCount.textContent = mottoInput.value.length + " / 40 字";
    if (!infos.length) {
      schoolPicked.textContent = "暂未选择 · 最多可选两个，也可以留空。";
    } else if (infos.length === 1) {
      schoolPicked.textContent = "已选 1/2：" + infos[0].name + " · " + infos[0].weapons + "。再选一个，或再点一次取消。";
    } else {
      schoolPicked.textContent = "已选 2/2：" + names.join(" + ") + "。再点已选流派可取消。";
    }
    schoolPicked.classList.toggle("is-on", infos.length > 0);
    schoolPicked.classList.toggle("is-full", infos.length >= SCHOOL_LIMIT);
    syncSchoolLimit();
  };

  const syncCodeMatch = (): void => {
    const matched = codeInput.value.length >= 6 && codeInput.value === code2Input.value;
    code2Hint.textContent = matched ? "✓ 两次密语一致。" : "再输一次；点右侧眼睛可查看。";
    code2Hint.classList.toggle("is-ok", matched);
  };

  const concealSecrets = (root: ParentNode): void => {
    $$<HTMLInputElement>("input[data-secret]", root).forEach((input) => {
      input.type = "password";
    });
    $$<HTMLButtonElement>("[data-eye]", root).forEach((button) => {
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", "显示密语");
    });
  };

  const revealSecret = (button: HTMLButtonElement, input: HTMLInputElement): void => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.setAttribute("aria-pressed", String(show));
    button.setAttribute("aria-label", show ? "隐藏密语" : "显示密语");
    input.focus({ preventScroll: true });
    if (show) {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  };

  for (const dialog of [formDialog, deleteDialog]) {
    dialog.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest<HTMLButtonElement>("[data-eye]");
      if (!button) return;
      const input = document.getElementById(button.dataset.eye ?? "");
      if (!(input instanceof HTMLInputElement)) return;
      event.preventDefault();
      event.stopPropagation();
      revealSecret(button, input);
    });
    dialog.addEventListener("close", () => concealSecrets(dialog));
  }

  const onFormEdit = (): void => {
    clearErrorOnEdit();
    syncDraftPreview();
    syncCodeMatch();
  };
  form.addEventListener("input", onFormEdit);
  form.addEventListener("change", onFormEdit);

  const paintUpload = (value: string | null | undefined, member: Member | null): void => {
    preview.replaceChildren();
    preview.classList.toggle("has-image", typeof value === "string");
    if (typeof value === "string") {
      const image = document.createElement("img");
      image.src = value;
      image.alt = "";
      preview.append(image);
    } else if (value === null) {
      preview.append(document.createTextNode("已撤下"));
    } else if (member) {
      preview.append(document.createTextNode("保持原图"));
    } else {
      preview.append(document.createTextNode("未设"));
    }
    clearBtn.hidden = !(typeof value === "string" || (member !== null && value === undefined));
    recropBtn.hidden = !(typeof value === "string" || Boolean(basePortrait));
  };

  const pickCheckbox = (play: Play, checked: boolean): void => {
    const input = form.querySelector<HTMLInputElement>('input[name="playstyle"][value="' + play + '"]');
    if (input) input.checked = checked;
  };

  const openForm = (mode: "create" | "edit", member?: Member, kind: MemberKind = "member"): void => {
    formMode = mode;
    editing = member ?? null;
    const nextKind: MemberKind = member ? member.kind : kind;
    const allyForm = nextKind === "ally";
    kindInput.value = nextKind;
    portraitValue = undefined;
    portraitThumbValue = undefined;
    basePortrait = member ? portraits.get(member.id) ?? null : null;
    form.reset();
    clearFormError();
    formNotice.hidden = store?.status !== "demo";
    formNotice.textContent = "本地演示：保存只在这台设备，不会同步给其他同袍。";
    formKicker.textContent = mode === "create"
      ? (allyForm ? "同袍录 · 客位" : "同袍录 · 新页")
      : (allyForm ? "同袍录 · 客位" : "同袍录 · 改页");
    formTitle.textContent = mode === "create" ? (allyForm ? "外援登记" : "登记入册") : "改这一页";
    formSubmit.textContent = mode === "create" ? (allyForm ? "写入客位" : "写入名册") : "保存这一页";
    roleLabel.textContent = allyForm ? "客位身份" : "百业职位";
    const allyOption = roleSelect.querySelector<HTMLOptionElement>("option[data-ally-role]");
    $$<HTMLOptionElement>("option", roleSelect).forEach((option) => {
      option.hidden = allyForm ? option !== allyOption : option === allyOption;
    });
    roleSelect.disabled = allyForm;
    confirmRow.hidden = mode !== "create";
    guildRow.hidden = mode !== "create";
    codeLabel.textContent = mode === "create" ? "设置本人密语" : "本人密语";
    codeInput.autocomplete = mode === "create" ? "new-password" : "current-password";
    codeInput.value = "";
    code2Input.value = "";
    guildInput.value = "";
    nameInput.value = member?.name ?? "";
    roleSelect.value = member?.role ?? (allyForm ? ALLY_ROLE : "社众");
    const initialSchools = parseSchoolSelection(member?.school ?? "") ?? [];
    $$<HTMLInputElement>('input[name="school"]', form).forEach((input) => {
      input.checked = initialSchools.some((name) => name === input.value);
      input.disabled = false;
    });
    powerInput.value = member && member.power > 0 ? String(member.power) : "";
    exploreInput.value = member && member.explore > 0 ? String(member.explore) : "";
    onlineSelect.value = member?.online ?? "";
    joinedInput.value = member?.joined ?? "";
    mottoInput.value = member?.motto ?? "";
    for (const play of PLAYS) pickCheckbox(play, member?.playstyle.includes(play) ?? false);
    paintUpload(undefined, member ?? null);
    concealSecrets(formDialog);
    syncDraftPreview();
    syncCodeMatch();
    if (!formDialog.open) formDialog.showModal();
    syncLock();
    window.setTimeout(() => nameInput.focus({ preventScroll: true }), 40);
  };

  const readDraft = (): { draft: MemberDraft; code: string; code2: string; guild: string } => {
    const data = new FormData(form);
    const read = (key: string): string => String(data.get(key) ?? "").trim();
    const power = Number.parseInt(read("power"), 10);
    const explore = Number.parseInt(read("explore"), 10);
    const plays = $$<HTMLInputElement>('input[name="playstyle"]:checked', form).map((input) => input.value as Play);
    const schools = $$<HTMLInputElement>('input[name="school"]:checked', form).map((input) => input.value);
    return {
      draft: {
        kind: read("kind") === "ally" ? "ally" : "member",
        name: read("name"),
        role: (read("kind") === "ally" ? ALLY_ROLE : read("role")) as Role,
        school: joinSchools(schools),
        power: Number.isFinite(power) ? power : 0,
        explore: Number.isFinite(explore) ? explore : 0,
        playstyle: plays,
        online: read("online"),
        joined: read("joined"),
        motto: String(data.get("motto") ?? "").trim(),
      },
      code: String(data.get("code") ?? ""),
      code2: String(data.get("code2") ?? ""),
      guild: String(data.get("guild") ?? "").trim(),
    };
  };

  const submitForm = async (): Promise<void> => {
    if (formBusy || !store) return;
    clearFormError();
    const { draft, code, code2, guild } = readDraft();
    const issue = draftProblem(draft, formMode);
    if (issue) {
      setFormError(issue.message, draftFieldEl(issue.field));
      return;
    }
    if (formMode === "create") {
      if (!code) {
        setFormError("先设置一条 6–32 位密语。", codeInput);
        return;
      }
      if (code.length < 6 || code.length > 32) {
        setFormError("密语要 6–32 位，记牢。", codeInput);
        return;
      }
      if (!code2) {
        setFormError("请再输入一次密语，确认没有打错。", code2Input);
        return;
      }
      if (code !== code2) {
        setFormError("两次密语不一样，请对照后重输。", code2Input);
        return;
      }
    }
    if (formMode === "edit" && !code) {
      setFormError("输入本人密语才能改页。", codeInput);
      return;
    }
    if (formMode === "edit" && code.length < 6) {
      setFormError("本人密语要 6–32 位。", codeInput);
      return;
    }

    formBusy = true;
    formSubmit.disabled = true;
    pickBtn.disabled = true;
    const previous = formSubmit.textContent ?? "";
    formSubmit.textContent = "写入中…";
    try {
      if (formMode === "create") {
        const payload: MemberDraft = { ...draft };
        if (typeof portraitValue === "string") {
          payload.portrait = portraitValue;
          if (typeof portraitThumbValue === "string") payload.portraitThumb = portraitThumbValue;
        }
        await store.create(payload, code, guild);
        closeForm();
        await reloadAfterChange();
        showToast("「" + draft.name + "」已写入名册。");
      } else if (editing) {
        const patch: MemberPatch = { ...draft };
        if (portraitValue !== undefined) {
          patch.portrait = portraitValue;
          patch.portraitThumb = portraitValue === null ? null : portraitThumbValue;
        }
        await store.update(editing.id, patch, code);
        portraits.delete(editing.id);
        portraitLoaded.delete(editing.id);
        portraitSlots.delete(editing.id);
        /* 照片增删已在本地记下，刷新名单时不必再问一次「谁有照片」。 */
        if (portraitValue === null) portraitIds.delete(editing.id);
        else if (typeof portraitValue === "string") portraitIds.add(editing.id);
        if (portraitValue !== undefined) portraitRev.set(editing.id, ++portraitSeq);
        const nextPortrait = portraitValue;
        closeForm();
        await reloadAfterChange(false);
        const fresh = members.find((entry) => entry.id === editing?.id);
        if (detail.open && fresh) {
          current = fresh;
          fillDetail(fresh, members.indexOf(fresh));
          if (nextPortrait !== undefined) paintPortrait(nextPortrait);
        }
        showToast("这一页已经改好。");
      }
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      formBusy = false;
      formSubmit.disabled = false;
      pickBtn.disabled = false;
      formSubmit.textContent = previous;
    }
  };

  const closeForm = (): void => {
    if (formDialog.open) formDialog.close();
  };

  /* ---------------- 除名 ---------------- */

  const syncPhrase = (): void => {
    const matched = phraseInput.value.trim() === PHRASE;
    deleteMatch.textContent = matched ? "对上了" : "还差一点";
    deleteMatch.classList.toggle("is-ok", matched);
    deleteConfirm.disabled = deleteBusy || !matched;
  };

  const openDelete = (member: Member): void => {
    deleteTarget = member;
    deleteName.textContent = member.name;
    phraseInput.value = "";
    deleteCode.value = "";
    deleteError.textContent = "";
    deleteBusy = false;
    concealSecrets(deleteDialog);
    syncPhrase();
    if (detail.open) detail.close();
    if (!deleteDialog.open) deleteDialog.showModal();
    syncLock();
    window.setTimeout(() => phraseInput.focus({ preventScroll: true }), 40);
  };

  const submitDelete = async (): Promise<void> => {
    if (deleteBusy || !store || !deleteTarget) return;
    deleteError.textContent = "";
    if (phraseInput.value.trim() !== PHRASE) {
      deleteError.textContent = "辞行句不对，一字不差地再抄一遍。";
      return;
    }
    if (deleteCode.value.length < 6) {
      deleteError.textContent = "还要输入本人密语。";
      deleteCode.focus();
      return;
    }
    deleteBusy = true;
    deleteConfirm.disabled = true;
    const label = deleteConfirm.textContent ?? "";
    deleteConfirm.textContent = "除名中…";
    try {
      const member = deleteTarget;
      await store.remove(member.id, deleteCode.value, phraseInput.value.trim());
      portraits.delete(member.id);
      portraitLoaded.delete(member.id);
      portraitSlots.delete(member.id);
      portraitRev.delete(member.id);
      if (deleteDialog.open) deleteDialog.close();
      if (detail.open) detail.close();
      deleteTarget = null;
      portraitIds.delete(member.id);
      await reloadAfterChange(false);
      showToast("「" + member.name + "」已除名。江湖路远，有缘再见。");
    } catch (error) {
      deleteError.textContent = errorText(error);
    } finally {
      deleteBusy = false;
      deleteConfirm.textContent = label;
      syncPhrase();
    }
  };

  /* ---------------- 数据 ---------------- */

  /* 名单与「谁有照片」并行取；照片本体不进名单，避免首屏背上几百 KB。 */
  let portraitIds = new Set<string>();

  const fetchRoster = async (withPortraits = true): Promise<void> => {
    if (!store) return;
    const list = store.list();
    if (!withPortraits) {
      /* 增删改照片时本地集合已经同步，跳过「谁有照片」这条多余查询。 */
      members = await list;
      return;
    }
    const [rows, hasPortrait] = await Promise.all([
      list,
      store.portraitIndex().catch(() => new Set<string>()),
    ]);
    members = rows;
    portraitIds = hasPortrait;
  };

  const reloadAfterChange = async (withPortraits = true): Promise<void> => {
    if (!store) return;
    try {
      await fetchRoster(withPortraits);
      loaded = true;
      render();
    } catch (error) {
      showToast("改动已提交，但名册没刷新：" + errorText(error));
    }
  };

  const load = async (showSkeleton: boolean): Promise<void> => {
    if (!store) return;
    if (showSkeleton) skeleton();
    try {
      await fetchRoster();
      loaded = true;
      render();
    } catch (error) {
      if (!loaded) renderError(error);
      else showToast("名册没刷新：" + errorText(error));
    }
  };

  const boot = async (): Promise<void> => {
    text(stateEl, "正在取册…");
    retryBtn.hidden = true;
    try {
      store = await loadMemberStore();
      if (store.status === "unconfigured") {
        await load(true);
        return;
      }
      emptyBtn.addEventListener("click", () => openForm("create"), { once: false });
      await load(true);
    } catch (error) {
      renderError(error);
    }
  };

  /* ---------------- 事件 ---------------- */

  addBtn.addEventListener("click", () => openForm("create"));
  allyAdd.addEventListener("click", () => openForm("create", undefined, "ally"));
  retryBtn.addEventListener("click", () => void boot());

  filters.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-filter]");
    if (!button?.dataset.filter) return;
    applyFilter(button.dataset.filter, true);
  });

  const onCardClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>(".member__btn");
    if (!button) return;
    const item = button.closest<HTMLLIElement>(".member");
    const member = members.find((entry) => entry.id === item?.dataset.id);
    if (member) openMember(member, button);
  };

  list.addEventListener("click", onCardClick);
  allyList.addEventListener("click", onCardClick);

  need<HTMLButtonElement>("[data-member-close]", detail).addEventListener("click", () => detail.close());
  detail.addEventListener("click", (event) => {
    if (event.target === detail) detail.close();
  });
  editBtn.addEventListener("click", () => {
    if (current) openForm("edit", current);
  });
  removeBtn.addEventListener("click", () => {
    if (current) openDelete(current);
  });

  need<HTMLButtonElement>("[data-form-close]", formDialog).addEventListener("click", closeForm);
  need<HTMLButtonElement>("[data-form-cancel]", formDialog).addEventListener("click", closeForm);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitForm();
  });

  pickBtn.addEventListener("click", () => fileInput.click());
  clearBtn.addEventListener("click", () => {
    portraitValue = null;
    portraitThumbValue = null;
    basePortrait = null;
    paintUpload(null, editing);
  });
  recropBtn.addEventListener("click", async () => {
    const source = typeof portraitValue === "string" ? portraitValue : basePortrait;
    if (!source) return;
    const label = recropBtn.textContent ?? "重裁";
    recropBtn.disabled = true;
    recropBtn.textContent = "裁切中…";
    clearFormError();
    try {
      const next = await cropPortrait(source);
      if (next !== null) {
        portraitValue = next.full;
        portraitThumbValue = next.thumb;
        paintUpload(portraitValue, editing);
      }
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      recropBtn.disabled = false;
      recropBtn.textContent = label;
    }
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const label = pickBtn.textContent ?? "选一张";
    pickBtn.disabled = true;
    pickBtn.textContent = "裁切中…";
    clearFormError();
    try {
      const next = await cropPortrait(file);
      if (next !== null) {
        portraitValue = next.full;
        portraitThumbValue = next.thumb;
        paintUpload(portraitValue, editing);
      }
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      pickBtn.disabled = false;
      pickBtn.textContent = label;
      fileInput.value = "";
    }
  });

  need<HTMLButtonElement>("[data-delete-cancel]", deleteDialog).addEventListener("click", () => deleteDialog.close());
  phraseInput.addEventListener("input", syncPhrase);
  deleteDialog.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitDelete();
  });
  deleteDialog.addEventListener("click", (event) => {
    if (event.target === deleteDialog) deleteDialog.close();
  });

  const dialogs = [detail, formDialog, deleteDialog];
  const syncLock = (): void => {
    document.documentElement.classList.toggle("dialog-open", dialogs.some((dialog) => dialog.open));
  };
  for (const dialog of dialogs) {
    dialog.addEventListener("close", () => {
      syncLock();
      if (dialogs.some((entry) => entry.open)) return;
      trigger?.focus({ preventScroll: true });
      trigger = null;
      current = null;
    });
  }

  void boot();
}
