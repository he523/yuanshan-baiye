import { loadImage, MAX_DATA, MAX_FILE } from "./image";

const VIEW_W = 320;
const VIEW_H = 420;
const OUT_W = 900;
const OUT_H = 1200;
const THUMB_W = 240;
const THUMB_H = 320;

type CropState = {
  image: HTMLImageElement;
  zoom: number;
  cx: number;
  cy: number;
};

const clamp = (value: number, min: number, max: number): number =>
  min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value));

/**
 * 裁一张竖幅形象照：拖动改构图、滚轮或滑杆缩放，确认后返回 900×1200 原图与
 * 240×320 缩略图。取消返回 null。原图守 295KB 上限：先降质，最后才报错。
 */
export type CropResult = { full: string; thumb: string };

export function cropPortrait(source: File | string): Promise<CropResult | null> {
  if (typeof source !== "string") {
    if (!source.type.startsWith("image/")) return Promise.reject(new Error("请选一张图片。"));
    if (source.size > MAX_FILE) return Promise.reject(new Error("图片超过 12MB，先压一压再传。"));
  }

  return new Promise<CropResult | null>((resolve, reject) => {
    const state: CropState = { image: new Image(), zoom: 1, cx: 0, cy: 0 };
    let done = false;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    /* 用 <dialog> 而不是普通 div：裁切面板要盖在已经 showModal 的登记表单之上。 */
    const root = document.createElement("dialog");
    root.className = "crop";
    root.setAttribute("aria-label", "形象照裁剪");
    root.innerHTML = [
      '<div class="crop__panel">',
      '  <p class="crop__kicker">形象照 · 裁影</p>',
      '  <div class="crop__stage" data-crop-stage>',
      '    <canvas class="crop__canvas" data-crop-canvas></canvas>',
      '    <span class="crop__grid" aria-hidden="true"></span>',
      '  </div>',
      '  <label class="crop__zoom"><span>缩放</span><input type="range" min="1" max="3" step="0.01" value="1" data-crop-zoom /></label>',
      '  <p class="crop__hint">拖动照片调整构图，滚轮或滑杆缩放。确认后只存 900×1200 竖幅与 240×320 缩略图，原图不保留。</p>',
      '  <div class="crop__acts">',
      '    <button class="crop__btn" type="button" data-crop-cancel>取消</button>',
      '    <button class="crop__btn crop__btn--go" type="button" data-crop-ok>就用这一张</button>',
      '  </div>',
      '</div>',
    ].join("\n");

    const stage = root.querySelector<HTMLElement>("[data-crop-stage]")!;
    const canvas = root.querySelector<HTMLCanvasElement>("[data-crop-canvas]")!;
    const zoomInput = root.querySelector<HTMLInputElement>("[data-crop-zoom]")!;
    const okBtn = root.querySelector<HTMLButtonElement>("[data-crop-ok]")!;
    const cancelBtn = root.querySelector<HTMLButtonElement>("[data-crop-cancel]")!;

    const scaleOf = (): number => {
      const cover = Math.max(VIEW_W / state.image.naturalWidth, VIEW_H / state.image.naturalHeight);
      return cover * state.zoom;
    };

    const paint = (): void => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(VIEW_W * ratio);
      const height = Math.round(VIEW_H * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const scale = scaleOf();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#0e0c0a";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.drawImage(
        state.image,
        VIEW_W / 2 - state.cx * scale,
        VIEW_H / 2 - state.cy * scale,
        state.image.naturalWidth * scale,
        state.image.naturalHeight * scale,
      );
    };

    const settle = (): void => {
      const scale = scaleOf();
      const halfW = VIEW_W / (2 * scale);
      const halfH = VIEW_H / (2 * scale);
      state.cx = clamp(state.cx, halfW, state.image.naturalWidth - halfW);
      state.cy = clamp(state.cy, halfH, state.image.naturalHeight - halfH);
      paint();
    };

    const teardown = (): void => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("crop-open");
      if (root.open) root.close();
      root.remove();
    };

    const close = (value: CropResult | null): void => {
      if (done) return;
      done = true;
      teardown();
      resolve(value);
    };

    const fail = (error: unknown): void => {
      if (done) return;
      done = true;
      teardown();
      reject(error);
    };

    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        close(null);
      }
    }

    const encodeAt = (width: number, height: number, quality: number): string => {
      const scale = Math.max(width / state.image.naturalWidth, height / state.image.naturalHeight) * state.zoom;
      const out = document.createElement("canvas");
      out.width = width;
      out.height = height;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("这台设备的浏览器无法处理图片。");
      ctx.fillStyle = "#141210";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(
        state.image,
        width / 2 - state.cx * scale,
        height / 2 - state.cy * scale,
        state.image.naturalWidth * scale,
        state.image.naturalHeight * scale,
      );
      const webp = out.toDataURL("image/webp", quality);
      if (webp.startsWith("data:image/webp")) return webp;
      return out.toDataURL("image/jpeg", Math.min(0.9, quality + 0.06));
    };

    stage.addEventListener("pointerdown", (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      /* 画布可能被 CSS 缩放，拖动位移要折算回图片像素。 */
      const scale = scaleOf() * (stage.clientWidth / VIEW_W || 1);
      state.cx -= (event.clientX - lastX) / scale;
      state.cy -= (event.clientY - lastY) / scale;
      lastX = event.clientX;
      lastY = event.clientY;
      settle();
    });
    const stop = (event: PointerEvent): void => {
      dragging = false;
      if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    };
    stage.addEventListener("pointerup", stop);
    stage.addEventListener("pointercancel", stop);
    stage.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const next = clamp(state.zoom * Math.exp(-event.deltaY * 0.0015), 1, 3);
        if (next === state.zoom) return;
        state.zoom = next;
        zoomInput.value = String(next);
        settle();
      },
      { passive: false },
    );
    zoomInput.addEventListener("input", () => {
      state.zoom = clamp(Number(zoomInput.value) || 1, 1, 3);
      settle();
    });
    cancelBtn.addEventListener("click", () => close(null));
    okBtn.addEventListener("click", () => {
      try {
        let full = encodeAt(OUT_W, OUT_H, 0.74);
        if (full.length > MAX_DATA) full = encodeAt(OUT_W, OUT_H, 0.6);
        if (full.length > MAX_DATA) throw new Error("这张图裁完还是太大，换一张简单些的。");
        const thumb = encodeAt(THUMB_W, THUMB_H, 0.62);
        close({ full, thumb });
      } catch (error) {
        fail(error);
      }
    });

    loadImage(source)
      .then((image) => {
        if (!image.naturalWidth || !image.naturalHeight) throw new Error("这张图片打不开，换一张试试。");
        state.image = image;
        state.zoom = 1;
        state.cx = image.naturalWidth / 2;
        state.cy = image.naturalHeight * 0.42;
        document.body.append(root);
        root.showModal();
        document.documentElement.classList.add("crop-open");
        document.addEventListener("keydown", onKey);
        settle();
        okBtn.focus({ preventScroll: true });
      })
      .catch((error) => fail(error));
  });
}
