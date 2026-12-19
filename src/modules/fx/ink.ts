import {
  bind,
  createPair,
  createProgram,
  createQuad,
  createTarget,
  disposeTarget,
  fitCanvas,
  getGL,
  isDev,
  type Target,
} from "./gl";
import { clamp } from "../util";

/* A compact stable-fluids solver (Stam) running on a 128² grid with a 512²
   dye field. The lake band becomes a living sheet of fog: the pointer injects
   velocity and vapour, the solver advects it, and pressure keeps the swirls
   coherent instead of smearing out. */

const VERTEX = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const SPLAT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTarget;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uRadius;
uniform float uAspect;
void main() {
  vec2 p = vUv - uPoint;
  p.x *= uAspect;
  float m = exp(-dot(p, p) / uRadius);
  vec3 base = texture(uTarget, vUv).xyz;
  fragColor = vec4(base + uColor * m, 1.0);
}
`;

const ADVECT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform float uDt;
uniform float uSim;
uniform float uDissipation;
uniform vec2 uDrift;
uniform float uSwirl;
uniform float uTime;
void main() {
  vec2 v = texture(uVelocity, vUv).xy;
  vec2 flow = uDrift;
  if (uSwirl > 0.0) {
    vec2 a = vUv - vec2(0.34, 0.38);
    vec2 b = vUv - vec2(0.72, 0.46);
    flow += vec2(-a.y, a.x) * 0.012 * exp(-dot(a, a) * 7.0);
    flow += vec2(b.y, -b.x) * 0.009 * exp(-dot(b, b) * 6.0);
    flow += 0.0045 * vec2(sin(vUv.y * 9.0 + uTime * 0.25), cos(vUv.x * 7.0 + uTime * 0.21));
  }
  vec2 coord = vUv - (v * uDt / uSim + flow * uDt);
  vec4 result = texture(uSource, coord);
  fragColor = result / (1.0 + uDissipation * uDt);
}
`;

const DIVERGENCE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
void main() {
  float L = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vUv.x < uTexel.x) L = -C.x;
  if (vUv.x > 1.0 - uTexel.x) R = -C.x;
  if (vUv.y < uTexel.y) B = -C.y;
  if (vUv.y > 1.0 - uTexel.y) T = -C.y;
  fragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}
`;

const PRESSURE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexel;
void main() {
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float div = texture(uDivergence, vUv).x;
  fragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}
`;

const GRADIENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
void main() {
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  vec2 v = texture(uVelocity, vUv).xy - 0.5 * vec2(R - L, T - B);
  fragColor = vec4(v, 0.0, 1.0);
}
`;

const DISPLAY = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uDye;
uniform float uTime;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + 17.0;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  float wx = fbm(uv * vec2(3.2, 2.0) + vec2(uTime * 0.018, uTime * 0.01));
  float wy = fbm(uv * vec2(2.4, 3.4) + vec2(11.0 - uTime * 0.012, 5.0));
  uv += (vec2(wx, wy) - 0.5) * 0.05;

  vec3 d = min(texture(uDye, uv).rgb, vec3(1.35));
  float lum = dot(d, vec3(0.3, 0.5, 0.2));
  float grain = fbm(uv * vec2(8.0, 5.5) + vec2(uTime * 0.02, 3.0));

  vec3 cool = vec3(0.38, 0.5, 0.6);
  vec3 warm = vec3(0.72, 0.58, 0.4);
  float warmMix = clamp(d.r / (d.r + d.b + 0.0001) * 1.15, 0.0, 1.0);
  vec3 color = mix(cool, warm, warmMix);

  float edge = smoothstep(0.12, 0.72, grain * 0.7 + lum * 0.7);
  float alpha = clamp(lum * 1.75, 0.0, 0.72) * edge;
  fragColor = vec4(color * alpha, alpha);
}
`;

type Uniforms = Record<string, WebGLUniformLocation | null>;

export type InkHandle = {
  dispose: () => void;
  setEnabled: (value: boolean) => void;
  setCalm: (value: boolean) => void;
  stats: () => { avgAlpha: number; maxAlpha: number; bright: number };
};

