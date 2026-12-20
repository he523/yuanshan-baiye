import { $, $$, lockScroll, prefersReducedMotion } from "./util";
import { SCHOOL_FAMILIES, schoolInfo } from "./members/model";

type Shot = {
  index: number;
  cap: string;
  sub: string;
  note: string;
  full: string;
  shape: string;
  tilt: string;
  src: string;
  alt: string;
};

type RosterMember = {
  id: string;
  name: string;
  school?: string;
  role: string;
  motto: string;
};

type RosterDetail = {
  members: RosterMember[];
  portrait?: (id: string) => Promise<string | null>;
  portraits?: (ids: string[]) => Promise<Map<string, string | null>>;
  portraitId?: string;
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

const xml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);

/** 没有上传形象照的同袍，用「流派字印 + 名字」生成一张可进入影集的卡片。 */
const memberPoster = (member: RosterMember): string => {
  const info = schoolInfo(member.school ?? "");
  const tone = info ? SCHOOL_FAMILIES[info.family].tone : "#c4915d";
  const glyph = info?.glyph ?? Array.from(member.name)[0] ?? "山";
  const name = xml(member.name);
  const school = xml(member.school || "远山");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900">' +
    '<defs><radialGradient id="g" cx="78%" cy="18%" r="82%">' +
    '<stop offset="0" stop-color="' + tone + '" stop-opacity=".5"/>' +
    '<stop offset="1" stop-color="#17110b" stop-opacity="0"/>' +
    "</radialGradient></defs>" +
    '<rect width="720" height="900" fill="#17110b"/>' +
    '<rect width="720" height="900" fill="url(#g)"/>' +
    '<circle cx="360" cy="390" r="238" fill="none" stroke="' + tone + '" stroke-opacity=".35"/>' +
    '<circle cx="360" cy="390" r="262" fill="none" stroke="' + tone + '" stroke-opacity=".12"/>' +
    '<text x="360" y="500" text-anchor="middle" fill="' + tone + '" font-family="serif" font-size="300" font-weight="600">' + glyph + "</text>" +
    '<text x="360" y="706" text-anchor="middle" fill="#f6efe2" font-family="serif" font-size="40" letter-spacing="6">' + name + "</text>" +
    '<text x="360" y="758" text-anchor="middle" fill="' + tone + '" font-family="monospace" font-size="20" letter-spacing="4">' + school + "</text>" +
    '<text x="360" y="824" text-anchor="middle" fill="#f6efe2" fill-opacity=".38" font-family="monospace" font-size="14" letter-spacing="5">YUANSHAN · PORTRAIT</text>' +
    "</svg>";
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
};

/**
 * 05 · 影集
 *
 * 静态 seed 保证无 JS / reduced-motion 时仍能看图；有 JS 时把 seed
 * 复制成多行无缝轨道，点击任意卡片展开旋转详情。
 */
