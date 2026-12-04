import { skillGroups } from "../content";
import { CHAPTERS, chapterIndex } from "./chapters";
import * as GLSL from "./shaders";

/* The galaxy: one WebGL 2 canvas for the black hole, its disk, the planets and the sky (see
   shaders.ts), a 2D canvas for the orbit lines, skill sprays and labels, and the camera, input,
   letterbox, title cards, sound and frame-rate governor that tie them together. It drives the DOM
   that Galaxy.tsx renders, by id, and returns a function that stops everything. */

const SOURCES: Record<string, string> = {
  "fs-scene": GLSL.SCENE, "fs-accum": GLSL.ACCUM, "fs-down": GLSL.DOWN, "fs-up": GLSL.UP,
  "fs-streak": GLSL.STREAK, "fs-final": GLSL.FINAL, "fs-bake-disk": GLSL.BAKE_DISK, "fs-bake-sky": GLSL.BAKE_SKY,
  "fs-bake-stellar": GLSL.BAKE_STELLAR,
  "fs-bake-world": GLSL.BAKE_WORLD,
};
const INTRO_DURATION = 6.8; // seconds, including the camera's return to Orbit view
const COLLAPSE_START = 2.72; // shock breakout, after the contraction
const ORBIT_LIGHT = [0, 0, -1, 1]; // no photosphere or ejecta, full disk and sky

