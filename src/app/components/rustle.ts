import data from "../../assets/canopy/leaves.bin?url";
import limbs from "../../assets/canopy/limbs.avif";
import twigs from "../../assets/canopy/twigs.webp";
import views from "../../assets/canopy/views.avif";

// Draws the canopy leaf by leaf, so that wind can move the leaves and the thin twigs while the limbs stay still.
// scripts/draw-canopy.py makes the files. Positions are shares of the canopy's width, with y pointing down.
const HEIGHT = 1410 / 1500;
const COLUMNS = 48, ROWS = 45;      // the grid that says how far each part can bend
const SIDES = 14, KINDS = 6;        // the sheet of leaf pictures
const BYTES = 12;                   // one leaf in leaves.bin
const BATCHES = 10;                 // a leaf shades the leaves of earlier batches

const wind = `#version 300 es
  precision highp float;
  uniform float time, grown;
  uniform vec3 stir;    // where the visitor stirs the leaves, and how strongly

  // Gusts travel from right to left, with calm between them.
  float gust(vec2 p) {
    float wave = sin(p.x * 3.1 + time * .5) + sin(p.x * 5.3 - p.y * 4. + time * .77 + 1.7) + sin(p.y * 6.1 + time * .33 + 4.);
    vec2 away = p - stir.xy;
    return .16 + .84 * smoothstep(-1., 2.5, wave) + stir.z * exp(-dot(away, away) * 34.);
  }
  // Thin twigs give way a little. A limb has bend 0 and does not move.
  vec2 twig(vec2 p, float bend, float force) {
    return bend * force * .0046 * vec2(sin(time * 2.2 + p.x * 15. + p.y * 9.), .75 * sin(time * 2.9 + p.x * 11. - p.y * 14. + 2.));
  }
  vec4 place(vec2 p) { return vec4(p.x * 2. - 1., 1. - p.y * ${(2 / HEIGHT).toFixed(5)}, 0., 1.); }
  // Sunlight floods the leaves around the sun.
  float flood(vec2 p) {
    vec2 away = (p - vec2(.47, .20)) / vec2(.30, .22);
    return .42 * exp(-dot(away, away));
  }
  const vec3 sunlight = vec3(1., .93, .70);
`;

const leafVertex = `${wind}
  in vec2 corner, at;
  in float angle, size, view, glow, bend;
  uniform bool shadow;
  out vec2 spot;
  out float light, sun;
  void main() {
    vec2 p = at * 1.3 - .1;
    float seed = fract(sin(dot(at, vec2(917.3, 613.7))) * 4375.85);
    float force = min(gust(p), 2.4);
    // Each leaf turns around the end of its stalk, and tips towards and away from the viewer.
    float turn = angle * 3.14159265 + force * (.13 * sin(time * (4.2 + 3.4 * seed) + seed * 40.) + .08 * sin(time * (2.1 + 1.6 * seed) + seed * 17.));
    // In a strong gust it also trembles.
    turn += .045 * force * force * sin(time * (12. + 7. * seed) + seed * 23.);
    float tip = sin(time * (3.1 + 2.8 * seed) + seed * 9.);
    float open = smoothstep(0., 1., (grown * 1.9 - (1. - p.x) * .6 - seed * .3) / .9);
    vec2 leaf = (corner - vec2(.5, .04)) * size * 1.24 * open;
    leaf.x *= 1. - .16 * force * abs(tip);
    leaf = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * leaf;
    if (shadow) leaf += vec2(.0012, .0036);
    gl_Position = place(p + twig(p, bend, force) + leaf);
    float cell = floor(view * 255. + .5);
    spot = (vec2(mod(cell, ${SIDES}.), floor(cell / ${SIDES}.)) + corner) / vec2(${SIDES}., ${KINDS}.);
    light = clamp(glow + .13 * force * tip, 0., 1.);
    sun = flood(p);
  }`;