export function initInk(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: { calm?: boolean } = {},
): InkHandle | null {
  const gl = getGL(canvas);
  if (!gl) return null;
  if (!gl.getExtension("EXT_color_buffer_float")) return null;

  let calm = options.calm === true;

  const programs = {
    splat: createProgram(gl, VERTEX, SPLAT),
    advect: createProgram(gl, VERTEX, ADVECT),
    divergence: createProgram(gl, VERTEX, DIVERGENCE),
    pressure: createProgram(gl, VERTEX, PRESSURE),
    gradient: createProgram(gl, VERTEX, GRADIENT),
    display: createProgram(gl, VERTEX, DISPLAY),
  };
  if (Object.values(programs).some((program) => program === null)) return null;

  const quad = createQuad(gl);
  if (!quad) return null;

  const mobile = window.innerWidth < 760;
  const sim = mobile ? 96 : 128;
  const dyeSize = mobile ? 320 : 512;
  const iterations = mobile ? 12 : 18;

  const velocity = createPair(gl, sim, sim);
  const dye = createPair(gl, dyeSize, dyeSize);
  const pressure = createPair(gl, sim, sim);
  const divergence = createTarget(gl, sim, sim);
  if (!velocity || !dye || !pressure || !divergence) return null;

  const texel = 1 / sim;
  const uniforms = (program: WebGLProgram, names: string[]): Uniforms => {
    const map: Uniforms = {};
    for (const name of names) map[name] = gl.getUniformLocation(program, name);
    return map;
  };

  const splatU = uniforms(programs.splat!, ["uTarget", "uPoint", "uColor", "uRadius", "uAspect"]);
  const advectU = uniforms(programs.advect!, ["uVelocity", "uSource", "uDt", "uSim", "uDissipation", "uDrift", "uSwirl", "uTime"]);
  const divU = uniforms(programs.divergence!, ["uVelocity", "uTexel"]);
  const presU = uniforms(programs.pressure!, ["uPressure", "uDivergence", "uTexel"]);
  const gradU = uniforms(programs.gradient!, ["uPressure", "uVelocity", "uTexel"]);
  const dispU = uniforms(programs.display!, ["uDye", "uTime"]);

  let aspect = 1;
  let elapsed = 0;
  let nextAuto = 1.2;
  let raf = 0;
  let running = false;
  let enabled = true;
  let visible = true;
  let frames = 0;
  let last = 0;
  let lastSplat = 0;
  let pointer: { x: number; y: number } | null = null;

  const swap = (pair: [Target, Target]): void => {
    const first = pair[0];
    pair[0] = pair[1];
    pair[1] = first;
  };

  const pass = (program: WebGLProgram, target: Target | null, setup: () => void): void => {
    gl.useProgram(program);
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, target.width, target.height);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    setup();
    gl.bindVertexArray(quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const splat = (
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: [number, number, number],
    radius: number,
  ): void => {
    const strength = calm ? 0.6 : 1;
    vx *= strength;
    vy *= strength;
    if (Math.abs(vx) + Math.abs(vy) > 0.5) {
      pass(programs.splat!, velocity[1], () => {
        bind(gl, 0, velocity[0].texture, splatU.uTarget);
        gl.uniform2f(splatU.uPoint, x, y);
        gl.uniform3f(splatU.uColor, vx, vy, 0);
        gl.uniform1f(splatU.uRadius, radius);
        gl.uniform1f(splatU.uAspect, aspect);
      });
      swap(velocity);
    }

    pass(programs.splat!, dye[1], () => {
      bind(gl, 0, dye[0].texture, splatU.uTarget);
      gl.uniform2f(splatU.uPoint, x, y);
      gl.uniform3f(splatU.uColor, color[0], color[1], color[2]);
      gl.uniform1f(splatU.uRadius, radius);
      gl.uniform1f(splatU.uAspect, aspect);
    });
    swap(dye);
  };

  const autoSplat = (): void => {
    const x = 0.14 + Math.random() * 0.72;
    const y = 0.12 + Math.random() * 0.5;
    const warm = Math.random() < 0.14;
    const amount = 0.5 + Math.random() * 0.42;
    const color: [number, number, number] = warm
      ? [0.8 * amount, 0.52 * amount, 0.28 * amount]
      : [0.3 * amount, 0.5 * amount, 0.8 * amount];
    splat(x, y, (Math.random() - 0.5) * 6, 4 + Math.random() * 10, color, 0.0042 + Math.random() * 0.0034);
  };

  const seedInk = (): void => {
    splat(0.22, 0.34, 0, 0, [0.34, 0.46, 0.6], 0.0072);
    splat(0.38, 0.26, 0, 0, [0.28, 0.4, 0.54], 0.0065);
    splat(0.52, 0.38, 0, 0, [0.3, 0.44, 0.6], 0.008);
    splat(0.66, 0.3, 0, 0, [0.26, 0.38, 0.5], 0.0068);
    splat(0.78, 0.42, 0, 0, [0.4, 0.32, 0.22], 0.006);
    splat(0.3, 0.5, 0, 0, [0.24, 0.36, 0.5], 0.0074);
    splat(0.58, 0.52, 0, 0, [0.32, 0.42, 0.54], 0.0084);
    splat(0.86, 0.5, 0, 0, [0.22, 0.34, 0.48], 0.0058);
    splat(0.12, 0.44, 0, 0, [0.26, 0.4, 0.56], 0.0062);
  };

  const step = (dt: number): void => {
    if (calm) dt *= 0.5;
    gl.disable(gl.BLEND);

    pass(programs.advect!, velocity[1], () => {
      bind(gl, 0, velocity[0].texture, advectU.uVelocity);
      bind(gl, 1, velocity[0].texture, advectU.uSource);
      gl.uniform1f(advectU.uDt, dt);
      gl.uniform1f(advectU.uSim, sim);
      gl.uniform1f(advectU.uDissipation, 0.45);
      gl.uniform2f(advectU.uDrift, 0, 0);
      gl.uniform1f(advectU.uSwirl, 0);
      gl.uniform1f(advectU.uTime, elapsed);
    });
    swap(velocity);

    pass(programs.divergence!, divergence, () => {
      bind(gl, 0, velocity[0].texture, divU.uVelocity);
      gl.uniform2f(divU.uTexel, texel, texel);
    });

    for (let i = 0; i < iterations; i += 1) {
      pass(programs.pressure!, pressure[1], () => {
        bind(gl, 0, pressure[0].texture, presU.uPressure);
        bind(gl, 1, divergence.texture, presU.uDivergence);
        gl.uniform2f(presU.uTexel, texel, texel);
      });
      swap(pressure);
    }

    pass(programs.gradient!, velocity[1], () => {
      bind(gl, 0, pressure[0].texture, gradU.uPressure);
      bind(gl, 1, velocity[0].texture, gradU.uVelocity);
      gl.uniform2f(gradU.uTexel, texel, texel);
    });
    swap(velocity);

    pass(programs.advect!, dye[1], () => {
      bind(gl, 0, velocity[0].texture, advectU.uVelocity);
      bind(gl, 1, dye[0].texture, advectU.uSource);
      gl.uniform1f(advectU.uDt, dt);
      gl.uniform1f(advectU.uSim, sim);
      gl.uniform1f(advectU.uDissipation, 0.12);
      gl.uniform2f(advectU.uDrift, 0.0035, 0.009);
      gl.uniform1f(advectU.uSwirl, 1);
      gl.uniform1f(advectU.uTime, elapsed);
    });
    swap(dye);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    pass(programs.display!, null, () => {
      bind(gl, 0, dye[0].texture, dispU.uDye);
      gl.uniform1f(dispU.uTime, elapsed);
    });
    frames += 1;
  };

  const frame = (now: number): void => {
    if (!running) return;
    const dt = clamp((now - last) / 1000 || 0.016, 0.001, 0.032);
    last = now;
    elapsed += dt;
    if (elapsed > nextAuto) {
      autoSplat();
      nextAuto = elapsed + 1.7 + Math.random() * 1.6;
    }
    step(dt);
    raf = requestAnimationFrame(frame);
  };

  const start = (): void => {
    if (!enabled || running || !visible || document.hidden) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const stop = (): void => {
    running = false;
    cancelAnimationFrame(raf);
  };

  const resize = (): void => {
    const box = fitCanvas(gl, canvas, mobile ? 1.5 : 1.75);
    if (box.width > 0 && box.height > 0) aspect = box.width / box.height;
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!running) return;
    const box = canvas.getBoundingClientRect();
    if (box.width === 0) return;
    const x = (event.clientX - box.left) / box.width;
    const y = 1 - (event.clientY - box.top) / box.height;
    const stamp = performance.now();
    if (!pointer) {
      pointer = { x, y };
      return;
    }
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    pointer = { x, y };
    if (stamp - lastSplat < 24) return;
    if (Math.hypot(dx, dy) < 0.0012) return;
    lastSplat = stamp;
    const vx = clamp(dx, -0.05, 0.05) * 1250;
    const vy = clamp(dy, -0.05, 0.05) * 1250;
    const amount = clamp(Math.hypot(dx, dy) * 4.5, 0.16, 0.66);
    splat(x, y, vx, vy, [0.26 * amount, 0.46 * amount, 0.78 * amount], 0.0015);
  };

  const onPointerDown = (event: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0) return;
    const x = (event.clientX - box.left) / box.width;
    const y = 1 - (event.clientY - box.top) / box.height;
    pointer = { x, y };
    const angle = Math.random() * Math.PI * 2;
    splat(x, y, Math.cos(angle) * 120, Math.sin(angle) * 120, [0.3, 0.5, 0.8], 0.0024);
  };

  const onLeave = (): void => {
    pointer = null;
  };

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
    else stop();
  }, { threshold: 0, rootMargin: "120px" });
  observer.observe(canvas);

  const onVisibility = (): void => {
    if (document.hidden) stop();
    else start();
  };
  document.addEventListener("visibilitychange", onVisibility);
  host.addEventListener("pointermove", onPointerMove, { passive: true });
  host.addEventListener("pointerdown", onPointerDown, { passive: true });
  host.addEventListener("pointerleave", onLeave, { passive: true });

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  resize();
  seedInk();
  canvas.classList.add("is-on");
  canvas.classList.toggle("is-calm", calm);
  start();

  const stats = (): { avgAlpha: number; maxAlpha: number; bright: number } => {
    try {
      const scratch = document.createElement("canvas");
      scratch.width = 64;
      scratch.height = 64;
      const ctx = scratch.getContext("2d");
      if (!ctx) return { avgAlpha: 0, maxAlpha: 0, bright: 0 };
      ctx.drawImage(canvas, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      let sum = 0;
      let max = 0;
      let bright = 0;
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3];
        sum += alpha;
        if (alpha > max) max = alpha;
        if (alpha > 40) bright += 1;
      }
      return { avgAlpha: sum / (64 * 64), maxAlpha: max, bright };
    } catch {
      return { avgAlpha: 0, maxAlpha: 0, bright: 0 };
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
    (window as unknown as Record<string, unknown>).__ink = {
      stats,
      capture,
      frames: () => frames,
      splat: (x: number, y: number) => splat(x, y, 120, 120, [0.24, 0.46, 0.78], 0.002),
    };
  }

  return {
    stats,
    setEnabled: (value: boolean) => {
      enabled = value;
      if (value) start();
      else stop();
    },
    setCalm: (value: boolean) => {
      calm = value;
      canvas.classList.toggle("is-calm", calm);
    },
    dispose: () => {
      stop();
      observer.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointerleave", onLeave);
      disposeTarget(gl, velocity[0]);
      disposeTarget(gl, velocity[1]);
      disposeTarget(gl, dye[0]);
      disposeTarget(gl, dye[1]);
      disposeTarget(gl, pressure[0]);
      disposeTarget(gl, pressure[1]);
      disposeTarget(gl, divergence);
      for (const program of Object.values(programs)) if (program) gl.deleteProgram(program);
      gl.deleteVertexArray(quad);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