export function startGalaxy(): () => void {
  const life = new AbortController();
  // window listeners go through this, so they all come off when the component unmounts
  const addEventListener = (type: string, fn: any, opts: any = {}) => window.addEventListener(type, fn, { ...(typeof opts === "object" ? opts : {}), signal: life.signal });
  let raf = 0;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

  const CH = CHAPTERS;
  const byId = (key) => chapterIndex(key);
  const initialChapter = byId(location.hash.slice(1));
  const playIntro = !reduce && initialChapter < 0 && new URLSearchParams(location.search).has("intro");

  /* =================== small vector kit =================== */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const ramp = (start, end, time) => smoother(clamp((time - start) / (end - start)));
  const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a); return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c))); };
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  // critically damped spring (smooth-damp)
  function spring(s, target, time, dt) {
    const w = 2 / time, x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const ch = s.x - target, tmp = (s.v + w * ch) * dt;
    s.v = (s.v - w * tmp) * k; s.x = target + (ch + tmp) * k;
    return s.x;
  }
  const S = (x) => ({ x, v: 0 });

  /* =================== the system =================== */
  const TILT = 0.24, ROLLP = 0.07;
  const cT = Math.cos(TILT), sT = Math.sin(TILT), cR = Math.cos(ROLLP), sR = Math.sin(ROLLP);
  function orbitPoint(r, th, y = 0) {
    const x = r * Math.cos(th), z = r * Math.sin(th);
    const y1 = y * cT - z * sT, z1 = y * sT + z * cT;
    return [x * cR - y1 * sR, x * sR + y1 * cR, z1];
  }
  const omega = (r) => 2.2 * Math.pow(r, -1.5);

  const heavy = new Set(["Python", "FastAPI", "Docker", "LangChain", "PostgreSQL", "Gemini / OpenAI", "Redis", "TypeScript", "Celery", "Next.js"]);
  const skip = new Set(["JavaScript", "Bash", "Docker Compose", "Express", "Vite", "Tailwind", "Jenkins", "System design", "Node.js"]);
  const mono = { "Gemini / OpenAI": "AI", "PostgreSQL": "PG", "TypeScript": "TS", "LlamaIndex": "LI", "LangChain": "LC", "ClickHouse": "CH", "Elasticsearch": "ES", "FalkorDB": "FK", "ChromaDB": "Ch", "GitHub Actions": "GA", "Next.js": "N", "FastAPI": "FA", "AutoGen": "AG", "CrewAI": "CR", "Airflow": "Af", "MLflow": "ML", "Grafana": "Gf", "Docker": "Dk", "Redis": "Rd", "Celery": "Ce", "React": "Re", "Python": "Py", "Rust": "Rs", "C++": "C+", "gRPC": "gR", "Go": "Go", "SQL": "SQ", "AWS": "AW", "GCP": "GC" };
  const rnd = mulberry(7);
  const NODES = [];
  const rings = [13.1, 16.3, 19.5, 22.7, 25.9, 29.1, 32.4, 35.6];
  skillGroups.forEach((g) => g.items.forEach((name) => {
    if (skip.has(name)) return;
    const w = heavy.has(name) ? 1 : 0.55;
    const n = Math.round(10 + w * 26 + rnd() * 8);
    const sprays = Array.from({ length: n }, () => {
      const far = rnd() < 0.22;
      return { a: rnd() * Math.PI * 2, l: (far ? 26 + rnd() * 30 : 13 + rnd() * 15) * (0.75 + w * 0.5), r: far ? 1.2 + rnd() * 2.6 : 0.7 + rnd() * 1.4, o: 0.35 + rnd() * 0.55, ph: rnd() * 6.28 };
    });
    // the spray is drawn from three cached paths at unit scale
    const lines = new Path2D(), hiDots = new Path2D(), loDots = new Path2D();
    sprays.forEach((sp) => {
      const c = Math.cos(sp.a), sn = Math.sin(sp.a);
      lines.moveTo(c * 9, sn * 9); lines.lineTo(c * sp.l, sn * sp.l);
      const d = sp.o > 0.62 ? hiDots : loDots;
      d.moveTo(c * sp.l + sp.r, sn * sp.l); d.arc(c * sp.l, sn * sp.l, sp.r, 0, Math.PI * 2);
    });
    // ...and rasterised once into a sprite, so each frame is one drawImage per node
    const ext = Math.ceil(Math.max(...sprays.map((sp) => sp.l + sp.r)) + 3);
    const SPR = Math.min(2.4, 1.6 * (devicePixelRatio || 1));
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = Math.ceil(ext * 2 * SPR);
    const g2 = sprite.getContext("2d");
    g2.translate(sprite.width / 2, sprite.height / 2); g2.scale(SPR, SPR);
    g2.strokeStyle = "rgba(242,239,233,0.15)"; g2.lineWidth = 0.7; g2.stroke(lines);
    g2.fillStyle = "rgba(242,239,233,0.8)"; g2.fill(hiDots);
    g2.fillStyle = "rgba(242,239,233,0.48)"; g2.fill(loDots);
    NODES.push({ name, group: g.name, mono: mono[name] || name.slice(0, 2), w, r: rings[Math.floor(rnd() * rings.length)] + (rnd() - 0.5) * 0.8, th: rnd() * Math.PI * 2, y: (rnd() - 0.5) * 1.2, spin: (rnd() - 0.5) * 0.05, rot: rnd() * 6.28, sprite, ext });
  }));

  /* =================== WebGL 2 pipeline =================== */
  const glc = $("#gl");
  const gl = glc.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: "high-performance" });
  const fail = (msg) => { const n = $("#nogl"); n.style.display = "grid"; n.firstElementChild.textContent = msg; $("#fade").classList.add("off"); };
  if (!gl) { fail("This page needs WebGL 2."); return () => life.abort(); }
  const hasFloat = !!gl.getExtension("EXT_color_buffer_float");
  const IFMT = hasFloat ? gl.RGBA16F : gl.RGBA8, TYPE = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, ENC = hasFloat ? 1 : 0.125;

  function program(fsId) {
    const make = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src.trim().replace("//#include noise", GLSL.NOISE)); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); console.error(fsId, log); fail("Shader error (" + fsId + "): " + log); }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, GLSL.VS));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, SOURCES[fsId]));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(fsId, gl.getProgramInfoLog(p));
    const cache = {};
    const u = (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n)));
    return { p, u };
  }
  const P = { scene: program("fs-scene"), accum: program("fs-accum"), down: program("fs-down"), up: program("fs-up"), streak: program("fs-streak"), final: program("fs-final") };

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function target(w, h) {
    gl.activeTexture(gl.TEXTURE0);   // keep the material textures bound on units 3–6
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, IFMT, w, h, 0, gl.RGBA, TYPE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }
  const freeT = (t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };
  let T = null, histValid = false, hi = 0;
  const histUsed = [[1, 1], [1, 1]];
  function allocTargets(sw: number, sh: number) {
    if (T?.scene.w === sw && T.scene.h === sh) return;
    if (T) { freeT(T.scene); T.hist.forEach(freeT); T.bloom.forEach(freeT); freeT(T.sA); freeT(T.sB); }
    T = { scene: target(sw, sh), hist: [target(sw, sh), target(sw, sh)], bloom: [] };
    let w = sw, h = sh;
    for (let i = 0; i < 6; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); T.bloom.push(target(w, h)); }
    T.sA = target(T.bloom[2].w, T.bloom[2].h); T.sB = target(T.bloom[2].w, T.bloom[2].h);
    histValid = false;
  }
  const into = (t, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? (w || t.w) : glc.width, t ? (h || t.h) : glc.height); };
  const region = (t, w, h) => [w / t.w, h / t.h, (w - 0.5) / t.w, (h - 0.5) / t.h];   // used fraction, last valid uv
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); };
  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  function bake(fsId, w, h) {
    const t = target(w, h);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    const pr = program(fsId);
    gl.useProgram(pr.p); into(t); draw();
    gl.deleteFramebuffer(t.fb); gl.deleteProgram(pr.p);
    return t;
  }
  const diskTex = bake("fs-bake-disk", 1024, 512), skyTex = bake("fs-bake-sky", 1024, 512);
  const stellarTex = playIntro ? bake("fs-bake-stellar", 768, 384) : null;
  const worldTex = bake("fs-bake-world", 1024, 512);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, diskTex.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, skyTex.tex);
  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, stellarTex?.tex ?? skyTex.tex);
  gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, worldTex.tex);
  gl.useProgram(P.scene.p); gl.uniform1i(P.scene.u("uDiskTex"), 3); gl.uniform1i(P.scene.u("uSkyTex"), 4);
  gl.uniform1i(P.scene.u("uStellarTex"), 5);
  gl.uniform1i(P.scene.u("uWorldTex"), 6);

  // Time the offscreen work and final pass separately: they follow different resolutions.
  const tq = /[?&]notimer\b/.test(location.search) ? null : gl.getExtension("EXT_disjoint_timer_query_webgl2");   // ?notimer tests the fallback
  const queries: { offscreen: WebGLQuery; final: WebGLQuery }[] = [];
  let gpuMs = 0, finalMs = 0;
  const gpuLog = [];
  function resetGpuTiming() {
    for (const q of queries) {
      gl.deleteQuery(q.offscreen);
      gl.deleteQuery(q.final);
    }
    queries.length = 0;
    gpuMs = finalMs = 0;
    gpuLog.length = 0;
  }
  function gpuPoll() {
    if (!tq || !queries.length) return;
    if (gl.getParameter(tq.GPU_DISJOINT_EXT)) { resetGpuTiming(); return; }
    while (queries.length && gl.getQueryParameter(queries[0].final, gl.QUERY_RESULT_AVAILABLE) &&
           gl.getQueryParameter(queries[0].offscreen, gl.QUERY_RESULT_AVAILABLE)) {
      const { offscreen, final } = queries.shift();
      const finalTime = gl.getQueryParameter(final, gl.QUERY_RESULT) / 1e6;
      const totalTime = gl.getQueryParameter(offscreen, gl.QUERY_RESULT) / 1e6 + finalTime;
      gpuMs = gpuMs ? lerp(gpuMs, totalTime, 0.3) : totalTime;
      finalMs = finalMs ? lerp(finalMs, finalTime, 0.3) : finalTime;
      gpuLog.push(totalTime);
      if (gpuLog.length > 120) gpuLog.shift();
      gl.deleteQuery(offscreen);
      gl.deleteQuery(final);
    }
  }
  const plBuf = new Float32Array(28), piBuf = new Float32Array(28);

  /* =================== sizing =================== */
  const ov = $("#ov"), ctx = ov.getContext("2d");
  let W = Math.max(1, innerWidth), H = Math.max(1, innerHeight), DPR = Math.min(devicePixelRatio || 1, 2);
  const MAX_OUTPUT_PIXELS = 6e6, MAX_SCENE_PIXELS = 4.2e6;
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const outPin = parseFloat(new URLSearchParams(location.search).get("out"));   // ?out=1.5 pins it (testing)
  let outCap = 2;
  const outputLimit = () => Math.min(Math.sqrt(MAX_OUTPUT_PIXELS / (W * H)), maxTextureSize / W, maxTextureSize / H);
  const outScale = () => Math.min(outPin > 0 ? outPin : Math.min(DPR, outCap), outputLimit());
  const sceneLimit = () => Math.min(2, outScale(), Math.sqrt(MAX_SCENE_PIXELS / (W * H)));
  const fixedScale = parseFloat(new URLSearchParams(location.search).get("scale"));   // ?scale=0.6 pins it (testing)
  let scale = fixedScale > 0 ? Math.min(fixedScale, sceneLimit()) : clamp(Math.sqrt(0.8e6 / (W * H)), 0.4, sceneLimit());
  let allocatedScale = 0, shrinkSince = 0, resizePending = false;
  let RW = 1, RH = 1;
  let heroBox = null;
  const measureHero = () => { heroBox = $("#hero").getBoundingClientRect(); };

  // Small scale adjustments draw into the existing targets. Release the larger tier only after
  // a sustained drop, so the governor can hover around a tier boundary without reallocating.
  function sizeTargets(now: number, resized = false) {
    const wanted = fixedScale > 0 ? scale : Math.min(sceneLimit(), Math.ceil(scale * 4) / 4);
    if (wanted < allocatedScale) shrinkSince ||= now;
    else shrinkSince = 0;
    if (resized || wanted > allocatedScale || (shrinkSince && now - shrinkSince >= 3000)) {
      allocTargets(Math.max(16, Math.floor(W * wanted)), Math.max(16, Math.floor(H * wanted)));
      allocatedScale = wanted;
      shrinkSince = 0;
    }
  }

  function setOutput() {
    const cd = outScale(), od = Math.min(DPR, cd);
    const w = Math.max(1, Math.floor(W * cd)), h = Math.max(1, Math.floor(H * cd));
    if (glc.width !== w || glc.height !== h) {
      glc.width = w; glc.height = h;
      resetGpuTiming();
    }
    const ow = Math.max(1, Math.floor(W * od)), oh = Math.max(1, Math.floor(H * od));
    if (ov.width !== ow) ov.width = ow;
    if (ov.height !== oh) ov.height = oh;
    ctx.setTransform(ow / W, 0, 0, oh / H, 0, 0);
    scale = Math.min(fixedScale > 0 ? fixedScale : scale, sceneLimit());
  }
  function resize(now: number) {
    resizePending = false;
    const width = Math.max(1, innerWidth), height = Math.max(1, innerHeight);
    const resized = !T || width !== W || height !== H;
    W = width; H = height; DPR = Math.min(devicePixelRatio || 1, 2);
    if (resized) histValid = false;
    setOutput();
    sizeTargets(now, resized);
    applyBars();
    measureHero();
  }
  const quiet = (x, y) => {
    if (!heroBox || mode !== "orbit") return 1;
    const dx = Math.max(heroBox.left - 30 - x, 0, x - heroBox.right - 30), dy = Math.max(heroBox.top - 30 - y, 0, y - heroBox.bottom - 30);
    return clamp(0.16 + Math.hypot(dx, dy) / 60, 0.16, 1);
  };

  /* =================== letterbox =================== */
  let barRatio = 2.39;
  function applyBars() {
    let h = 0;
    if (barRatio) {
      h = W / H < 1 ? Math.round(H * 0.07) : Math.max(0, Math.round((H - W / barRatio) / 2));
      if (document.body.classList.contains("landed")) h = Math.max(h, 46);
    }
    $$(".bar").forEach((b) => (b.style.height = h + "px"));
    // only the elements that sit against the bars read --bar, so only they restyle
    ["#panel", "#card", "#skip"].forEach((sel) => $(sel)?.style.setProperty("--bar", h + "px"));
  }
  const setBars = (r) => { barRatio = r; applyBars(); };

  /* =================== sound (synthesized, opt-in) =================== */
  const Sound = (() => {
    let ac = null, master, rumble, rumbleF, flightNoise, slots = [], chordI = 0, nextChord = 0, tickNext = 0, on = false;
    const chords = [
      [110.0, 164.81, 246.94, 261.63, 329.63],   // A minor, added ninth
      [87.31, 130.81, 164.81, 220.0, 261.63],    // F major seventh
      [82.41, 130.81, 196.0, 261.63, 329.63],    // C over E
      [98.0, 146.83, 196.0, 261.63, 293.66],     // G suspended
    ];
    const noiseBuf = (sec, brown) => {
      const n = Math.round(ac.sampleRate * sec), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
      let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
      return b;
    };
    function start() {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
      master.connect(comp); comp.connect(ac.destination);
      // a long, dark hall
      const verb = ac.createConvolver();
      const n = Math.round(ac.sampleRate * 6), ir = ac.createBuffer(2, n, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
      verb.buffer = ir;
      const wet = ac.createGain(); wet.gain.value = 0.75; verb.connect(wet); wet.connect(master);
      const dry = ac.createGain(); dry.gain.value = 0.3; dry.connect(master);
      // organ pad: additive pipe tone, two detuned ranks per voice, slow filter breathing
      const pad = ac.createGain(); pad.gain.value = 0.045;
      const padF = ac.createBiquadFilter(); padF.type = "lowpass"; padF.frequency.value = 760; padF.Q.value = 0.4;
      pad.connect(padF); padF.connect(dry); padF.connect(verb);
      const lfo = ac.createOscillator(); lfo.frequency.value = 0.043; const lg = ac.createGain(); lg.gain.value = 300; lfo.connect(lg); lg.connect(padF.frequency); lfo.start();
      const real = new Float32Array([0, 1, 0.55, 0.32, 0.22, 0.12, 0.08, 0.05, 0.03]);
      const wave = ac.createPeriodicWave(real, new Float32Array(real.length));
      chords[0].forEach((f, i) => {
        const g = ac.createGain(); g.gain.value = [0.5, 0.42, 0.3, 0.26, 0.2][i];
        const oscs = [-4, 4].map((cents) => { const o = ac.createOscillator(); o.setPeriodicWave(wave); o.frequency.value = f; o.detune.value = cents; o.connect(g); o.start(); return o; });
        const t = ac.createOscillator(); t.frequency.value = 0.06 + i * 0.021; const tg = ac.createGain(); tg.gain.value = 0.1; t.connect(tg); tg.connect(g.gain); t.start();
        g.connect(pad);
        slots.push(oscs);
      });
      // deep space rumble that rises with camera speed
      const ns = ac.createBufferSource(); ns.buffer = noiseBuf(4, true); ns.loop = true;
      flightNoise = noiseBuf(2.0, false);
      rumbleF = ac.createBiquadFilter(); rumbleF.type = "lowpass"; rumbleF.frequency.value = 95;
      rumble = ac.createGain(); rumble.gain.value = 0.16;
      ns.connect(rumbleF); rumbleF.connect(rumble); rumble.connect(dry); ns.start();
      nextChord = ac.currentTime + 14;
    }
    function set(v) {
      on = v;
      document.body.classList.toggle("sound", v);
      $("#snd").setAttribute("aria-pressed", String(v));
      store.set("ix-sound", v ? "1" : "0");
      if (v) {
        if (!ac) start();
        ac.resume();
        master.gain.cancelScheduledValues(ac.currentTime);
        master.gain.setTargetAtTime(0.9, ac.currentTime, 1.8);
      } else if (ac) master.gain.setTargetAtTime(0, ac.currentTime, 0.35);
    }
    function tick(t) {   // a clock on the surface; it slows with the clock rate
      const b = ac.createBufferSource(); b.buffer = noiseBuf(0.03, false);
      const hp = ac.createBiquadFilter(); hp.type = "bandpass"; hp.frequency.value = 3200; hp.Q.value = 1.4;
      const g = ac.createGain(); g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.002); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      b.connect(hp); hp.connect(g); g.connect(master); b.start(t); b.stop(t + 0.06);
    }
    function whoosh(sec, turn) {
      if (!ac || !on) return;
      const t = ac.currentTime;
      const b = ac.createBufferSource(); b.buffer = flightNoise; b.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.7;
      bp.frequency.setValueAtTime(160, t); bp.frequency.exponentialRampToValueAtTime(900, t + sec * 0.5); bp.frequency.exponentialRampToValueAtTime(140, t + sec);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + sec * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
      const pan = ac.createStereoPanner();
      pan.pan.setValueAtTime(-turn * 0.55, t);
      pan.pan.linearRampToValueAtTime(turn * 0.70, t + sec * 0.52);
      pan.pan.linearRampToValueAtTime(0, t + sec);
      b.connect(bp); bp.connect(g); g.connect(pan); pan.connect(master); b.start(t); b.stop(t + sec + 0.4);
    }
    function update(speed, landed, rate) {
      if (!ac || !on) return;
      const t = ac.currentTime;
      rumble.gain.setTargetAtTime(0.14 + speed * 0.9, t, 0.25);
      rumbleF.frequency.setTargetAtTime(85 + speed * 240, t, 0.25);
      if (t > nextChord) {
        chordI = (chordI + 1) % chords.length;
        chords[chordI].forEach((f, i) => slots[i].forEach((o) => o.frequency.setTargetAtTime(f, t, 1.8)));
        nextChord = t + 14;
      }
      if (landed) { if (t >= tickNext) { tick(t + 0.02); tickNext = t + 1.25 / rate; } }
      else tickNext = t + 1.0;
    }
    const stop = () => { if (ac) ac.close().catch(() => {}); };
    return { set, update, whoosh, stop, get on() { return on; } };
  })();
  $("#snd").addEventListener("click", () => Sound.set(!Sound.on));
  if (store.get("ix-sound") === "1") {
    document.body.classList.add("sound");
    const wake = () => { Sound.set(true); removeEventListener("pointerdown", wake); removeEventListener("keydown", wake); };
    addEventListener("pointerdown", wake); addEventListener("keydown", wake);
  }

  /* =================== cameras =================== */
  const FOV_ORBIT = 36 * Math.PI / 180;
  const orbitT = { yaw: 0.42, pitch: 0.2, dist: 44 };                         // targets (input + drift)
  const orb = { yaw: S(0.42), pitch: S(0.2), dist: S(44) };                    // smoothed
  const par = { x: S(0), y: S(0) };                                            // pointer parallax
  let ptr = [0, 0];
  const narrow = () => W / H < 1;
  const float = (t) => reduce ? { y: 0, p: 0, d: 0, r: 0 } : {
    y: 0.012 * Math.sin(t * 0.071) + 0.006 * Math.sin(t * 0.133 + 1.3),
    p: 0.011 * Math.sin(t * 0.09 + 0.4) + 0.005 * Math.sin(t * 0.21 + 2.0),
    d: 0.7 * Math.sin(t * 0.05 + 0.7),
    r: 0.006 * Math.sin(t * 0.061 + 2.1),
  };
  function orbitCam(y = orb.yaw.x, p = orb.pitch.x, d = orb.dist.x, t = performance.now() / 1000) {
    const f = float(t);
    y += f.y + par.x.x * 0.035; p += f.p - par.y.x * 0.02; d += f.d;
    const shift = narrow() ? [0.02, 0.46] : [0.34 * (W / H), 0.10];
    const fov = FOV_ORBIT + 0.55 * clamp(1 - W / H);
    return { pos: [d * Math.cos(p) * Math.sin(y), d * Math.sin(p), d * Math.cos(p) * Math.cos(y)], look: [0, 0, 0], up: [0, 1, 0], shift, fov, roll: f.r };
  }
  function openingCam() {
    const portrait = narrow();
    const view = orbitCam(0.42, 0.12, portrait ? 28 : 21);
    view.fov = (portrait ? 39 : 30) * Math.PI / 180;
    view.shift = [W / H * (portrait ? 0.23 : 0.63), portrait ? 0.34 : 0.06];
    view.roll = -0.075;
    return view;
  }
  function introCamera(elapsed, now) {
    const approach = ramp(0, COLLAPSE_START - 0.36, elapsed);
    const retreat = ramp(COLLAPSE_START + 0.09, INTRO_DURATION, elapsed);
    const nearest = Math.max(18, (13 * H) / W);
    const distance = nearest * Math.pow(230 / nearest, 1 - approach);
    const yaw = lerp(-0.60, -0.20, approach);
    const pitch = lerp(0.08, 0.17, approach);
    // Pull wide while the ejecta are still outrunning the camera, then settle into orbit.
    const blastWide = ramp(COLLAPSE_START + 0.08, 4.32, elapsed) * (1 - retreat);
    const view = orbitCam(lerp(yaw, orb.yaw.x, retreat), lerp(pitch, orb.pitch.x, retreat),
      lerp(distance, orb.dist.x, retreat) + blastWide * Math.max(19, 17 * H / W), now / 1000);
    const framing = Math.min(1, W / H);
    view.fov = lerp(FOV_ORBIT, view.fov, retreat);
    view.shift[0] = lerp(lerp(-0.22, 0.16, approach) * framing, view.shift[0], retreat);
    view.shift[1] = lerp(0.06, view.shift[1], retreat);
    return view;
  }
  // On the planet: just above its surface, the disk rising over the limb.
  function landingCam(i) {
    const c = CH[i], Pp = planetPos[i], R = c.R;
    const r = len(Pp), h = mul(Pp, -1 / r);
    const north = norm(sub([0, 1, 0], mul(h, h[1])));
    const e2 = rot(north, h, (c.shot.bearing ?? 0) * Math.PI / 180);
    const portraitLens = c.shot.flyby ? 0 : 34 * clamp(1 - W / H);
    const fov = (c.shot.lens + portraitLens) * Math.PI / 180;
    const Tn = Math.tan(fov / 2);
    if (c.shot.flyby) {
      const t = reduce ? 0 : performance.now() / 1000;
      const side = norm(cross(h, e2));
      const observer = norm(add(add(mul(h, 0.57), mul(e2, 0.43)), mul(side, 0.76 + 0.045 * Math.sin(t * 0.12))));
      const distance = R * (1 + c.shot.altitude) * Math.max(1, 0.93 * H / W);
      const shift = narrow() ? [0, 0.39] : [0.38 * W / H, c.shot.horizon];
      return { pos: add(Pp, mul(observer, distance)), look: Pp, up: e2, shift, fov, roll: c.shot.bank * Math.PI / 180 };
    }
    const alt = c.shot.altitude * R;
    const rhoA = Math.asin(R / (R + alt));
    const yh = narrow() ? 0.51 : 0.26, yl = c.shot.horizon + (narrow() ? 0.14 : 0);
    const gap = Math.atan(yh * Tn) - Math.atan(yl * Tn);
    const beta = Math.max(0.03, Math.PI / 2 - rhoA - gap);
    const nH = norm(add(mul(e2, Math.cos(beta)), mul(h, -Math.sin(beta))));
    const t = performance.now() / 1000;
    const drift = reduce ? 0 : 1;
    const pos = add(Pp, mul(nH, R + alt + drift * Math.sin(t * 0.31) * 0.005 * R));
    let fwd = norm(mul(pos, -1));
    const heading = (c.shot.heading ?? 0) * Math.PI / 180 + (narrow() ? 0 : Math.atan(0.4 * (W / H) * Tn));
    fwd = rot(fwd, nH, heading + drift * (Math.sin(t * 0.17) * 0.006 + 0.003 * Math.sin(t * 0.41)) - par.x.x * 0.022);
    const right = norm(cross(fwd, nH));
    fwd = rot(fwd, right, -Math.atan(yh * Tn) + drift * Math.sin(t * 0.23 + 1) * 0.003 - par.y.x * 0.014);
    return { pos, look: add(pos, fwd), up: nH, shift: [0, 0], fov, roll: c.shot.bank * Math.PI / 180 + drift * 0.004 * Math.sin(t * 0.19) };
  }
  const cyl = (p) => [Math.hypot(p[0], p[2]), Math.atan2(p[2], p[0]), p[1]];
  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  function flightAim(camera, orbitAngle) {
    const view = basis(camera);
    const [horizontal, heading, vertical] = cyl(view.fwd);
    return {
      heading: wrap(heading - orbitAngle),
      pitch: Math.atan2(vertical, horizontal),
      bank: Math.atan2(-view.right[1], view.up[1]),
    };
  }
  function flightCamera(flight, to, e) {
    const { from, fromOrbit, fromAim, initialTurn, initialHeading, lift } = flight;
    const [startRadius, startAngle, startHeight] = fromOrbit;
    const [endRadius, endAngle, endHeight] = cyl(to.pos);
    // Keep the arc chosen at departure even if the destination moves across the half-turn.
    const turn = initialTurn + wrap(endAngle - startAngle - initialTurn);
    const angle = startAngle + turn * e;
    const radius = lerp(startRadius, endRadius, e);
    const arc = Math.sin(Math.PI * e);
    // Gain clearance near the surface while keeping the same height at mid-flight.
    const height = lerp(startHeight, endHeight, e) + lift * arc / (0.35 + 0.65 * arc);
    const pos = [radius * Math.cos(angle), height, radius * Math.sin(angle)];

    // Ease heading, pitch and bank together in the orbit's frame of reference.
    const toAim = flightAim(to, endAngle);
    const headingTurn = initialHeading + wrap(toAim.heading - fromAim.heading - initialHeading);
    const heading = angle + fromAim.heading + headingTurn * e;
    const pitch = lerp(fromAim.pitch, toAim.pitch, e);
    const fwd = [Math.cos(pitch) * Math.cos(heading), Math.sin(pitch), Math.cos(pitch) * Math.sin(heading)];
    return {
      pos,
      look: add(pos, fwd),
      up: [0, 1, 0],
      shift: [lerp(from.shift[0], to.shift[0], e), lerp(from.shift[1], to.shift[1], e)],
      fov: lerp(from.fov, to.fov, e),
      roll: fromAim.bank + wrap(toAim.bank - fromAim.bank) * e,
    };
  }
  function basis(c) {
    const fwd = norm(sub(c.look, c.pos));
    let right = norm(cross(fwd, c.up));
    let up = cross(right, fwd);
    if (c.roll) { right = rot(right, fwd, c.roll); up = rot(up, fwd, c.roll); }
    return { pos: c.pos, fwd, right, up, shift: c.shift, tan: Math.tan(c.fov / 2) };
  }
  function project(B, Pt) {
    const d = sub(Pt, B.pos), z = dot(d, B.fwd);
    if (z < 0.05) return null;
    const k = 1 / (z * B.tan);
    const sx = dot(d, B.right) * k + B.shift[0], sy = dot(d, B.up) * k + B.shift[1];
    return { x: W / 2 + (sx * H) / 2, y: H / 2 - (sy * H) / 2, z, k: (H / 2) * k };
  }

  /* =================== state =================== */
  let mode = "opening";          // opening | intro | orbit | fly | landed
  let closeShot = 0;             // blends the sparse close-up into the full system
  let flight = null, current = -1, seq = 0, hover = -1, hoverNode = -1;
  let simT = 0, diskT = 0, ts = 1, tsTarget = 1, overA = 0, exposure = 1;
  let cam = null, prevPos = null, camSpeed = 0;
  const planetPos = CH.map((c) => orbitPoint(c.orbit, c.phase));
  const t0 = performance.now();
  let introStart: number | undefined;
  const skipIntro = $("#skip") as HTMLButtonElement;

  const labels = CH.map((c, i) => {
    const b = document.createElement("button");
    b.className = "plabel mono";
    b.innerHTML = `<i>${c.num}</i>${c.topic}`;
    b.addEventListener("click", () => land(i));
    b.addEventListener("pointerenter", () => (hover = i));
    b.addEventListener("pointerleave", () => (hover = -1));
    b.addEventListener("focus", () => (hover = i));
    b.addEventListener("blur", () => (hover = -1));
    $("#labels").appendChild(b);
    return b;
  });
  CH.forEach((c, i) => {
    const b = document.createElement("button");
    b.innerHTML = `<i>${c.num}</i>${c.topic}`;
    b.addEventListener("click", () => land(i));
    b.addEventListener("pointerenter", () => (hover = i));
    b.addEventListener("pointerleave", () => (hover = -1));
    $("#chapters").appendChild(b);
  });
  const chapterBtns = $$("#chapters button");
  const orbitUi = [...document.querySelectorAll<HTMLElement>(".orbit-ui")];
  const sceneUi = [...document.querySelectorAll<HTMLElement>(".scene-ui")];
  const landingControls = document.querySelector<HTMLElement>(".bar.bot")!;
  const panel = document.querySelector<HTMLElement>("#panel")!;
  const card = $("#card");

  function setMode(m) {
    mode = m;
    document.body.classList.remove("opening", "intro", "orbit", "fly", "landed");
    document.body.classList.add(m);
    document.body.classList.toggle("opening-framing", m === "opening" || (m === "fly" && flight?.fromOpening));
    skipIntro.hidden = m !== "intro";
    orbitUi.forEach((element) => { element.inert = m !== "orbit"; });
    sceneUi.forEach((element) => { element.inert = m !== "orbit" && m !== "opening"; });
    if (m === "orbit") measureHero();
    landingControls.inert = m !== "landed";
    applyBars();
  }
  function fly(to, dur, lift, onEnd) {
    const fromOrbit = cyl(cam.pos);
    const target = to(), targetAngle = cyl(target.pos)[1];
    const fromAim = flightAim(cam, fromOrbit[1]);
    const initialTurn = wrap(targetAngle - fromOrbit[1]);
    const initialHeading = wrap(flightAim(target, targetAngle).heading - fromAim.heading);
    flight = { fromOpening: mode === "opening", from: cam, fromOrbit, fromAim, to, t0: performance.now(), dur, lift, initialTurn, initialHeading, onEnd };
    setMode("fly");
    if (!reduce && Sound.on) Sound.whoosh(dur / 1000, initialTurn / Math.PI);
  }
  function setReading(reading: boolean) {
    panel.inert = !reading;
    document.body.classList.toggle("reading", reading);
  }
  const flightDur = (A, B, base) => { const a = cyl(A.pos), b = cyl(B.pos); return clamp(base + 1100 * Math.abs(wrap(b[1] - a[1])) / Math.PI + 22 * Math.abs(a[0] - b[0]), base, base + 1800); };

  function land(i, push = true) {
    if (i < 0 || i >= CH.length) return;
    if (mode === "intro") endIntro();
    const fromPlanet = mode === "landed" || (mode === "fly" && current >= 0);
    current = i; hover = -1; tsTarget = 0;
    document.body.style.setProperty("--chapter-light", CH[i].shot.accent);
    const s = ++seq;
    setReading(false);
    card.classList.remove("show");
    setBars(2.39);
    const to = () => landingCam(i);
    const dur = flightDur(cam, to(), fromPlanet ? 2800 : 3300);
    fly(to, dur, fromPlanet ? 3.2 : 2.6, () => {
      card.classList.remove("show");
      setMode("landed");
      setBars(2.1);
      openPanel(i);
    });
    if (!reduce) {
      after(s, dur * 0.34, () => {
        $(".k", card).textContent = `Chapter ${CH[i].num}`;
        $(".t", card).textContent = CH[i].topic;
        card.classList.add("show");
      });
      after(s, dur - 550, () => card.classList.remove("show"));
    }
    if (push) history.pushState({ i }, "", "#" + CH[i].id);
  }

  function leave(push = true) {
    if (mode === "opening" || mode === "orbit" || mode === "intro" || (mode === "fly" && current < 0)) return;
    const s = ++seq;
    setReading(false);
    card.classList.remove("show");
    current = -1; tsTarget = 1;
    const dur = flightDur(cam, orbitCam(), 3000);
    fly(() => orbitCam(), dur, 1.8, () => setMode("orbit"));
    after(s, reduce ? 0 : dur * 0.62, () => setBars(0));
    if (push) history.pushState({ orbit: true }, "", location.pathname + location.search);
  }

  // Every chapter is built once while the browser is idle (images decoded ahead), so opening one is
  // only a visibility switch, never a parse-and-layout hitch mid-shot.
  const panels = [];
  function buildPanels() {
    if (panels.length) return;
    CH.forEach((c, i) => {
      const sec = document.createElement("section");
      sec.className = "chap"; sec.hidden = true;
      sec.innerHTML = `<p class="p-kicker mono">Chapter ${c.num} · ${c.orbit.toFixed(1)} R<sub>s</sub></p><h2 class="p-title display">${c.topic}</h2>` + c.body() +
        `<nav class="p-next">${i > 0 ? `<button data-to="${i - 1}"><small class="mono">Previous</small>← ${CH[i - 1].topic}</button>` : "<span></span>"}${i < CH.length - 1 ? `<button data-to="${i + 1}"><small class="mono">Next planet</small>${CH[i + 1].topic} →</button>` : `<button data-home><small class="mono">Mission end</small>Return to orbit →</button>`}</nav>`;
      sec.querySelectorAll("img").forEach((im) => { im.decoding = "async"; if (im.decode) im.decode().catch(() => {}); });
      panel.appendChild(sec);
      panels[i] = sec;
    });
  }
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(buildPanels, { timeout: 2500 });

  function openPanel(i) {
    const c = CH[i];
    buildPanels();
    panels.forEach((sec, k) => (sec.hidden = k !== i));
    panel.scrollTop = 0;
    const rate = Math.sqrt(1 - 1 / c.orbit);
    $(".bar.bot [data-prev]").textContent = i > 0 ? `← ${CH[i - 1].topic}` : "";
    $(".bar.bot [data-next]").textContent = i < CH.length - 1 ? `${CH[i + 1].topic} →` : "";
    $(".bar.top .hud-l").innerHTML = `Chapter ${c.num} &nbsp;·&nbsp; <b>${c.topic}</b>`;
    $(".bar.top .hud-r").innerHTML = `<span>Orbit ${c.orbit.toFixed(1)} R<sub>s</sub></span><span>Clock ${rate.toFixed(3)}×</span><span>1 h here = ${(1 / rate).toFixed(2)} h far away</span>`;
    setReading(true);
  }

  function after(s, ms, fn) { setTimeout(() => { if (s === seq) fn(); }, ms); }

  function endIntro(now = performance.now()) {
    if (mode !== "intro") return;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, skyTex.tex);
    gl.deleteTexture(stellarTex?.tex ?? null);
    cam = orbitCam(orb.yaw.x, orb.pitch.x, orb.dist.x, now / 1000);
    histValid = false;
    barRatio = 0;
    setMode("orbit");
  }

  /* =================== input =================== */
  $("#begin").addEventListener("click", () => {
    if (mode !== "opening") return;
    history.replaceState({ orbit: true }, "");
    fly(() => orbitCam(), 3400, 0, () => {
      setMode("orbit");
      chapterBtns[0].focus({ preventScroll: true });
    });
  }, { signal: life.signal });
  const stage = $("#stage");
  let down = null;
  stage.addEventListener("pointerdown", (e) => {
    if (mode === "intro") { endIntro(); return; }
    if (mode !== "orbit") return;
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0, moved: false };
    stage.setPointerCapture(e.pointerId);
  });
  addEventListener("pointermove", (e) => { ptr = [(e.clientX / W) * 2 - 1, (e.clientY / H) * 2 - 1]; });
  stage.addEventListener("pointermove", (e) => {
    if (down) {
      const now = performance.now(), dx = e.clientX - down.lx, dy = e.clientY - down.ly, dtm = Math.max(1, now - down.lt);
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; stage.classList.add("drag"); }
      if (down.moved && mode === "orbit") {
        orbitT.yaw -= dx * 0.0045;
        orbitT.pitch = clamp(orbitT.pitch + dy * 0.003, 0.05, 0.6);
        down.vx = lerp(down.vx, dx / dtm, 0.5); down.vy = lerp(down.vy, dy / dtm, 0.5);
      }
      down.lx = e.clientX; down.ly = e.clientY; down.lt = now;
      return;
    }
    if (mode === "orbit") pick(e.clientX, e.clientY);
  });
  stage.addEventListener("pointerup", (e) => {
    stage.classList.remove("drag");
    if (down && down.moved && mode === "orbit") {   // a flick keeps turning a little
      orbitT.yaw -= down.vx * 0.0045 * 120;
      orbitT.pitch = clamp(orbitT.pitch + down.vy * 0.003 * 80, 0.05, 0.6);
    }
    if (down && !down.moved && mode === "orbit") {
      pick(e.clientX, e.clientY);
      if (hover >= 0) land(hover);
      else if (hoverNode >= 0) land(byId("skills"));
    }
    down = null;
  });
  stage.addEventListener("pointerleave", () => { if (!down) { hover = -1; hoverNode = -1; $("#tip").style.opacity = 0; } });
  addEventListener("wheel", (e) => { if (mode === "orbit" && !e.target.closest("#panel")) orbitT.dist = clamp(orbitT.dist + e.deltaY * 0.014, 30, 60); }, { passive: true });

  let screenPlanets = [], screenNodes = [];
  function pick(x, y) {
    let best = -1, bd = 1e9;
    screenPlanets.forEach((s, i) => { if (!s || s.occ) return; const d = Math.hypot(x - s.x, y - s.y); if (d < Math.max(s.pr * 1.5, 18) && d < bd) { bd = d; best = i; } });
    hover = best; hoverNode = -1;
    if (best < 0) {
      let nb = 1e9;
      screenNodes.forEach((s, i) => { if (!s) return; const d = Math.hypot(x - s.x, y - s.y); if (d < 15 * s.s + 4 && d < nb) { nb = d; hoverNode = i; } });
    }
    stage.classList.toggle("point", hover >= 0 || hoverNode >= 0);
    const tip = $("#tip");
    if (hoverNode >= 0) {
      const n = NODES[hoverNode];
      tip.innerHTML = `${n.name}<span>${n.group}</span>`;
      tip.style.transform = `translate(${x + 16}px, ${y + 14}px)`;
      tip.style.opacity = 1;
    } else tip.style.opacity = 0;
  }

  addEventListener("keydown", (e) => {
    if (mode === "intro") { if (e.key === "Escape") endIntro(); return; }
    if (e.key === "Escape") leave();
    if (mode === "landed" || (mode === "fly" && current >= 0)) {
      if (e.key === "ArrowRight" && current < CH.length - 1) land(current + 1);
      if (e.key === "ArrowLeft" && current > 0) land(current - 1);
    }
  });
  document.addEventListener("click", (e: any) => {
    const t = e.target.closest("[data-go],[data-to],[data-home],[data-prev],[data-next]");
    if (!t) return;
    if (t.dataset.go) land(byId(t.dataset.go));
    else if (t.dataset.to) land(+t.dataset.to);
    else if (t.hasAttribute("data-home")) leave();
    else if (t.hasAttribute("data-prev") && current > 0) land(current - 1);
    else if (t.hasAttribute("data-next") && current >= 0 && current < CH.length - 1) land(current + 1);
  }, { signal: life.signal });
  skipIntro.addEventListener("click", () => endIntro(), { signal: life.signal });
  addEventListener("popstate", () => { const i = byId(location.hash.slice(1)); if (i >= 0) land(i, false); else leave(false); });
  addEventListener("resize", () => { resizePending = true; });

  /* =================== overlay: orbits, skill sprays, labels =================== */
  const ORBITS = [...CH.map((c) => c.orbit), 34.0, 37.4];
  const ORB_N = 220;
  const ORB_PTS = ORBITS.map((r) => { const a = new Float32Array((ORB_N + 1) * 3); for (let k = 0; k <= ORB_N; k++) a.set(orbitPoint(r, (k / ORB_N) * Math.PI * 2), k * 3); return a; });
  const labOpacity = CH.map(() => -1);
  function drawOverlay(B, t) {
    ctx.clearRect(0, 0, W, H);
    screenPlanets = []; screenNodes = [];
    if (overA < 0.01) return;
    const hole = project(B, [0, 0, 0]);
    const shadowPx = hole ? 2.6 * hole.k * 1.06 : 0;
    const hidden = (p) => hole && p.z > hole.z && Math.hypot(p.x - hole.x, p.y - hole.y) < shadowPx;

    ctx.lineWidth = 1;
    const [cx, cy, cz] = B.pos, [fx, fy, fz] = B.fwd, [rx, ry, rz] = B.right, [ux, uy, uz] = B.up;
    const tn = B.tan, sx0 = B.shift[0], sy0 = B.shift[1], hw = W / 2, hh = H / 2;
    const hz = hole ? hole.z : 1e9, hx = hole ? hole.x : 0, hy = hole ? hole.y : 0, sh2 = shadowPx * shadowPx;
    ORBITS.forEach((r, oi) => {
      const hot = oi < CH.length && oi === hover;
      const front = new Path2D(), back = new Path2D();
      const pts = ORB_PTS[oi];
      let pen = false, px = 0, py = 0;
      for (let k = 0; k <= ORB_N; k++) {
        const dx = pts[k * 3] - cx, dy = pts[k * 3 + 1] - cy, dz = pts[k * 3 + 2] - cz;
        const z = dx * fx + dy * fy + dz * fz;
        if (z < 0.05) { pen = false; continue; }
        const kk = 1 / (z * tn);
        const X = hw + ((dx * rx + dy * ry + dz * rz) * kk + sx0) * hh, Y = hh - ((dx * ux + dy * uy + dz * uz) * kk + sy0) * hh;
        const behind = z > hz;
        if ((behind && (X - hx) * (X - hx) + (Y - hy) * (Y - hy) < sh2) || X < -400 || X > W + 400 || Y < -400 || Y > H + 400) { pen = false; continue; }
        if (pen) { const path = behind ? back : front; path.moveTo(px, py); path.lineTo(X, Y); }
        px = X; py = Y; pen = true;
      }
      const base = oi < CH.length ? 0.085 : 0.04;
      ctx.strokeStyle = hot ? `rgba(240,196,142,${0.55 * overA})` : `rgba(242,239,233,${base * overA})`;
      ctx.stroke(front);
      ctx.strokeStyle = hot ? `rgba(240,196,142,${0.28 * overA})` : `rgba(242,239,233,${base * 0.42 * overA})`;
      ctx.stroke(back);
    });

    const list = NODES.map((n, i) => {
      const p = project(B, orbitPoint(n.r, n.th + simT * omega(n.r), n.y));
      return p && !hidden(p) && p.x > -90 && p.x < W + 90 && p.y > -90 && p.y < H + 90 ? { n, i, p } : null;
    }).filter(Boolean).sort((a, b) => b.p.z - a.p.z);
    list.forEach(({ n, i, p }) => {
      const s = clamp(p.k / 32, 0.45, 1.25);
      screenNodes[i] = { x: p.x, y: p.y, s };
      const hot = i === hoverNode;
      const a = overA * clamp(1.25 - p.z / 70, 0.35, 1) * quiet(p.x, p.y);
      if (a < 0.01) return;
      const sc = s * (hot ? 0.9 : 0.42), e = n.ext * sc;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(n.rot + simT * n.spin);
      ctx.globalAlpha = a * (hot ? 0.95 : 0.52);
      ctx.drawImage(n.sprite, -e, -e, e * 2, e * 2);
      ctx.restore();
      ctx.fillStyle = hot ? "rgb(255,220,169)" : `rgba(207,223,231,${0.75 * a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, s * (hot ? 2.7 : 1.7), 0, Math.PI * 2); ctx.fill();
      if (hot || (n.w === 1 && a > 0.54 && !narrow())) {
        ctx.fillStyle = `rgba(240,222,199,${hot ? 1 : a * 0.70})`;
        ctx.font = '500 9px "IBM Plex Mono", ui-monospace, monospace';
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText(n.mono, p.x + 6, p.y - 6);
      }
    });

    CH.forEach((c, i) => {
      const p = project(B, planetPos[i]);
      const lab = labels[i];
      if (!p) { if (labOpacity[i] !== 0) { lab.style.opacity = 0; labOpacity[i] = 0; } screenPlanets[i] = null; return; }
      const pr = c.R * p.k;
      const occ = hidden(p);
      screenPlanets[i] = { x: p.x, y: p.y, pr, occ };
      lab.style.transform = `translate(${(p.x + pr + 12).toFixed(1)}px, ${(p.y - 11).toFixed(1)}px)`;
      const op = occ ? 0.12 : quiet(p.x + pr + 60, p.y) < 1 ? 0.25 : 1;
      if (op !== labOpacity[i]) { lab.style.opacity = op; labOpacity[i] = op; }
      lab.classList.toggle("hot", i === hover);
      chapterBtns[i].classList.toggle("hot", i === hover);
      if (i === hover && !occ) {
        const rr = pr + 9 + Math.sin(t * 2.4) * 1.2;
        ctx.strokeStyle = `rgba(240,196,142,${0.85 * overA})`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 6.283); ctx.stroke();
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + t * 0.35;
          ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * (rr + 3), p.y + Math.sin(a) * (rr + 3)); ctx.lineTo(p.x + Math.cos(a) * (rr + 9), p.y + Math.sin(a) * (rr + 9)); ctx.stroke();
        }
      }
    });
  }

  /* =================== render =================== */
  let frameNo = 0, prevB = null;
  function render(B, hist, clampK, bloomK, now, stellarLight, fade) {
    frameNo++;
    const jit = [halton((frameNo % 16) + 1, 2) - 0.5, halton((frameNo % 16) + 1, 3) - 0.5];
    CH.forEach((c, i) => { plBuf.set([...planetPos[i], c.R], i * 4); piBuf.set([c.type, c.phase * 3.1, i === hover ? 1 : 0, 0], i * 4); });
    RW = Math.max(16, Math.min(T.scene.w, Math.floor(W * scale)));
    RH = Math.max(16, Math.min(T.scene.h, Math.floor(H * scale)));
    const lv = T.bloom.map((t, i) => [Math.max(2, RW >> (i + 1)), Math.max(2, RH >> (i + 1))]);

    let q: (typeof queries)[number] | null = null;
    if (tq && frameNo % 3 === 0 && queries.length < 4) {
      const offscreen = gl.createQuery(), final = gl.createQuery();
      if (offscreen && final) {
        q = { offscreen, final };
        gl.beginQuery(tq.TIME_ELAPSED_EXT, offscreen);
      } else {
        gl.deleteQuery(offscreen);
        gl.deleteQuery(final);
      }
    }

    // 1. scene
    let p = P.scene; gl.useProgram(p.p); into(T.scene, RW, RH);
    gl.uniform2f(p.u("uRes"), RW, RH);
    gl.uniform1f(p.u("uPx"), RW / W);
    gl.uniform2f(p.u("uJit"), jit[0], jit[1]);
    gl.uniform1f(p.u("uTime"), diskT);
    gl.uniform1f(p.u("uInfallTime"), reduce ? 0 : diskT);
    gl.uniform4fv(p.u("uStellar"), stellarLight);
    gl.uniform1f(p.u("uCloseShot"), closeShot);
    gl.uniform3fv(p.u("uCam"), B.pos); gl.uniform3fv(p.u("uRight"), B.right); gl.uniform3fv(p.u("uUp"), B.up); gl.uniform3fv(p.u("uFwd"), B.fwd);
    gl.uniform1f(p.u("uTan"), B.tan);
    gl.uniform2fv(p.u("uShift"), B.shift);
    gl.uniform4fv(p.u("uPl"), plBuf); gl.uniform4fv(p.u("uPi"), piBuf);
    gl.uniform1f(p.u("uEnc"), ENC);
    draw();

    // 2. temporal accumulation (history is read at the same screen point, whatever size it was drawn at)
    const cur = T.hist[hi], prev = T.hist[1 - hi], pu = histValid ? histUsed[1 - hi] : [RW, RH];
    p = P.accum; gl.useProgram(p.p); into(cur, RW, RH);
    bind(0, T.scene); bind(1, prev);
    gl.uniform1i(p.u("uCur"), 0); gl.uniform1i(p.u("uPrev"), 1);
    gl.uniform2f(p.u("uTexel"), 1 / T.scene.w, 1 / T.scene.h);
    gl.uniform4fv(p.u("uC"), region(T.scene, RW, RH));
    gl.uniform4fv(p.u("uP"), region(prev, pu[0], pu[1]));
    gl.uniform1f(p.u("uHist"), histValid ? hist : 0);
    gl.uniform1f(p.u("uClamp"), clampK);
    const B1 = prevB || B;
    gl.uniform1f(p.u("uAspect"), RW / RH);
    gl.uniform3fv(p.u("uR0"), B.right); gl.uniform3fv(p.u("uU0"), B.up); gl.uniform3fv(p.u("uF0"), B.fwd); gl.uniform3f(p.u("uS0"), B.shift[0], B.shift[1], B.tan);
    gl.uniform3fv(p.u("uR1"), B1.right); gl.uniform3fv(p.u("uU1"), B1.up); gl.uniform3fv(p.u("uF1"), B1.fwd); gl.uniform3f(p.u("uS1"), B1.shift[0], B1.shift[1], B1.tan);
    prevB = B;
    draw();
    histUsed[hi] = [RW, RH];

    // 3. bloom
    p = P.down; gl.useProgram(p.p); gl.uniform1i(p.u("uSrc"), 0); gl.uniform1f(p.u("uEnc"), ENC);
    let src = cur, sw = RW, sh = RH;
    T.bloom.forEach((t, i) => {
      into(t, lv[i][0], lv[i][1]); bind(0, src);
      gl.uniform2f(p.u("uTexel"), 1 / src.w, 1 / src.h); gl.uniform4fv(p.u("uS"), region(src, sw, sh)); gl.uniform1f(p.u("uFirst"), i === 0 ? 1 : 0);
      draw(); src = t; sw = lv[i][0]; sh = lv[i][1];
    });
    p = P.up; gl.useProgram(p.p); gl.uniform1i(p.u("uSrc"), 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = T.bloom.length - 2; i >= 0; i--) {
      const s2 = T.bloom[i + 1];
      into(T.bloom[i], lv[i][0], lv[i][1]); bind(0, s2);
      gl.uniform2f(p.u("uTexel"), 1 / s2.w, 1 / s2.h); gl.uniform4fv(p.u("uS"), region(s2, lv[i + 1][0], lv[i + 1][1]));
      draw();
    }
    gl.disable(gl.BLEND);

    // 4. anamorphic streak
    p = P.streak; gl.useProgram(p.p); gl.uniform1i(p.u("uSrc"), 0); gl.uniform1f(p.u("uEnc"), ENC);
    const [kw, kh] = lv[2];
    into(T.sA, kw, kh); bind(0, T.bloom[2]);
    gl.uniform2f(p.u("uTexel"), 1 / T.bloom[2].w, 1 / T.bloom[2].h); gl.uniform4fv(p.u("uS"), region(T.bloom[2], kw, kh));
    gl.uniform1f(p.u("uStep"), 1.5); gl.uniform1f(p.u("uFirst"), 1); draw();
    into(T.sB, kw, kh); bind(0, T.sA);
    gl.uniform4fv(p.u("uS"), region(T.sA, kw, kh)); gl.uniform1f(p.u("uStep"), 5.5); gl.uniform1f(p.u("uFirst"), 0); draw();

    // 5. final grade to screen
    if (q) {
      gl.endQuery(tq.TIME_ELAPSED_EXT);
      gl.beginQuery(tq.TIME_ELAPSED_EXT, q.final);
    }
    p = P.final; gl.useProgram(p.p); into(null);
    bind(0, cur); bind(1, T.bloom[0]); bind(2, T.sB);
    gl.uniform1i(p.u("uScene"), 0); gl.uniform1i(p.u("uBloom"), 1); gl.uniform1i(p.u("uStreak"), 2);
    gl.uniform4fv(p.u("uSF"), region(cur, RW, RH));
    gl.uniform2f(p.u("uSize"), cur.w, cur.h);
    gl.uniform1f(p.u("uUp"), glc.width / RW > 1.15 ? 1 : 0); gl.uniform4fv(p.u("uBF"), region(T.bloom[0], lv[0][0], lv[0][1])); gl.uniform4fv(p.u("uKF"), region(T.sB, kw, kh));
    gl.uniform2f(p.u("uRes"), glc.width, glc.height);
    gl.uniform1f(p.u("uExposure"), exposure);
    gl.uniform1f(p.u("uBloomK"), bloomK);
    gl.uniform1f(p.u("uStreakK"), 0.06);
    gl.uniform1f(p.u("uTime"), reduce ? 0 : now / 1000);
    gl.uniform1f(p.u("uFade"), fade);
    gl.uniform1f(p.u("uGrain"), 0.022);
    gl.uniform1f(p.u("uEnc"), ENC);
    draw();
    if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); queries.push(q); }

    hi = 1 - hi; histValid = true;
  }

  /* =================== frame =================== */
  let last = performance.now();

  /* =================== 60 fps governor =================== */
  const GPU_HIGH = 12, GPU_LOW = 8, FRAME_LATE = 20.5;
  let govT = last, govUp = last, govFrames = 0, govSlow = 0, govCeil = Infinity, govCeilT = 0;
  let outT = last, outFrames = 0, outSlow = 0, outBad = 0, outClean = 0, outUpT = -Infinity, outHoldT = -Infinity;
  function govern(now: number, elapsedMs: number) {
    govFrames++; outFrames++;
    if (elapsedMs > FRAME_LATE) { govSlow++; outSlow++; }

    // Lower output first when the final pass consumes a substantial share of an over-budget
    // frame. Cadence also catches compositor pressure that GPU timer queries cannot see.
    const outputScale = outScale();
    const canLowerOutput = !(outPin > 0) && outputScale > 1;
    const finalBound = canLowerOutput && gpuMs > GPU_HIGH && finalMs >= 3 && finalMs >= gpuMs / 3;
    if (now - outT >= 1000) {
      const rate = outSlow / outFrames;
      const gpuFine = gpuMs > 0 ? gpuMs < GPU_HIGH : scale <= 0.5;
      outBad = finalBound || (rate > 0.15 && gpuFine) ? outBad + 1 : 0;
      outClean = rate < 0.02 && gpuMs < GPU_LOW ? outClean + 1 : 0;
      outT = now; outFrames = 0; outSlow = 0;
      const previousCap = outCap;
      if (outBad >= 2 && canLowerOutput) {
        if (now - outUpT < 8000) outHoldT = now;
        outCap = Math.max(1, Math.ceil(outputScale * 2) / 2 - 0.5);
        outBad = 0;
      } else if (!(outPin > 0) && outClean >= 20 && outputScale < Math.min(DPR, outputLimit()) && now - outHoldT > 60000) {
        outCap = Math.min(2, outCap + 0.5);
        outClean = 0; outUpT = now;
      }
      if (outCap !== previousCap) {
        setOutput();
        govT = now; govFrames = 0; govSlow = 0;
        return;
      }
    }
    if (fixedScale > 0) return;
    if (gpuMs > 0) {
      if (now - govT < 200) return;
      if (gpuMs > GPU_HIGH && !finalBound) scale *= Math.max(0.9, Math.sqrt(11 / gpuMs));
      else if (gpuMs < GPU_LOW && now - govUp > 400) { scale *= Math.min(1.12, Math.sqrt(10 / gpuMs)); govUp = now; }
    } else {
      // A slow device still needs to back off when it renders fewer than 20 frames in this window.
      if (now - govT < 1000) return;
      if (govSlow / govFrames > 0.08) { scale *= 0.88; govCeil = scale; govCeilT = now; }
      else if (govSlow === 0 && now - govUp > 2000 && scale < govCeil * 0.995) { scale = Math.min(govCeil, scale * 1.05); govUp = now; }
      if (now - govCeilT > 20000) govCeil = Infinity;
    }
    scale = clamp(scale, 0.4, sceneLimit());
    govT = now; govFrames = 0; govSlow = 0;
  }

  /* =================== perf HUD (press P, or open with ?perf) =================== */
  const perfEl = $("#perf");
  const ftLog = [];
  let perfT = last, perfFrames = 0;
  if (/[?&]perf\b/.test(location.search)) document.body.classList.add("perf");
  addEventListener("keydown", (e) => { if (e.key === "p" || e.key === "P") document.body.classList.toggle("perf"); });
  function perfHud(now: number, elapsedMs: number) {
    ftLog.push(elapsedMs); if (ftLog.length > 240) ftLog.shift();
    perfFrames++;
    if (now - perfT < 500 || !document.body.classList.contains("perf")) { if (now - perfT >= 500) { perfT = now; perfFrames = 0; } return; }
    const fps = perfFrames * 1000 / (now - perfT);
    const sorted = [...ftLog].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
    const g = [...gpuLog].sort((a, b) => a - b);
    perfEl.textContent =
      `fps        ${fps.toFixed(0)}\n` +
      `frame p95  ${p95.toFixed(1)} ms\n` +
      `gpu        ${tq ? (g.length ? `${gpuMs.toFixed(1)} ms (final ${finalMs.toFixed(1)}, p95 ${g[Math.floor(g.length * 0.95)].toFixed(1)})` : "…") : "no timer"}\n` +
      `cpu (js)   ${jsMs.toFixed(1)} ms (overlay ${ovMs.toFixed(1)})\n` +
      `render     ${RW}×${RH} (${Math.round(scale * 100)}%)\n` +
      `output     ${glc.width}×${glc.height}`;
    perfT = now; perfFrames = 0;
  }
  const hudEl = $("#hud"), hudC = $(".bar.bot .hud-c");
  const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
  let hudT = 0;
  const fmt = (s) => { s = Math.floor(s); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, "0")).join(":"); };

  let jsMs = 0, ovMs = 0;
  function frame(now) {
    const js0 = performance.now();
    const elapsedMs = Math.max(0, now - last); last = now;
    const dt = Math.min(0.05, elapsedMs / 1000);
    if (resizePending) resize(now);
    gpuPoll();
    govern(now, elapsedMs);
    sizeTargets(now);
    const tSec = now / 1000;
    ts += (tsTarget - ts) * (1 - Math.exp(-dt * 2.2));
    simT += dt * ts;
    diskT += dt * (reduce ? 0.3 : 1);
    CH.forEach((c, i) => (planetPos[i] = orbitPoint(c.orbit, c.phase + simT * omega(c.orbit))));
    spring(par.x, reduce ? 0 : ptr[0], 1.1, dt); spring(par.y, reduce ? 0 : ptr[1], 1.1, dt);

    // orbit springs run all the time so the return flight lands on a moving target smoothly
    if (mode === "orbit" && !down && !reduce) orbitT.yaw += dt * 0.011;
    spring(orb.yaw, orbitT.yaw, 0.55, dt); spring(orb.pitch, orbitT.pitch, 0.55, dt); spring(orb.dist, orbitT.dist, 0.8, dt);

    let hist = 0.9, clampK = 1, bloomK = 0.2, expT = 1, fade = 1;
    closeShot = mode === "opening" ? 1 : 0;
    let stellarLight = ORBIT_LIGHT;
    if (mode === "intro") {
      const elapsed = (now - (introStart ??= now)) / 1000;
      if (elapsed >= INTRO_DURATION) {
        endIntro(now);
      } else {
        cam = introCamera(elapsed, now);
        const compression = ramp(COLLAPSE_START - 0.56, COLLAPSE_START, elapsed);
        const ejecta = (elapsed - COLLAPSE_START) / 3.85;
        const breakout = ramp(-0.012, 0.026, ejecta) * (1 - ramp(0.026, 0.14, ejecta));
        const light = (1 - 0.65 * compression + 4.0 * breakout) * (1 - ramp(0.04, 0.23, ejecta));
        const disk = ramp(3.74, 5.36, elapsed);
        stellarLight = [lerp(3.3, 1.72, compression), light, ejecta, disk];
        fade = ramp(0, 0.65, elapsed);
        hist = 0.25; // the expanding gas lies at a different depth every frame
        expT = 1 - 0.24 * ramp(1.25, 2.9, elapsed) * (1 - ramp(3.55, 5.25, elapsed));
        bloomK = lerp(0.13, 0.2, disk) + 0.16 * breakout;
        if (elapsed >= INTRO_DURATION - 1.3 && barRatio) setBars(0);
      }
    } else {
      if (mode === "fly" && flight) {
        const raw = reduce ? 1 : clamp((now - flight.t0) / flight.dur);
        // Hold the foreground for the first beat. The map comes into view
        // during the pullback, with labels enabled only once the camera settles.
        if (flight.fromOpening) closeShot = 1 - ramp(0.22, 0.94, raw);
        const to = flight.to();
        if (raw < 1) {
          const progress = flight.fromOpening ? smoother(raw * (0.72 + 0.28 * raw)) : smoother(raw);
          cam = flightCamera(flight, to, progress);
        } else {
          cam = to;
          const { onEnd } = flight;
          flight = null;
          if (reduce) histValid = false;
          onEnd();
        }
        hist = 0.78; clampK = 0.85; expT = 0.95;
      } else if (mode === "opening") {
        cam = openingCam();
      } else if (mode === "landed") {
        cam = landingCam(current);
        hist = 0.9; expT = 0.92;
      } else {
        cam = orbitCam();
      }
    }
    exposure += (expT - exposure) * (1 - Math.exp(-dt * 1.5));
    if (prevPos) camSpeed = lerp(camSpeed, clamp(len(sub(cam.pos, prevPos)) / Math.max(dt, 1e-3) / 18), 0.1);
    prevPos = cam.pos;

    const B = basis(cam);
    overA += ((mode === "orbit" ? 1 : 0) - overA) * (1 - Math.exp(-dt * (mode === "orbit" ? 2.2 : 6)));

    render(B, hist, clampK, bloomK, now, stellarLight, fade);
    const ov0 = performance.now();
    drawOverlay(B, tSec);
    ovMs += (performance.now() - ov0 - ovMs) * 0.1;

    const r = len(B.pos), rate = Math.sqrt(Math.max(0, 1 - 1 / r));
    const mt = fmt((now - t0) / 1000);
    if (mode === "orbit" && now - hudT > 250) { hudT = now; setText(hudEl, `T+ ${mt} · observer ${r.toFixed(1)} Rs · clock ${rate.toFixed(3)}×`); }
    if (mode === "landed") setText(hudC, `Mission time T+ ${mt}`);
    Sound.update(camSpeed, mode === "landed", current >= 0 ? Math.sqrt(1 - 1 / CH[current].orbit) : 1);

    jsMs += (performance.now() - js0 - jsMs) * 0.1;
    perfHud(now, elapsedMs);
    raf = requestAnimationFrame(frame);
  }

  /* =================== go =================== */
  document.addEventListener("visibilitychange", () => {
    last = govT = outT = perfT = performance.now();
    govFrames = govSlow = outFrames = outSlow = outBad = outClean = perfFrames = shrinkSince = 0;
    ftLog.length = 0;
    resetGpuTiming();
  }, { signal: life.signal });
  resize(last);
  const startOnMap = initialChapter >= 0 || history.state?.orbit;
  cam = startOnMap || playIntro ? orbitCam() : openingCam();
  setReading(false);
  setMode(playIntro ? "intro" : startOnMap ? "orbit" : "opening");
  setBars(playIntro ? 2.39 : 0);
  $("#fade").classList.add("off");
  if (initialChapter >= 0) land(initialChapter, false);
  raf = requestAnimationFrame(frame);

  return () => {
    life.abort();
    cancelAnimationFrame(raf);
    seq = NaN;                // pending title cards and panels never fire
    mode = "stopped";
    Sound.stop();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