const leafFragment = `#version 300 es
  precision highp float;
  uniform sampler2D picture;
  uniform bool shadow;
  in vec2 spot;
  in float light, sun;
  out vec4 colour;
  void main() {
    if (shadow) {
      colour = vec4(vec3(.19, .33, .37) * texture(picture, spot, 2.6).a, 0.);
      return;
    }
    vec4 leaf = texture(picture, spot, -.7);
    vec3 tint = mix(vec3(.77, .56, .47), vec3(1.17, 1.14, 1.01), light);
    vec3 lit = min(leaf.rgb * tint + .07 * light * leaf.a, leaf.a);
    colour = vec4(mix(lit, vec3(1., .93, .70) * leaf.a, sun), leaf.a);
  }`;

const woodVertex = `${wind}
  in vec2 at;
  in float bend;
  out vec2 spot;
  out float sun, open;
  void main() {
    spot = at;
    vec2 p = vec2(at.x, at.y * ${HEIGHT.toFixed(5)});
    gl_Position = place(p + twig(p, bend, min(gust(p), 2.4)));
    sun = flood(p);
    open = smoothstep(0., 1., grown * 3. - (1. - p.x) * 1.4);
  }`;

const woodFragment = `#version 300 es
  precision highp float;
  uniform sampler2D picture;
  uniform int part;     // 0 and 1: twigs behind and in front of the limbs. 2: the limbs.
  in vec2 spot;
  in float sun, open;
  out vec4 colour;
  void main() {
    vec4 wood = texture(picture, spot, -.5);
    if (part == 2) {
      colour = wood * open;
      return;
    }
    float cover = (part == 0 ? wood.r : wood.g) * open;
    vec3 bark = mix(vec3(.42, .27, .21), vec3(.73, .52, .38), wood.b * .7);
    colour = vec4(mix(bark, vec3(1., .93, .70), sun) * cover, cover);
  }`;

export type Rustle = { play(): void; pause(): void; stir(x: number, y: number, force: number): void; end(): void };

async function picture(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const made = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) ?? "The canopy could not be drawn");
  return { made, at: (name: string) => gl.getAttribLocation(made, name), set: (name: string) => gl.getUniformLocation(made, name) };
}

