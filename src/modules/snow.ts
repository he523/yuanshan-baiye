import { prefersReducedMotion } from "./util";

type Flake = {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
};

export function initSnow(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return () => undefined;

  let width = 0;
  let height = 0;
  let flakes: Flake[] = [];
  let raf = 0;
  let lastTime = 0;
  let running = false;
  let visible = true;
  const pointer = { x: 0.5 };
  const reduced = prefersReducedMotion();

  const make = (): Flake => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: 0.5 + Math.random() * 1.8,
    vy: 14 + Math.random() * 36,
    vx: -5 + Math.random() * 10,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.22 + Math.random() * 0.5,
  });

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(150, Math.max(26, Math.round((width * height) / 15500)));
    flakes = Array.from({ length: count }, make);
    if (reduced) draw(0);
  };

  const draw = (dt: number): void => {
    ctx.clearRect(0, 0, width, height);
    const wind = (pointer.x - 0.5) * 26;
    for (const f of flakes) {
      f.phase += dt * 0.00035;
      f.y += f.vy * dt * 0.001;
      f.x += (f.vx + wind + Math.sin(f.phase) * 9) * dt * 0.001;
      if (f.y > height + 6) {
        f.y = -6;
        f.x = Math.random() * width;
      }
      if (f.x < -10) f.x = width + 8;
      if (f.x > width + 10) f.x = -8;
      ctx.beginPath();
      ctx.fillStyle = "rgba(244, 240, 231, " + f.alpha.toFixed(3) + ")";
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      if (f.r > 1.8) {
        ctx.beginPath();
        ctx.fillStyle = "rgba(244, 240, 231, " + (f.alpha * 0.16).toFixed(3) + ")";
        ctx.arc(f.x, f.y, f.r * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const loop = (now: number): void => {
    if (!running) return;
    const dt = Math.min(48, now - (lastTime || now));
    lastTime = now;
    draw(dt);
    raf = requestAnimationFrame(loop);
  };

  const start = (): void => {
    if (reduced || running || !visible || document.hidden) return;
    running = true;
    lastTime = 0;
    raf = requestAnimationFrame(loop);
  };

  const stop = (): void => {
    running = false;
    cancelAnimationFrame(raf);
  };

  resize();
  start();

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);

  window.addEventListener("pointermove", (e) => {
    pointer.x = e.clientX / window.innerWidth;
  }, { passive: true });

  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
    else stop();
  }, { threshold: 0 });
  io.observe(canvas);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  return () => {
    stop();
    ro.disconnect();
    io.disconnect();
    ctx.clearRect(0, 0, width, height);
  };
}