export function initGallery(): void {
  const montage = $<HTMLElement>("[data-montage]");
  const stage = $<HTMLElement>("[data-montage-stage]");
  const seed = $<HTMLElement>("[data-montage-seed]");
  const rowsEl = $<HTMLElement>("[data-montage-rows]");
  const dialog = $<HTMLDialogElement>("[data-montage-dialog]");
  if (!montage || !stage || !seed || !rowsEl || !dialog) return;

  const totalEl = $<HTMLElement>("[data-montage-total]", montage);
  const framesEl = $<HTMLElement>("[data-montage-frames]", montage);

  const seeds = $$<HTMLButtonElement>("[data-montage-item]", seed);
  if (seeds.length === 0) return;

  const baseShots: Shot[] = seeds.map((el, index) => {
    const image = el.querySelector<HTMLImageElement>("img");
    el.dataset.index = String(index);
    return {
      index,
      cap: el.dataset.cap ?? "",
      sub: el.dataset.sub ?? "",
      note: el.dataset.note ?? "",
      full: el.dataset.full ?? "",
      shape: el.dataset.shape ?? "wide",
      tilt: el.dataset.tilt ?? "0",
      src: image?.dataset.src ?? image?.getAttribute("src") ?? "",
      alt: image?.alt ?? "",
    };
  });

  let shots: Shot[] = [...baseShots];
  let memberShots: Shot[] = [];
  let memberRequest = 0;
  let portraitVersion = "";
  const portraitCache = new Map<string, string | null>();
  let portraitBatch: { key: string; promise: Promise<Map<string, string | null>> } | null = null;

  const pause = $<HTMLButtonElement>("[data-montage-pause]", montage);
  pause?.addEventListener("click", () => {
    const paused = montage.classList.toggle("is-paused");
    pause.setAttribute("aria-pressed", String(paused));
    pause.setAttribute("aria-label", paused ? "继续流动" : "停住流动");
    const label = pause.querySelector("span");
    if (label) label.textContent = paused ? "继续流动" : "停住流动";
  });

  const makeTile = (shot: Shot, position: number): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mtile";
    button.dataset.montageItem = "";
    button.dataset.index = String(shot.index);
    button.dataset.shape = shot.shape;
    button.dataset.tilt = shot.tilt;
    button.style.setProperty("--tilt", shot.tilt + "deg");
    button.style.setProperty("--shift", String(((position % 5) - 2) * 2.6) + "px");
    button.setAttribute("aria-label", "展开：" + shot.cap);

    const media = document.createElement("span");
    media.className = "mtile__media";
    const image = document.createElement("img");
    image.src = shot.src;
    image.alt = shot.alt;
    image.decoding = "async";
    image.loading = position < 5 ? "eager" : "lazy";
    media.append(image);

    const veil = document.createElement("span");
    veil.className = "mtile__veil";
    veil.setAttribute("aria-hidden", "true");

    const copy = document.createElement("span");
    copy.className = "mtile__copy";
    const no = document.createElement("span");
    no.className = "mtile__no";
    no.textContent = pad2(shot.index + 1);
    const title = document.createElement("strong");
    title.textContent = shot.cap;
    const sub = document.createElement("small");
    sub.textContent = shot.sub;
    copy.append(no, title, sub);

    button.append(media, veil, copy);
    return button;
  };

  const mobileRows = window.matchMedia("(max-width: 560px)");
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rowCount = (): number => (mobileRows.matches ? 5 : 4);
  let builtRows = 0;

  const buildRows = (count = rowCount()): void => {
    rowsEl.replaceChildren();
    const stageWidth = Math.max(320, stage.clientWidth);
    const rowHeight = Math.max(72, (stage.clientHeight - (count - 1) * 12) / count);
    const minFill = Math.max(7, Math.ceil(stageWidth / (rowHeight * 1.25)) + 2);
    const perRow = Math.max(minFill, Math.ceil(shots.length / count));
    for (let rowIndex = 0; rowIndex < count; rowIndex += 1) {
      const row = document.createElement("div");
      row.className = "montage__row";
      const track = document.createElement("div");
      track.className = "montage__track";
      const pace = prefersReducedMotion() ? 1.8 : 1;
      track.style.setProperty("--dur", ((56 + rowIndex * 10) * pace).toFixed(1) + "s");
      track.style.setProperty("--offset", String(rowIndex * 43) + "px");

      const set = document.createElement("div");
      set.className = "montage__set";
      for (let position = 0; position < perRow; position += 1) {
        const shot = shots[(rowIndex * perRow + position) % shots.length];
        set.append(makeTile(shot, position));
      }

      const clone = set.cloneNode(true) as HTMLElement;
      clone.setAttribute("aria-hidden", "true");
      clone.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
        button.tabIndex = -1;
      });

      track.append(set, clone);
      row.append(track);
      rowsEl.append(row);
    }
    builtRows = count;
    montage.classList.add("is-enhanced");
  };

  /** 同一批 id 只发一次请求；null 也缓存，避免反复查空。 */
  const loadPortraitBatch = async (ids: string[], detail: RosterDetail): Promise<void> => {
    const missing = Array.from(new Set(ids)).filter((id) => !portraitCache.has(id));
    if (missing.length === 0) return;
    const key = missing.slice().sort().join("\u0001");
    let promise = portraitBatch?.key === key ? portraitBatch.promise : null;
    if (!promise) {
      promise = detail.portraits
        ? detail.portraits(missing)
        : Promise.all(
            missing.map(async (id) => {
              try {
                return [id, (await detail.portrait?.(id)) ?? null] as const;
              } catch {
                return [id, null] as const;
              }
            }),
          ).then((entries) => new Map(entries));
      const current = promise;
      portraitBatch = { key, promise: current };
      void current.finally(() => {
        if (portraitBatch?.promise === current) portraitBatch = null;
      }).catch(() => undefined);
    }
    const map = await promise.catch(() => new Map<string, string | null>());
    for (const id of missing) portraitCache.set(id, map.get(id) ?? null);
  };

  const syncMemberFlood = async (detail: RosterDetail): Promise<void> => {
    const token = ++memberRequest;
    if (detail.portraitId !== undefined && detail.portraitId !== portraitVersion) {
      portraitVersion = detail.portraitId;
      portraitCache.clear();
    }
    await loadPortraitBatch(detail.members.map((member) => member.id), detail);
    if (token !== memberRequest) return;
    memberShots = detail.members.map((member, index) => {
      const src = portraitCache.get(member.id) ?? null;
      const image = typeof src === "string" && src.length > 0 ? src : memberPoster(member);
      const hash = Array.from(member.name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
      return {
        index: baseShots.length + index,
        cap: member.name,
        sub: [member.school, member.role].filter(Boolean).join(" · "),
        note: member.motto || "远山同袍，山中留影。",
        full: image,
        shape: ["portrait", "tall", "square"][index % 3],
        tilt: String(((hash % 9) - 4).toFixed(1)),
        src: image,
        alt: member.name + (src ? "的形象照" : "的流派字印"),
      };
    });
    shots = [...baseShots, ...memberShots];
    if (totalEl) totalEl.textContent = String(shots.length);
    if (framesEl) framesEl.textContent = String(shots.length);
    buildRows();
  };

  document.addEventListener("roster:change", (event) => {
    const detail = (event as CustomEvent<RosterDetail>).detail;
    if (detail) void syncMemberFlood(detail);
  });
  document.dispatchEvent(new CustomEvent("gallery:ready"));

  const syncMotion = (): void => {
    montage.classList.toggle("is-calm", motionQuery.matches);
    if (montage.classList.contains("is-enhanced")) buildRows(rowCount());
  };

  buildRows();
  montage.classList.toggle("is-calm", motionQuery.matches);

  mobileRows.addEventListener("change", () => {
    const next = rowCount();
    if (next !== builtRows) buildRows(next);
  });

  motionQuery.addEventListener("change", syncMotion);

  const detailImg = $<HTMLImageElement>("[data-montage-img]", dialog);
  const detailBlur = $<HTMLElement>("[data-montage-blur]", dialog);
  const detailVisual = $<HTMLElement>(".mcard__visual", dialog);
  const detailTitle = $<HTMLElement>("[data-montage-title]", dialog);
  const detailSub = $<HTMLElement>("[data-montage-sub]", dialog);
  const detailNo = $<HTMLElement>("[data-montage-no]", dialog);
  const detailCount = $<HTMLElement>("[data-montage-count]", dialog);
  const detailNote = $<HTMLElement>("[data-montage-note]", dialog);
  const detailCard = $<HTMLElement>("[data-montage-card]", dialog);
  const closeBtn = $<HTMLButtonElement>("[data-montage-close]", dialog);
  const prevBtn = $<HTMLButtonElement>("[data-montage-prev]", dialog);
  const nextBtn = $<HTMLButtonElement>("[data-montage-next]", dialog);
  if (!detailImg || !detailBlur || !detailVisual || !detailTitle || !detailSub || !detailNo || !detailCount || !detailNote || !detailCard || !closeBtn || !prevBtn || !nextBtn) return;

  let current = 0;
  let lastTrigger: HTMLElement | null = null;
  let closing = false;
  let closeTimer = 0;

  const render = (index: number): void => {
    const total = shots.length;
    current = ((index % total) + total) % total;
    const shot = shots[current];
    detailImg.src = shot.full;
    detailImg.alt = shot.alt;
    detailBlur.style.backgroundImage = shot.full ? 'url("' + shot.full + '")' : "none";
    detailTitle.textContent = shot.cap;
    detailSub.textContent = shot.sub;
    detailNote.textContent = shot.note;
    detailNo.textContent = pad2(current + 1);
    detailCount.textContent = pad2(current + 1) + " / " + pad2(total);
    detailVisual.classList.remove("is-swapping");
    void detailVisual.offsetWidth;
    detailVisual.classList.add("is-swapping");

    const next = shots[(current + 1) % total];
    const prev = shots[(current - 1 + total) % total];
    for (const shotNext of [next, prev]) {
      const preload = new Image();
      preload.src = shotNext.full;
    }
  };

  const close = (): void => {
    if (!dialog.open || closing) return;
    closing = true;
    detailCard.getAnimations().forEach((animation) => animation.cancel());
    dialog.classList.remove("is-open");
    detailCard.classList.remove("is-open");
    detailCard.classList.add("is-closing");
    if (closeTimer) window.clearTimeout(closeTimer);
    const finish = (): void => {
      closeTimer = 0;
      if (dialog.open) dialog.close();
    };
    if (prefersReducedMotion()) finish();
    else closeTimer = window.setTimeout(finish, 430);
  };

  const open = (index: number, trigger: HTMLElement): void => {
    lastTrigger = trigger;
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
    if (!dialog.open) {
      dialog.showModal();
      lockScroll(true);
      document.documentElement.classList.add("is-montage-open");
    }
    closing = false;
    dialog.classList.remove("is-open");
    detailCard.classList.remove("is-open", "is-closing");
    render(index);

    const from = trigger.getBoundingClientRect();
    const to = detailCard.getBoundingClientRect();
    const scale = Math.max(0.14, Math.min(1, from.width / Math.max(1, to.width)));
    const x = from.left + from.width / 2 - (to.left + to.width / 2);
    const y = from.top + from.height / 2 - (to.top + to.height / 2);
    detailCard.style.setProperty("--fly-x", x.toFixed(2) + "px");
    detailCard.style.setProperty("--fly-y", y.toFixed(2) + "px");
    detailCard.style.setProperty("--fly-s", scale.toFixed(4));
    const tiltNumber = Number(trigger.dataset.tilt ?? 0);
    const tilt = String(tiltNumber);
    const startRotate = tiltNumber + (tiltNumber < 0 ? -5 : 5);
    detailCard.style.setProperty("--fly-r", tilt + "deg");
    detailCard.getAnimations().forEach((animation) => animation.cancel());
    dialog.classList.add("is-open");
    detailCard.classList.add("is-open");

    // 详情卡片刚 showModal 时还没有“上一帧”的 transform，CSS transition
    // 不会从缩略图位置起飞；用 WAAPI 明确播放这一段 FLIP。
    const flight = detailCard.animate(
      [
        { transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotate(${startRotate}deg)`, opacity: 0 },
        { transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)", opacity: 1 },
      ],
      {
        duration: prefersReducedMotion() ? 360 : 620,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        fill: "both",
      },
    );
    flight.onfinish = () => flight.cancel();
  };

  const step = (delta: number): void => {
    render(current + delta);
  };

  stage.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("[data-montage-item]");
    if (!button || !stage.contains(button)) return;
    const index = Number(button.dataset.index ?? "0");
    if (!Number.isFinite(index)) return;
    open(index, button);
  });

  closeBtn.addEventListener("click", close);
  prevBtn.addEventListener("click", () => step(-1));
  nextBtn.addEventListener("click", () => step(1));

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  });

  dialog.addEventListener("close", () => {
    closing = false;
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
    dialog.classList.remove("is-open");
    detailCard.classList.remove("is-open", "is-closing");
    document.documentElement.classList.remove("is-montage-open");
    lockScroll(false);
    lastTrigger?.focus({ preventScroll: true });
    lastTrigger = null;
  });

  let startX = 0;
  let startY = 0;
  let tracking = false;
  detailCard.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    tracking = true;
    startX = event.clientX;
    startY = event.clientY;
  });
  detailCard.addEventListener("pointerup", (event) => {
    if (!tracking) return;
    tracking = false;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      step(dx < 0 ? 1 : -1);
    }
  });
  detailCard.addEventListener("pointercancel", () => {
    tracking = false;
  });
}