// Throws when the browser cannot draw it. The caller then shows the still picture.
export async function startRustle(canvas: HTMLCanvasElement, onLost: () => void): Promise<Rustle> {
  const gl = canvas.getContext("webgl2", { antialias: false });
  if (!gl) throw new Error("WebGL 2 is not available");
  const [file, ...pictures] = await Promise.all([
    fetch(data).then(answer => answer.arrayBuffer()), picture(views), picture(twigs), picture(limbs),
  ]);

  const [viewSheet, twigSheet, limbSheet] = pictures.map(image => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  });
  const buffer = (content: BufferSource, target: number = gl.ARRAY_BUFFER) => {
    const made = gl.createBuffer();
    gl.bindBuffer(target, made);
    gl.bufferData(target, content, gl.STATIC_DRAW);
    return made;
  };

  const leaf = program(gl, leafVertex, leafFragment);
  const wood = program(gl, woodVertex, woodFragment);
  const counts = new Uint16Array(file, 0, 2);
  const bends = new Uint8Array(file, 4, COLUMNS * ROWS);

  // The wood: a grid of points that carries a picture and bends with the twigs.
  const points = new Float32Array(COLUMNS * ROWS * 3);
  const corners: number[] = [];
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    const k = row * COLUMNS + column;
    points.set([column / (COLUMNS - 1), row / (ROWS - 1), bends[k] / 255], k * 3);
    if (row && column) corners.push(k, k - 1, k - COLUMNS, k - 1, k - COLUMNS - 1, k - COLUMNS);
  }
  const grid = gl.createVertexArray();
  gl.bindVertexArray(grid);
  buffer(points);
  gl.enableVertexAttribArray(wood.at("at"));
  gl.vertexAttribPointer(wood.at("at"), 2, gl.FLOAT, false, 12, 0);
  gl.enableVertexAttribArray(wood.at("bend"));
  gl.vertexAttribPointer(wood.at("bend"), 1, gl.FLOAT, false, 12, 8);
  buffer(new Uint16Array(corners), gl.ELEMENT_ARRAY_BUFFER);

  // The leaves: one square each, in batches.
  gl.bindVertexArray(null);
  const square = buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  const start = 4 + bends.length;
  const leaves = buffer(new Uint8Array(file, start));
  const fields = [["at", 2, gl.UNSIGNED_SHORT, 0], ["angle", 1, gl.SHORT, 4], ["size", 1, gl.UNSIGNED_SHORT, 6], ["view", 1, gl.UNSIGNED_BYTE, 8], ["glow", 1, gl.UNSIGNED_BYTE, 9], ["bend", 1, gl.UNSIGNED_SHORT, 10]] as const;
  const sides = [0, 1].map(side => Array.from({ length: BATCHES }, (_, batch) => {
    const from = Math.round(counts[side] * batch / BATCHES);
    const count = Math.round(counts[side] * (batch + 1) / BATCHES) - from;
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    gl.enableVertexAttribArray(leaf.at("corner"));
    gl.vertexAttribPointer(leaf.at("corner"), 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, leaves);
    for (const [name, parts, type, offset] of fields) {
      gl.enableVertexAttribArray(leaf.at(name));
      gl.vertexAttribPointer(leaf.at(name), parts, type, true, BYTES, ((side ? counts[0] : 0) + from) * BYTES + offset);
      gl.vertexAttribDivisor(leaf.at(name), 1);
    }
    return { array, count };
  }));

  const uniforms = [leaf, wood].map(({ made, set }) => ({ made, time: set("time"), grown: set("grown"), stir: set("stir") }));
  const [shadow, part] = [leaf.set("shadow"), wood.set("part")];
  gl.enable(gl.BLEND);
  let time = 40, grown = 0, frame = 0, last = 0;
  const stir = { x: 0, y: 0, force: 0 };

  function drawWood(which: number, sheet: WebGLTexture) {
    gl!.useProgram(wood.made);
    gl!.bindVertexArray(grid);
    gl!.bindTexture(gl!.TEXTURE_2D, sheet);
    gl!.uniform1i(part, which);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
    gl!.drawElements(gl!.TRIANGLES, corners.length, gl!.UNSIGNED_SHORT, 0);
  }
  function drawLeaves(side: number) {
    gl!.useProgram(leaf.made);
    gl!.bindTexture(gl!.TEXTURE_2D, viewSheet);
    for (const { array, count } of sides[side]) {
      gl!.bindVertexArray(array);
      // A shadow darkens the leaves below it and leaves the paper alone.
      gl!.uniform1i(shadow, 1);
      gl!.blendFuncSeparate(gl!.ZERO, gl!.ONE_MINUS_SRC_COLOR, gl!.ZERO, gl!.ONE);
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, count);
      gl!.uniform1i(shadow, 0);
      gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, count);
    }
  }
  function draw() {
    const ratio = Math.min(window.devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    gl!.viewport(0, 0, width, height);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    for (const { made, ...set } of uniforms) {
      gl!.useProgram(made);
      gl!.uniform1f(set.time, time);
      gl!.uniform1f(set.grown, grown);
      gl!.uniform3f(set.stir, stir.x, stir.y, stir.force);
    }
    drawWood(0, twigSheet);
    drawLeaves(0);
    drawWood(2, limbSheet);
    drawWood(1, twigSheet);
    drawLeaves(1);
  }
  function tick(now: number) {
    const passed = Math.min((now - last) / 1000, .05);
    last = now;
    time += passed;
    grown = Math.min(1, grown + passed / 2.4);
    stir.force *= Math.exp(-passed * 1.7);
    draw();
    frame = requestAnimationFrame(tick);
  }

  const pause = () => { cancelAnimationFrame(frame); frame = 0; };
  // A canvas loses its picture when its size changes, also while it is paused.
  const resized = new ResizeObserver(() => { if (!frame) draw(); });
  resized.observe(canvas);
  canvas.addEventListener("webglcontextlost", lost);
  function lost() { pause(); resized.disconnect(); onLost(); }

  return {
    play() {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
    pause,
    stir(x, y, force) {
      const box = canvas.getBoundingClientRect();
      stir.x = (x - box.left) / box.width;
      stir.y = (y - box.top) / box.width;
      stir.force = Math.min(2.2, Math.max(stir.force, force));
    },
    end() {
      pause();
      resized.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      [viewSheet, twigSheet, limbSheet].forEach(texture => gl.deleteTexture(texture));
    },
  };
}
