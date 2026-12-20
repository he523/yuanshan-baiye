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
  joinedLabel,
  type DraftField,
  type Member,
  type MemberDraft,
  type Play,
  type Role,
  type SchoolInfo,
  SCHOOL_LIMIT,
  joinSchools,
  parseSchoolSelection,
  schoolInfo,
  splitSchools,
} from "./members/model";
import { fileToPortrait } from "./members/image";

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

  const detail = need<HTMLDialogElement>("[data-member-dialog]");
  const formDialog = need<HTMLDialogElement>("[data-member-form-dialog]");
  const deleteDialog = need<HTMLDialogElement>("[data-member-delete-dialog]");

  const detailPortrait = need<HTMLElement>("[data-member-portrait]", detail);
  const detailName = need<HTMLElement>("[data-member-name]", detail);
  const detailRole = need<HTMLElement>("[data-member-role]", detail);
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
  let formMode: "create" | "edit" = "create";
  let portraitValue: string | null | undefined;
  let formBusy = false;
  let deleteBusy = false;
  let loaded = false;
  let announced = "";
  const portraits = new Map<string, string | null>();

  /* ---------------- 渲染 ---------------- */

  const chip = (key: string, label: string, count: number): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip" + (filter === key ? " is-on" : "");
    button.dataset.filter = key;
    button.setAttribute("aria-pressed", String(filter === key));
    button.append(document.createTextNode(label + " "));
    const badge = document.createElement("span");
    badge.textContent = pad(count);
    button.append(badge);
    return button;
  };

  const renderFilters = (): void => {
    filters.replaceChildren();
    if (members.length === 0) {
      filters.hidden = true;
      return;
    }
    filters.hidden = false;
    const entries: Array<{ key: string; label: string; count: number }> = [
      { key: FILTER_ALL, label: "全部", count: members.length },
    ];
    for (const play of PLAYS) {
      const count = members.filter((member) => member.playstyle.includes(play)).length;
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

  const buildCard = (member: Member, index: number): HTMLLIElement => {
    const item = document.createElement("li");
    item.className = "member";
    item.dataset.plays = member.playstyle.join(" ");
    item.dataset.id = member.id;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "member__btn";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", "查看 " + member.name + " 的名册");

    const no = document.createElement("span");
    no.className = "member__no";
    no.textContent = pad(index + 1);

    const name = document.createElement("span");
    name.className = "member__name";
    name.textContent = member.name;

    const role = document.createElement("span");
    role.className = "member__role";
    if (member.school) {
      const names = splitSchools(member.school);
      if (names.length) names.forEach((name) => role.append(schoolBadge(name, "school-ico--card")));
      else role.append(schoolBadge(member.school, "school-ico--card"));
      role.append(document.createTextNode(" " + member.role + " · " + member.school));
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
    item.append(button);
    return item;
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
    const signature = members
      .map((member) => [member.id, member.name, member.school, member.role, member.motto, member.portrait ?? "", member.updatedAt ?? ""].join("\u0001"))
      .join("\u0002");
    if (!force && signature === announced) return;
    announced = signature;
    $$<HTMLElement>("[data-member-count]").forEach((el) => {
      el.dataset.count = String(members.length);
      el.textContent = String(members.length);
    });
    document.dispatchEvent(
      new CustomEvent("roster:change", {
        detail: {
          members: members.map((member) => ({
            id: member.id,
            name: member.name,
            school: member.school,
            role: member.role,
            motto: member.motto,
            portrait: member.portrait ?? null,
          })),
          portraitId: members.map((member) => member.id + ":" + (member.updatedAt ?? "")).join("|"),
          portrait: (id: string) => (store ? store.portrait(id) : Promise.resolve(null)),
          portraits: (ids: string[]) =>
            store ? store.portraits(ids) : Promise.resolve(new Map(ids.map((id) => [id, null]))),
        },
      }),
    );
  };
  document.addEventListener("gallery:ready", () => announceRoster(true));

  const render = (): void => {
    renderFilters();
    list.replaceChildren();
    list.classList.remove("is-loading");
    list.hidden = members.length === 0;
    filters.hidden = members.length === 0;
    if (members.length === 0) {
      renderEmpty("empty");
    } else {
      empty.hidden = true;
      members.forEach((member, index) => list.append(buildCard(member, index)));
    }

    const total = members.length;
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
    const toggle = (): void => {
      $$<HTMLLIElement>(".member", list).forEach((item) => {
        if (item.classList.contains("member--ghost")) return;
        const id = item.dataset.id;
        const member = members.find((entry) => entry.id === id);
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
    if (portraits.has(member.id)) {
      paintPortrait(portraits.get(member.id) ?? null);
      return;
    }
    detailPortrait.classList.add("is-loading");
    detailPortrait.replaceChildren(monogram(member.name));
    try {
      const source = (await store?.portrait(member.id)) ?? null;
      portraits.set(member.id, source);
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
  };

  const pickCheckbox = (play: Play, checked: boolean): void => {
    const input = form.querySelector<HTMLInputElement>('input[name="playstyle"][value="' + play + '"]');
    if (input) input.checked = checked;
  };

  const openForm = (mode: "create" | "edit", member?: Member): void => {
    formMode = mode;
    editing = member ?? null;
    portraitValue = undefined;
    form.reset();
    clearFormError();
    formNotice.hidden = store?.status !== "demo";
    formNotice.textContent = "本地演示：保存只在这台设备，不会同步给其他同袍。";
    formKicker.textContent = mode === "create" ? "同袍录 · 新页" : "同袍录 · 改页";
    formTitle.textContent = mode === "create" ? "登记入册" : "改这一页";
    formSubmit.textContent = mode === "create" ? "写入名册" : "保存这一页";
    confirmRow.hidden = mode !== "create";
    guildRow.hidden = mode !== "create";
    codeLabel.textContent = mode === "create" ? "设置本人密语" : "本人密语";
    codeInput.autocomplete = mode === "create" ? "new-password" : "current-password";
    codeInput.value = "";
    code2Input.value = "";
    guildInput.value = "";
    nameInput.value = member?.name ?? "";
    roleSelect.value = member?.role ?? "社众";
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
        name: read("name"),
        role: read("role") as Role,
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
        if (typeof portraitValue === "string") payload.portrait = portraitValue;
        await store.create(payload, code, guild);
        closeForm();
        await reloadAfterChange();
        showToast("「" + draft.name + "」已写入名册。");
      } else if (editing) {
        const patch: MemberPatch = { ...draft };
        if (portraitValue !== undefined) patch.portrait = portraitValue;
        await store.update(editing.id, patch, code);
        portraits.delete(editing.id);
        const nextPortrait = portraitValue;
        closeForm();
        await reloadAfterChange();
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
      if (deleteDialog.open) deleteDialog.close();
      if (detail.open) detail.close();
      deleteTarget = null;
      await reloadAfterChange();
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

  const reloadAfterChange = async (): Promise<void> => {
    if (!store) return;
    try {
      members = await store.list();
      loaded = true;
      render();
      announceRoster(true);
    } catch (error) {
      showToast("改动已提交，但名册没刷新：" + errorText(error));
    }
  };

  const load = async (showSkeleton: boolean): Promise<void> => {
    if (!store) return;
    if (showSkeleton) skeleton();
    try {
      members = await store.list();
      loaded = true;
      render();
      announceRoster(true);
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
  retryBtn.addEventListener("click", () => void boot());

  filters.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-filter]");
    if (!button?.dataset.filter) return;
    applyFilter(button.dataset.filter, true);
  });

  list.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>(".member__btn");
    if (!button) return;
    const item = button.closest<HTMLLIElement>(".member");
    const member = members.find((entry) => entry.id === item?.dataset.id);
    if (member) openMember(member, button);
  });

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
    paintUpload(null, editing);
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const label = pickBtn.textContent ?? "选一张";
    pickBtn.disabled = true;
    pickBtn.textContent = "处理中…";
    clearFormError();
    try {
      portraitValue = await fileToPortrait(file);
      paintUpload(portraitValue, editing);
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
