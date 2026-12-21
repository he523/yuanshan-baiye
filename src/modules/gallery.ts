import { $, $$, lockScroll, prefersReducedMotion } from "./util";
import { SCHOOL_FAMILIES, schoolInfo, splitSchools } from "./members/model";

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
  /** 同袍影集里的成员 id；静态 seed 没有 */
  id?: string;
  portraitId?: string;
};

type RosterMember = {
  id: string;
  name: string;
  school?: string;
  kind?: string;
  role: string;
  motto: string;
};

type RosterDetail = {
  members: RosterMember[];
  portrait?: (id: string) => Promise<string | null>;
  portraitThumbs?: (ids: string[]) => Promise<Map<string, string | null>>;
  /** 只随「照片换过」递增的版本号；改名字/签名不会让整墙重下图片。 */
  versions?: Record<string, number>;
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

const xml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);

/** 没有上传形象照的同袍，用「流派字印 + 名字」生成一张可进入影集的卡片。 */
const memberPoster = (member: RosterMember): string => {
  const primarySchool = splitSchools(member.school ?? "")[0] ?? "";
  const info = schoolInfo(primarySchool);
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


/** 墙上最多为多少人换真实形象照：格子只有 ~180px，再多也看不出来。 */
const TILE_FETCH_CAP = 20;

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
  let portraitVersions = new Map<string, number>();
  const portraitCache = new Map<string, string | null>();
  /* 详情原图入口：roster:change 时由 roster 注入；先声明，避免 gallery:ready 同步回包时撞 TDZ。 */
  let detailPortrait: (shot: Shot) => Promise<string | null> = async () => null;
  const thumbs = new Map<string, string>();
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
  let builtShots = 0;
  let builtLabels = "";
  let builtGeometry = "";
  /* index → 该格在四/五行里的所有副本；paintShot 不再扫整墙。 */
  let tileIndex = new Map<number, HTMLElement[]>();

  /**
   * 前三行（移动端前四行）只放同袍，最后一行只放静态主图。
   * 行数与每行格数按容器实测算，人少时在行内循环铺满，人还没回来时整面墙先铺主图。
   */
  let buildToken = 0;

  const buildRows = (count = rowCount()): void => {
    const token = ++buildToken;
    /* 先把 rows 容器点亮（display:none 时量出来全是 0）：
       否则一组会一路补到 64 格，--dur 还会被算成 0s，整面墙就定住了。 */
    montage.classList.add("is-enhanced");
    rowsEl.replaceChildren();
    const stageWidth = Math.max(320, stage.clientWidth);
    const memberRows = memberShots.length > 0 ? Math.max(1, count - 1) : 0;
    /* 每行从名册的不同位置起转，一行里就不会老看到同样几个人。 */
    const memberStride = memberRows > 0 ? Math.max(1, Math.ceil(memberShots.length / memberRows)) : 0;
    builtRows = count;
    builtGeometry = count + "|" + Math.round(stageWidth) + "x" + Math.round(stage.clientHeight);
    builtShots = shots.length;
    builtLabels = shots.map((shot) => shot.cap + "\u00b7" + shot.sub).join("|");
    tileIndex = new Map();

    const buildRow = (rowIndex: number, done: () => void): void => {
      const useMembers = rowIndex < memberRows;
      const pool = useMembers ? memberShots : baseShots;
      /* 同袍按行顺次取：同一个人不会在一行里挨着出现；静态图只占一行，按原顺序铺。 */
      const start = useMembers ? rowIndex * memberStride : 0;
      const row = document.createElement("div");
      row.className = "montage__row";
      row.dataset.source = useMembers ? "members" : "default";
      const track = document.createElement("div");
      track.className = "montage__track";
      track.style.setProperty("--offset", String(rowIndex * 43) + "px");

      const set = document.createElement("div");
      set.className = "montage__set";
      /* 先挂进文档再量：脱开的节点 getBoundingClientRect() 是 0，只能退回猜一个宽度。 */
      track.append(set);
      row.append(track);
      rowsEl.append(row);
      /* 量出第一格的真实宽度（人物卡 --ar 0.58、主图卡 1.5，一个比例算不准），
         再按宽度铺满视口：铺不满时克隆的接缝会落在屏幕中间，循环一眼就看出来。 */
      set.append(makeTile(pool[start % pool.length], 0));
      /* 只量一次：格子宽度是固定的，算出要几格后分批补齐，避免单帧长任务。 */
      const tileWidth = Math.max(1, set.getBoundingClientRect().width);
      const needed = Math.min(64, Math.max(1, Math.ceil((stageWidth + 8) / tileWidth) + 1));
      let position = 1;

      const finish = (): void => {
        /* 无缝循环靠「一组 + 一份克隆」：一组正好比整轮多 1 格时，
           克隆的第一格会和本组最后一格是同一个人，接缝处就并排站着两张一样的卡。 */
        if (pool.length > 1 && set.childElementCount % pool.length === 1) {
          set.append(makeTile(pool[(start + set.childElementCount) % pool.length], set.childElementCount));
        }

        const clone = set.cloneNode(true) as HTMLElement;
        clone.setAttribute("aria-hidden", "true");
        clone.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
          button.tabIndex = -1;
        });

        track.append(clone);

        /* 速度按像素算：一组变长后仍保持同一股流速，不会因为窗口高矮忽快忽慢。 */
        const pace = prefersReducedMotion() ? 1.8 : 1;
        const speed = 20 + rowIndex * 2;
        /* 宽度量不到时退回一个稳妥的时长，宁可慢一点也不能 0s（0s + infinite = 不动）。 */
        const width = tileWidth * set.childElementCount;
        const seconds = width > 16 ? (width / speed) * pace : 64 + rowIndex * 4;
        track.style.setProperty("--dur", seconds.toFixed(1) + "s");

        row.querySelectorAll<HTMLElement>("[data-montage-item]").forEach((tile) => {
          const index = Number(tile.dataset.index);
          const bucket = tileIndex.get(index);
          if (bucket) bucket.push(tile);
          else tileIndex.set(index, [tile]);
        });
        done();
      };

      const fill = (): void => {
        if (token !== buildToken) return;
        const end = Math.min(needed, position + 8);
        while (position < end) {
          set.append(makeTile(pool[(start + position) % pool.length], position));
          position += 1;
        }
        if (position < needed) {
          requestAnimationFrame(fill);
          return;
        }
        finish();
      };

      requestAnimationFrame(fill);
    };

    const buildNext = (rowIndex: number): void => {
      if (token !== buildToken || rowIndex >= count) return;
      buildRow(rowIndex, () => buildNext(rowIndex + 1));
    };
    buildNext(0);
  };

  /** 同一批 id 只发一次缩略图请求；null 也缓存，避免反复查空。 */
  const loadPortraitBatch = async (ids: string[], detail: RosterDetail): Promise<void> => {
    const missing = Array.from(new Set(ids)).filter((id) => !thumbs.has(id));
    if (missing.length === 0) return;
    const key = missing.slice().sort().join("\u0001");
    let promise = portraitBatch?.key === key ? portraitBatch.promise : null;
    if (!promise) {
      promise = detail.portraitThumbs
        ? detail.portraitThumbs(missing)
        : Promise.resolve(new Map<string, string | null>(missing.map((id) => [id, null])));
      const current = promise;
      portraitBatch = { key, promise: current };
      void current.finally(() => {
        if (portraitBatch?.promise === current) portraitBatch = null;
      }).catch(() => undefined);
    }
    let map: Map<string, string | null>;
    try {
      map = await promise;
    } catch {
      /* 网络失败不写 null：下次进影集还能重试，不会把临时错误钉成「没有照片」。 */
      return;
    }
    for (const id of missing) {
      const value = map.get(id) ?? null;
      if (value) thumbs.set(id, value);
    }
  };

  /** 只换某张格子的图，不重建整面墙：重建会打断流动、重排整屏 DOM。 */
  const paintShot = (shot: Shot): void => {
    const tiles = tileIndex.get(shot.index) ?? [];
    tiles.forEach((tile) => {
      const image = tile.querySelector<HTMLImageElement>("img");
      if (!image || image.getAttribute("src") === shot.src) return;
      image.src = shot.src;
      image.alt = shot.alt;
    });
  };

  const memberShot = (member: RosterMember, index: number): Shot => {
    const thumb = thumbs.get(member.id);
    const hasThumb = typeof thumb === "string" && thumb.length > 0;
    const hash = Array.from(member.name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
    /* 无照片时字印 SVG 只生成一次：它同时用于大图与格子，重复生成纯属白算。 */
    const poster = hasThumb ? "" : memberPoster(member);
    return {
      index: baseShots.length + index,
      id: member.id,
      portraitId: member.id,
      cap: member.name,
      sub: [member.school, member.role].filter(Boolean).join(" · "),
      note: member.motto || "远山同袍，山中留影。",
      /* 先拿缩略图占位；只有打开详情时才用 portrait() 换 900px 原图。 */
      full: thumb ?? poster,
      shape: ["portrait", "tall", "square"][index % 3],
      tilt: String(((hash % 9) - 4).toFixed(1)),
      src: thumb ?? poster,
      alt: member.name + (hasThumb ? "的形象照" : "的流派字印"),
    };
  };

  /** 只取 240px 缩略图铺格子；原图留到打开详情那一刻再取。 */
  const upgradeTiles = async (detail: RosterDetail, token: number): Promise<void> => {
    const targets = memberShots.slice(0, TILE_FETCH_CAP);
    const ids = targets.map((shot) => shot.id).filter((id): id is string => typeof id === "string");
    if (ids.length === 0) return;
    await loadPortraitBatch(ids, detail);
    for (const shot of targets) {
      if (token !== memberRequest) return;
      const id = shot.id;
      const thumb = id ? thumbs.get(id) : undefined;
      if (!id || !thumb) continue;
      shot.full = thumb;
      shot.src = thumb;
      shot.alt = shot.cap + "的形象照";
      if (builtShots === shots.length) paintShot(shot);
    }
  };

  const syncMemberFlood = (detail: RosterDetail): void => {
    const token = ++memberRequest;
    detailPortrait = async (shot) =>
      shot.portraitId && detail.portrait ? detail.portrait(shot.portraitId) : null;
    if (detail.versions) {
      const versions = detail.versions;
      /* 只淘汰照片版本变了的 id；名单里消失的 id 一并清掉。 */
      for (const [id, version] of Object.entries(versions)) {
        if ((portraitVersions.get(id) ?? 0) !== version) {
          portraitCache.delete(id);
          thumbs.delete(id);
        }
      }
      for (const id of portraitVersions.keys()) {
        if (!(id in versions)) {
          portraitCache.delete(id);
          thumbs.delete(id);
        }
      }
      portraitVersions = new Map(Object.entries(versions));
    }
    memberShots = detail.members.map((member, index) => memberShot(member, index));
    /* 同袍在前、静态主图在后：这个顺序同时决定格子编号与「点哪张开哪张」的索引。 */
    shots = [...memberShots, ...baseShots];
    shots.forEach((shot, position) => {
      shot.index = position;
    });
    if (totalEl) totalEl.textContent = String(shots.length);
    if (framesEl) framesEl.textContent = String(shots.length);
    /* 先用地板字印把人铺满（名字、流派、位置都在），真实形象照随后逐张换上。 */
    const labels = shots.map((shot) => shot.cap + "\u00b7" + shot.sub).join("|");
    if (builtRows === 0 || builtShots !== shots.length || builtLabels !== labels) buildRows();
    else shots.forEach((shot) => paintShot(shot));
    void upgradeTiles(detail, token);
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

  if (builtRows === 0) buildRows();
  montage.classList.toggle("is-calm", motionQuery.matches);

  mobileRows.addEventListener("change", () => {
    const next = rowCount();
    if (next !== builtRows) buildRows(next);
  });

  motionQuery.addEventListener("change", syncMotion);

  /* 进场前这块屏幕还是 display:none，量到的宽度是 0，行高会退回 72px 的下限，铺不满；
     等它真正显示出来（或窗口改大小）再按真实尺寸重排一次。 */
  if (typeof ResizeObserver === "function") {
    let retimer = 0;
    const watchStage = new ResizeObserver(() => {
      window.clearTimeout(retimer);
      retimer = window.setTimeout(() => {
        if (!montage.classList.contains("is-enhanced")) return;
        const next = rowCount();
        const geometry = next + "|" + Math.round(Math.max(320, stage.clientWidth)) + "x" + Math.round(stage.clientHeight);
        if (geometry !== builtGeometry) buildRows(next);
      }, 160);
    });
    watchStage.observe(stage);
  }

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

  const loadFullPortrait = async (shot: Shot): Promise<void> => {
    if (!shot.portraitId) return;
    const id = shot.portraitId;
    const cached = portraitCache.get(id);
    if (cached !== undefined) {
      if (cached && shots[current] === shot) {
        detailImg.src = cached;
        detailBlur.style.backgroundImage = 'url("' + cached + '")';
      }
      return;
    }
    try {
      const full = (await detailPortrait(shot)) ?? null;
      portraitCache.set(id, full);
      if (full && shots[current] === shot) {
        detailImg.src = full;
        detailBlur.style.backgroundImage = 'url("' + full + '")';
      }
    } catch {
      /* 原图取不到就继续用缩略图，不打断详情。 */
    }
  };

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

    /* 详情先用缩略图立即出画，原图异步换入；相邻页只预载缩略图，不再预取两张 900px。 */
    void loadFullPortrait(shot);
    const next = shots[(current + 1) % total];
    const prev = shots[(current - 1 + total) % total];
    for (const shotNext of [next, prev]) {
      if (!shotNext.src || shotNext.src.startsWith("data:image/svg")) continue;
      const preload = new Image();
      preload.src = shotNext.src;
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
