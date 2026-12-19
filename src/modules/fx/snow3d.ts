import { createProgram, fitCanvas, getGL, isDev } from "./gl";

/* A GPU snowfield: every flake lives in 3D, drifts with its own wind, and
   reacts to the cursor. Depth drives size, brightness and parallax, which is
   what makes the layer read as air instead of a flat star texture. */

const VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aSeed;
layout(location = 2) in float aSize;

uniform float uTime;
uniform vec2 uMouse;
uniform float uAspect;
uniform float uDpr;
uniform float uScroll;
uniform float uCalm;

out vec3 vColor;
out float vAlpha;
out float vSoft;

const float TAU = 6.28318530718;

void main() {
  vec3 p = aPos;

  float fall = (0.42 + aSeed.x * 1.15) * mix(1.0, 0.6, uCalm);
  p.y = mod(p.y - uTime * fall + 11.0, 22.0) - 11.0;
  p.x += sin(uTime * (0.22 + aSeed.y * 0.4) + aSeed.z * TAU) * (0.4 + aSeed.z * 1.2) * mix(1.0, 0.65, uCalm);
  p.z += cos(uTime * 0.16 + aSeed.y * TAU) * 0.45;

  vec2 pointer = uMouse * vec2(uAspect * 8.0, 4.4);
  vec2 delta = p.xy - pointer;
  float dist = length(delta) + 0.0001;
  float gust = exp(-dist * dist * 0.075) * 1.8 * mix(1.0, 0.35, uCalm);
  p.xy += (delta / dist) * gust;

  float nearK = 1.0 - clamp((p.z + 26.0) / 28.0, 0.0, 1.0);
  p.x += uMouse.x * (0.35 + nearK * 1.5) * mix(1.0, 0.45, uCalm);
  p.y += uMouse.y * (0.2 + nearK * 0.8) * mix(1.0, 0.45, uCalm);
  p.y += uScroll * (1.4 + aSeed.z * 2.2) * mix(1.0, 0.5, uCalm);

  float depth = 16.0 - p.z;
  float tanHalf = 0.4663;
  vec2 ndc = vec2(p.x / (depth * tanHalf * max(uAspect, 0.35)), p.y / (depth * tanHalf));
  gl_Position = vec4(ndc, 0.0, 1.0);

  float size = aSize * uDpr * 132.0 / depth;
  gl_PointSize = clamp(size, 1.4, 30.0);

  float warm = step(0.92, aSeed.y);
  vColor = mix(vec3(0.82, 0.89, 1.0), vec3(1.0, 0.85, 0.64), warm);

  float twinkleRaw = 0.5 + 0.5 * sin(uTime * (0.7 + aSeed.x * 1.6) + aSeed.z * 21.0);
  float twinkle = mix(twinkleRaw, 0.35 + 0.4 * twinkleRaw, uCalm);
  vAlpha = smoothstep(38.0, 9.0, depth) * (0.3 + 0.52 * aSeed.z) * twinkle;
  vSoft = smoothstep(4.0, 22.0, size);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;

in vec3 vColor;
in float vAlpha;
in float vSoft;
out vec4 fragColor;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  float core = smoothstep(1.0, 0.0, r);
  float halo = smoothstep(1.0, 0.2, r) * 0.32;
  float a = (core * core * (1.0 - vSoft * 0.45) + halo * vSoft) * vAlpha;
  if (a < 0.004) discard;
  fragColor = vec4(vColor * a, a);
}
`;

export type Snow3DHandle = {
  count: number;
  dispose: () => void;
  setEnabled: (value: boolean) => void;
  setCalm: (value: boolean) => void;
  stats: () => { avgAlpha: number; maxAlpha: number };
};

export function initSnow3D(
  canvas: HTMLCanvasElement,
  hero: HTMLElement,
  options: { calm?: boolean } = {},
): Snow3DHandle | null {
  const gl = getGL(canvas);
  if (!gl) return null;
  const program = createProgram(gl, VERTEX, FRAGMENT);
  if (!program) return null;

  let calm = options.calm === true;
  const rect = canvas.getBoundingClientRect();
  const area = Math.max(1, rect.width * rect.height);
  const density = Math.min(1.25, Math.max(0.45, area / (1440 * 900)));
  const base = rect.width < 760 ? 5200 : 16000;
  const count = Math.round(base * density * (calm ? 0.7 : 1));

  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 36;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 22;
    positions[i * 3 + 2] = -26 + Math.random() * 28;
    seeds[i * 3] = Math.random();
    seeds[i * 3 + 1] = Math.random();
    seeds[i * 3 + 2] = Math.random();
    const core = 0.45 + Math.pow(Math.random(), 2.3) * 3.0;
    sizes[i] = Math.random() < 0.02 ? core * 2.4 : core;
  }

  const vao = gl.createVertexArray();
  if (!vao) return null;
  gl.bindVertexArray(vao);

  const attach = (data: Float32Array, size: number, location: number): void => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  };

  attach(positions, 3, 0);
  attach(seeds, 3, 1);
  attach(sizes, 1, 2);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  const uniform = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const u = {
    time: uniform("uTime"),
    mouse: uniform("uMouse"),
    aspect: uniform("uAspect"),
    dpr: uniform("uDpr"),
    scroll: uniform("uScroll"),
    calm: uniform("uCalm"),
  };

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let time = 0;
  let previous = 0;
  let raf = 0;
  let running = false;
  let enabled = true;
  let visible = true;
  let frames = 0;
  let dpr = 1;
  let aspect = 1;
  const mouse = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };
  let scroll = 0;
  let scrollTarget = 0;

  const resize = (): void => {
    const box = fitCanvas(gl, canvas, window.innerWidth < 760 ? 1.5 : 1.75);
    if (box.width === 0 || box.height === 0) return;
    dpr = box.dpr;
    aspect = box.width / box.height;
    gl.useProgram(program);
    gl.uniform1f(u.aspect, aspect);
    gl.uniform1f(u.dpr, dpr);
    gl.uniform1f(u.calm, calm ? 1 : 0);
  };

  const draw = (): void => {
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.time, time);
    gl.uniform2f(u.mouse, mouse.x, mouse.y);
    gl.uniform1f(u.scroll, scroll);
    gl.drawArrays(gl.POINTS, 0, count);
    frames += 1;
  };

  const frame = (now: number): void => {
    if (!running) return;
    const dt = Math.min(48, now - (previous || now));
    previous = now;
    time += dt / 1000;
    mouse.x += (target.x - mouse.x) * 0.05;
    mouse.y += (target.y - mouse.y) * 0.05;
    scroll += (scrollTarget - scroll) * 0.05;
    draw();
    raf = requestAnimationFrame(frame);
  };

  const start = (): void => {
    if (!enabled || running || !visible || document.hidden) return;
    running = true;
    previous = 0;
    raf = requestAnimationFrame(frame);
  };

  const stop = (): void => {
    running = false;
    cancelAnimationFrame(raf);
  };

  const onPointer = (event: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0) return;
    target.x = ((event.clientX - box.left) / box.width) * 2 - 1;
    target.y = -(((event.clientY - box.top) / box.height) * 2 - 1);
  };

  const onLeave = (): void => {
    target.x = 0;
    target.y = 0;
  };

  const onScroll = (): void => {
    const box = hero.getBoundingClientRect();
    scrollTarget = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height)));
  };

  hero.addEventListener("pointermove", onPointer, { passive: true });
  hero.addEventListener("pointerleave", onLeave, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
    else stop();
  }, { threshold: 0 });
  observer.observe(canvas);

  const onVisibility = (): void => {
    if (document.hidden) stop();
    else start();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  resize();
  onScroll();
  draw();
  canvas.classList.add("is-on");
  canvas.classList.toggle("is-calm", calm);
  hero.classList.add("has-snow3d");
  start();

  const stats = (): { avgAlpha: number; maxAlpha: number } => {
    try {
      const scratch = document.createElement("canvas");
      scratch.width = 64;
      scratch.height = 64;
      const ctx = scratch.getContext("2d");
      if (!ctx) return { avgAlpha: 0, maxAlpha: 0 };
      ctx.drawImage(canvas, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      let sum = 0;
      let max = 0;
      for (let i = 3; i < data.length; i += 4) {
        sum += data[i];
        if (data[i] > max) max = data[i];
      }
      return { avgAlpha: sum / (64 * 64), maxAlpha: max };
    } catch {
      return { avgAlpha: 0, maxAlpha: 0 };
    }
  };

  const capture = (): string => {
    try {
      return canvas.toDataURL("image/png");
    } catch {
      return "";
    }
  };

  if (isDev()) {
    (window as unknown as Record<string, unknown>).__snow3d = { stats, capture, count, frames: () => frames };
  }

  return {
    count,
    stats,
    setEnabled: (value: boolean) => {
      enabled = value;
      if (value) start();
      else stop();
    },
    setCalm: (value: boolean) => {
      calm = value;
      gl.useProgram(program);
      gl.uniform1f(u.calm, calm ? 1 : 0);
      canvas.classList.toggle("is-calm", calm);
    },
    dispose: () => {
      stop();
      observer.disconnect();
      ro.disconnect();
      hero.removeEventListener("pointermove", onPointer);
      hero.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      gl.deleteProgram(program);
      gl.deleteVertexArray(vao);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
