// GLSL for the galaxy (WebGL 2, linear HDR). The pipeline, in order:
//   SCENE   ray-marched Schwarzschild geodesics: the lensed disk, the planets, the lensed sky
//   ACCUM   temporal accumulation with sub-pixel jitter (anti-aliasing, a little shutter blur in flight)
//   DOWN/UP bloom: 13-tap downsample, tent upsample
//   STREAK  a faint anamorphic streak from the brightest light
//   FINAL   lens fringing, ACES filmic curve, vignette, 24 fps grain
// Materials are baked once. The stellar map is only needed for the collapse sequence.

export const NOISE = `float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  float a = h13(i), b = h13(i + vec3(1,0,0)), c = h13(i + vec3(0,1,0)), d = h13(i + vec3(1,1,0));
  float e = h13(i + vec3(0,0,1)), g = h13(i + vec3(1,0,1)), k = h13(i + vec3(0,1,1)), l = h13(i + vec3(1,1,1));
  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(k,l,f.x), f.y), f.z);
}
float fbm5(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.02 + vec3(3.1, 1.7, 5.3); a *= 0.5; } return s; }
float fbm4(vec3 p) { float s = 0.0, a = 0.56; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.02 + vec3(3.1, 1.7, 5.3); a *= 0.42; } return s; }
`;

export const VS = `#version 300 es
layout(location = 0) in vec2 p;
out vec2 v;
void main() { v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }
`;

export const BAKE_DISK = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
//#include noise
void main() {
  float a = v.x * 6.2831853;
  float r = mix(2.3, 9.8, v.y);
  // Cylindrical coordinates meet at the texture seam. A coarse flow displaces the
  // finer scales radially, breaking filaments into uneven wakes and hot knots.
  vec2 around = vec2(cos(a), sin(a));
  float eddy = fbm4(vec3(around * 3.8, r * 0.85));
  float lane = r + 0.60 * (eddy - 0.43) + 0.10 * sin(3.0 * a + r);
  vec3 stream = vec3(around * 11.0, lane * 4.3);
  float cloud = fbm5(stream + vec3(1.2, 5.6, 3.1));
  float curl = vnoise(stream * 1.8);
  float fold = fbm4(vec3(around * 26.0, lane * 14.0 + curl * 2.4));
  float ridge = 1.0 - smoothstep(0.012, 0.13, abs(fold - 0.48));
  float grain = vnoise(vec3(around * 67.0, lane * 31.0 + 3.0 * fold));
  o = vec4(cloud, ridge, eddy, grain);
}
`;

export const BAKE_SKY = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
//#include noise
void main() {
  float lon = (v.x - 0.5) * 6.2831853, lat = (v.y - 0.5) * 3.14159265;
  vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  float latitude = dot(d, normalize(vec3(0.38, 1.0, -0.13)));
  float neb = fbm5(d * 4.2 + 2.0);
  float dust = fbm5(d * 18.0 + neb * 3.8);
  float spine = latitude + 0.42 * (neb - 0.48);
  float band = exp(-spine * spine * 42.0);
  float laneDistance = (spine + 0.09 * (dust - 0.5)) * 20.0;
  float darkLane = exp(-laneDistance * laneDistance);
  float clusters = smoothstep(0.28, 0.76, dust + 0.19 * (fbm4(d * 68.0) - 0.5));
  vec3 haze = mix(vec3(0.012, 0.024, 0.045), vec3(0.084, 0.056, 0.036), smoothstep(0.36, 0.68, neb));
  vec3 c = haze * band * (0.22 + 1.3 * clusters) * (1.0 - 0.86 * darkLane);
  o = vec4(c * 10.0, 1.0 - darkLane * band * 0.78);
}
`;

// A seamless spherical map shared by the seven worlds. Fine terrain and weather are
// baked once so a close horizon costs the same number of samples as a distant planet.
export const BAKE_WORLD = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
//#include noise
void main() {
  float lon = (v.x - 0.5) * 6.2831853, lat = (v.y - 0.5) * 3.14159265;
  vec3 n = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  vec3 warp = vec3(fbm4(n * 3.0), fbm4(n * 3.0 + 6.0), fbm4(n * 3.0 + 12.0)) - 0.48;
  vec3 p = n * 5.5 + warp * 2.8;
  float elevation = fbm5(p);
  float ridges = 1.0 - smoothstep(0.015, 0.20, abs(fbm5(p * 3.1 + elevation * 2.8) - 0.48));
  float weather = fbm5(n * vec3(6.0, 18.0, 6.0) + warp * 4.5);
  float grain = fbm4(p * 14.0 + 3.0 * ridges);
  o = vec4(elevation, ridges, weather, grain);
}
`;

// Material coordinates for the opening shot. Baking on a sphere keeps the seam continuous
// and lets both sides of the ejecta sample the same expanding folds every frame.
export const BAKE_STELLAR = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
//#include noise
void main() {
  float lon = (v.x - 0.5) * 6.2831853, lat = (v.y - 0.5) * 3.14159265;
  vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  vec3 warp = vec3(fbm4(d * 3.0), fbm4(d * 3.0 + 8.1), fbm4(d * 3.0 + 4.7));
  vec3 p = d * 5.0 + 2.2 * warp;
  float convection = fbm5(p);
  float folds = fbm4(p * 2.7 + convection * 2.0);
  // Cell interiors are bright, with narrow cooling lanes where two cells meet.
  vec3 grain = d * 46.0 + warp * 3.0;
  vec3 cell = floor(grain), local = fract(grain);
  float first = 8.0, second = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 offset = vec3(x,y,z), id = cell + offset;
    vec3 delta = offset + 0.2 + 0.6 * vec3(h13(id), h13(id + 7.1), h13(id + 15.3)) - local;
    float dist = dot(delta, delta);
    second = min(second, max(first, dist));
    first = min(first, dist);
  }
  o = vec4(convection, folds, smoothstep(0.015, 0.32, second - first), warp.x);
}
`;

export const SCENE = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes;
uniform vec2 uJit;
uniform float uTime;
uniform float uInfallTime;
uniform float uCloseShot;
uniform vec4 uStellar; // photosphere radius and light, ejecta age (<0 before the shock), Galaxy mix
uniform vec3 uCam;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform float uTan;
uniform vec2 uShift;
uniform vec4 uPl[7];   // planet centre xyz, radius
uniform vec4 uPi[7];   // type, spin phase, highlight, -
uniform float uEnc;
uniform sampler2D uDiskTex;
uniform sampler2D uSkyTex;
uniform sampler2D uStellarTex;
uniform sampler2D uWorldTex;
uniform float uPx;     // render pixels per screen (CSS) pixel

const float DIN = 2.6;    // disk inner edge (Schwarzschild radii)
const float DOUT = 9.5;   // disk outer edge
const float DUST_IN = 1.05;  // just above the event horizon
const float DUST_OUT = 12.0; // inside the strong-field ray march
const float TAU = 6.2831853;

//#include noise
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec2 sphereUV(vec3 d) {
  return vec2(atan(d.z, d.x) / TAU, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265) + 0.5;
}

// Trace the gas back to where it entered the flow. Both speeds rise toward the hole:
// the inward speed is proportional to 1/r and the angular speed to 1/r^1.5.
vec3 infallingDust(float r, float angle) {
  float age = (DUST_OUT * DUST_OUT - r * r) / 24.0;
  float sourceTime = uInfallTime - age;
  float sourceAngle = angle - 0.32 * (sqrt(DUST_OUT) - sqrt(r));

  vec2 uv = vec2(sourceAngle - sourceTime * 0.13,
                 0.5 + 0.35 * sin(TAU * sourceAngle + sourceTime * 0.41));
  vec4 dust = textureLod(uDiskTex, uv, 0.0);
  float ridge = abs(dust.b - 0.47 + 0.11 * (dust.g - 0.5));
  float filament = 1.0 - smoothstep(0.012, 0.09, ridge);
  float pulse = 0.5 + 0.5 * cos(TAU * (0.86 * sourceTime + 7.0 * sourceAngle) + 5.0 * dust.b);
  float knots = pulse * pulse * pulse * (0.45 + 0.85 * dust.g);

  float edge = smoothstep(DUST_IN, 1.9, r) * (1.0 - smoothstep(DOUT, DUST_OUT, r));
  float heat = 1.0 - smoothstep(2.3, 10.5, r);
  float plunge = mix(0.45, 1.0, smoothstep(1.6, DIN, r));
  vec3 ember = mix(vec3(1.0, 0.25, 0.065), vec3(1.0, 0.68, 0.37), heat);
  return ember * (edge * plunge * filament * (0.045 + 0.85 * knots) * (0.65 + heat));
}

/* ---- accretion disk ----
   Turbulence (baked into uDiskTex: angle x radius, coarse clouds and folded filaments) advected at Keplerian
   speed. Each layer is sheared for one period, then re-seeded with a random turn, and the two
   cross-fade, so the flow never smears into fine stripes. Doppler beaming is kept mild, as the film
   did, plus gravitational redshift. */
vec4 disk(vec3 p, vec3 toEye) {
  float r = length(p.xz);
  if (r <= DUST_IN || r >= DUST_OUT) return vec4(0.0);
  float u = atan(p.z, p.x) / TAU;
  vec3 dust = infallingDust(r, u);
  float x = (r - DIN) / (DOUT - DIN);
  if (x < 0.0 || x > 1.0) return vec4(dust, 0.0);
  float w = 0.62 * pow(DIN / r, 1.5) / TAU;   // turns per second
  const float P = 16.0;
  float ph = uTime / P;
  float t1 = fract(ph), t2 = fract(ph + 0.5);
  float blend = smoothstep(0.0, 1.0, 1.0 - abs(2.0 * t1 - 1.0));
  // Wind the atlas into trailing spirals before applying the local orbital speed.
  float spiral = u + 0.32 * log(r / DIN);
  float vv = (r - 2.3) / 7.5;
  float grazing = max(abs(toEye.y), 0.12);
  float footprint = 2.0 * uTan * length(uCam - p) / (uRes.y * grazing);
  float texelsPerRadius = float(textureSize(uDiskTex, 0).y) / 7.5;
  float lod = max(0.0, log2(footprint * texelsPerRadius));
  vec4 A = textureLod(uDiskTex, vec2(spiral + h13(vec3(floor(ph), 1.0, 7.0)) - w * (t1 - 0.5) * P, vv), lod);
  vec4 B = textureLod(uDiskTex, vec2(spiral + h13(vec3(floor(ph + 0.5), 3.0, 9.0)) - w * (t2 - 0.5) * P, vv), lod);
  vec4 gas = mix(B, A, blend);
  float cloud = smoothstep(0.32, 0.66, gas.r);
  float strands = gas.g * (0.24 + 0.76 * cloud);
  float density = 0.12 + 0.85 * cloud + 0.42 * strands;
  float inner = smoothstep(0.0, 0.085, x + 0.05 * (gas.b - 0.48));
  float outer = 1.0 - smoothstep(0.40, 1.0, x + 0.24 * (gas.b - 0.48));
  float profile = pow(1.0 - x, 1.7);
  vec3 vdir = vec3(-p.z, 0.0, p.x) / r;
  float beta = 0.40 * sqrt(0.5 / (r - 1.0));
  float dop = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(vdir, toEye));
  float boost = dop * dop * dop * sqrt(1.0 - 1.0 / r);

  // A grazing ray sees a thicker column. Emission and transmission use the same
  // optical depth so gaps let the far side show through the nearer stream.
  float column = inner * outer * density / (0.28 + 0.72 * abs(toEye.y));
  float alpha = 1.0 - exp(-1.15 * column);
  float heat = clamp(profile + 0.25 * (cloud - 0.5) + 0.18 * strands, 0.0, 1.0);
  vec3 source = mix(vec3(0.48, 0.115, 0.038), vec3(1.0, 0.54, 0.26), heat);
  source = mix(source, vec3(1.0, 0.90, 0.74), smoothstep(0.56, 1.0, heat));
  float light = (0.13 + 2.7 * profile) * (0.26 + 0.91 * cloud + 1.22 * strands)
              * (0.85 + 0.30 * gas.a) * boost;
  // A cooler skin lies above the emitting midplane. Offset its sample toward the
  // eye so the near-side wisps slide across the hot material as the camera moves.
  float height = 0.045 + 0.10 * x;
  vec2 skinPos = p.xz + toEye.xz * (height / grazing);
  float skinRadius = length(skinPos);
  float skinAngle = atan(skinPos.y, skinPos.x) / TAU + 0.22 * log(skinRadius / DIN);
  vec4 skin = textureLod(uDiskTex, vec2(skinAngle - 0.014 * uTime, (skinRadius - 2.3) / 7.5), lod);
  float veil = inner * outer * smoothstep(0.46, 0.65, skin.r) * (0.16 + 0.35 * skin.g);
  vec3 emission = mix(source * light * alpha, vec3(0.25, 0.098, 0.040) * profile, veil);
  return vec4(emission + dust * 0.42, alpha + (1.0 - alpha) * veil);
}

/* ---- sky: stars on a cube map (round points at any angle) and a faint galactic band ---- */
vec3 stars(vec3 d) {
  vec3 c = vec3(0.0);
  float latitude = dot(d, normalize(vec3(0.38, 1.0, -0.13)));
  float gal = exp(-latitude * latitude * 18.0);
  vec3 ad = abs(d);
  vec2 uv; float face;
  if (ad.x >= ad.y && ad.x >= ad.z) { uv = d.yz / ad.x; face = d.x > 0.0 ? 0.0 : 1.0; }
  else if (ad.y >= ad.z) { uv = d.xz / ad.y; face = d.y > 0.0 ? 2.0 : 3.0; }
  else { uv = d.xy / ad.z; face = d.z > 0.0 ? 4.0 : 5.0; }
  float pxr = 0.5 * uRes.y / uTan;
  float stretch = 1.0 + 0.6 * dot(uv, uv);
  // a star keeps the same size and brightness on screen whatever resolution the governor picks
  float sR = max(0.5, 0.62 * uPx), norm = pow(0.62 * uPx / sR, 2.0);
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float sc = 55.0 + fl * 70.0;
    vec2 q = uv * sc;
    vec2 id = floor(q);
    float h = h13(vec3(id, face + fl * 7.0));
    float thr = 0.95 + fl * 0.016 - gal * 0.02;
    thr = mix(thr, 1.0, 0.70 * uCloseShot);
    if (h > thr) {
      vec2 o2 = vec2(h13(vec3(id, face + 11.0)), h13(vec3(id, face + 23.0))) - 0.5;
      vec2 f = q - id - 0.5 - o2 * 0.4;
      float s = sR / (pxr / (sc * stretch));
      float b = exp(-dot(f, f) / (s * s));
      float m = pow((h - thr) / (1.0 - thr), 2.6);
      vec3 sc2 = mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.8, 0.6), h13(vec3(id, face + 31.0)));
      c += sc2 * b * norm * (0.01 + 2.3 * m);
    }
  }
  vec4 sky = textureLod(uSkyTex, sphereUV(d), 0.0);
  return c * sky.a + sky.rgb * mix(0.1, 0.035, uCloseShot);
}

/* ---- stellar collapse intro ----
   The visible photosphere cools behind the ejected envelope. The core stays hidden.
   The radii and time are compressed for the shot, in the same coordinates as the disk. */
vec3 photosphere(vec3 col, vec3 ro, vec3 rd) {
  float radius = uStellar.x;
  float light = uStellar.y;
  if (light <= 0.0) return col;
  float closest = -dot(ro, rd);
  if (closest <= 0.0) return col;
  float impact = length(ro + rd * closest);
  float pixel = 2.0 * closest * uTan / uRes.y;
  float coverage = clamp((radius - impact) / pixel + 0.5, 0.0, 1.0);
  if (impact > radius * 1.65) return col;
  float halfChord = sqrt(max(radius * radius - impact * impact, 0.0));
  vec3 n = normalize(ro + rd * (closest - halfChord));
  float angle = uTime * 0.09;
  vec3 materialDir = vec3(cos(angle) * n.x + sin(angle) * n.z, n.y, -sin(angle) * n.x + cos(angle) * n.z);
  vec4 mat = textureLod(uStellarTex, sphereUV(materialDir), 0.0);
  float height = max(impact / radius - 1.0, 0.0);
  float streamer = smoothstep(0.33, 0.68, mat.r);
  float corona = exp(-height * 29.0) + streamer * exp(-height * mix(15.0, 7.0, mat.a));
  col += vec3(0.8, 0.30, 0.095) * light * corona * 0.16;
  if (coverage <= 0.0) return col;

  float mu = max(0.0, dot(-rd, n));
  float limb = 0.23 + 0.77 * mu;
  float hot = smoothstep(0.22, 0.72, mat.r);
  float detail = smoothstep(40.0, 125.0, radius / pixel);
  float granules = mix(0.65, mat.b, detail);
  vec3 plasma = mix(vec3(0.41, 0.13, 0.052), vec3(1.56, 0.94, 0.42), hot);
  plasma *= 0.62 + 0.55 * granules + 0.19 * mat.g;
  // Shock breakout reaches the mottled surface at slightly different times.
  float arrival = 0.07 * (mat.a + dot(n, vec3(0.24, -0.30, 0.20)));
  float crest = (uStellar.z - arrival) / 0.046;
  plasma += vec3(1.5, 2.3, 3.4) * exp(-crest * crest) * (0.30 + 0.70 * granules);
  return mix(col, plasma * limb * light, coverage * smoothstep(0.0, 0.38, light));
}

vec3 ejecta(vec3 col, vec3 ro, vec3 rd) {
  float age = uStellar.z;
  if (age <= 0.0 || age >= 1.0) return col;

  // A tilted bipolar outflow. Stretch in object space so the lobes keep
  // their depth and silhouette throughout the camera pullback.
  const vec3 axis = vec3(0.88, 0.39, -0.27);
  float stretch = 0.50 * smoothstep(0.0, 0.28, age);
  vec3 origin = ro - axis * (1.6 * age);
  origin -= axis * dot(origin, axis) * stretch;
  vec3 ray = normalize(rd - axis * dot(rd, axis) * stretch);
  float closest = -dot(origin, ray);
  float impact = length(origin + closest * ray);
  float radius = 1.72 + 14.0 * age + 2.3 * (1.0 - exp(-14.0 * age));
  float roughness = mix(0.06, 0.31, smoothstep(0.0, 0.32, age));
  float width = 0.16 + 2.6 * age;
  float outer = radius * (1.0 + roughness) + width;
  // The forward shock sweeps ahead of the heavier ejecta. The path through its
  // thin skin brightens the limb, leaving the collapsing core visible through it.
  float shockTime = smoothstep(0.0, 0.035, age) * (1.0 - smoothstep(0.22, 0.68, age));
  float shockRadius = radius + 9.0 * age;
  if (shockTime > 0.0 && impact < shockRadius * 1.10 && closest > 0.0) {
    vec3 limb = (origin + ray * closest) / max(impact, 0.001);
    vec4 ambient = textureLod(uStellarTex, sphereUV(limb), 0.0);
    float radiusHere = shockRadius * (1.0 + 0.13 * (ambient.a - 0.5) + 0.035 * (ambient.g - 0.5));
    float thickness = 0.06 + 0.32 * age;
    float delta = radiusHere - impact;
    float column = sqrt(max(delta, 0.0)) - sqrt(max(delta - thickness, 0.0));
    float arcs = smoothstep(0.36, 0.65, ambient.a) * smoothstep(0.32, 0.63, ambient.r);
    float wake = exp(-max(delta, 0.0) / (4.0 * thickness));
    col += vec3(0.63, 1.06, 1.65) * column * arcs * wake * shockTime * 2.2;
  }
  if (closest + outer <= 0.0 || impact >= outer) return col;
  float inner = radius * (1.0 - roughness) - width;
  float outerChord = sqrt(outer * outer - impact * impact);
  float innerChord = sqrt(max(inner * inner - impact * impact, 0.0));
  float dilution = smoothstep(0.0, 0.036, age) * (1.0 - smoothstep(0.61, 0.97, age))
                 / (1.0 + 23.0 * age * age);
  float sourceImpact = length(ro - rd * dot(ro, rd));
  float core = mix(uStellar.x, 2.63, uStellar.w);
  float coreCoverage = (1.0 - smoothstep(core * 0.98, core * 1.02, sourceImpact))
                     * max(smoothstep(0.0, 0.38, uStellar.y), uStellar.w);
  // Composite the rear wall first, then the front. Skip the empty cavity between them.
  for (int wall = 0; wall < 2; wall++) {
    float start = max(0.0, closest + (wall == 0 ? innerChord : -outerChord));
    float end = closest + (wall == 0 ? outerChord : -innerChord);
    float stepLen = (end - start) / 5.0;
    if (stepLen <= 0.0) continue;
    for (int i = 0; i < 5; i++) {
      vec3 p = origin + ray * (end - (float(i) + 0.5) * stepLen);
      float r = length(p);
      vec3 dir = p / max(r, 0.001);
      vec4 mat = textureLod(uStellarTex, sphereUV(dir), 0.0);
      float polar = abs(dot(dir, axis));
      float relief = clamp((mat.a - 0.49) * 3.3 + 1.2 * polar * polar - 0.52, -1.0, 1.0);
      float depth = (r - radius * (1.0 + relief * roughness)) / width;
      float sheet = exp(-2.8 * depth * depth) * (1.0 - smoothstep(0.8, 1.0, abs(depth)));
      float filament = 1.0 - smoothstep(0.012, 0.12, abs(mat.g - 0.48));
      float mass = smoothstep(0.31, 0.64, mat.r) * (0.25 + 1.45 * filament)
                 * mix(0.36, 1.48, polar * polar);
      float tau = stepLen * sheet * mass * dilution * (wall == 0 ? 1.0 - coreCoverage : 1.0);
      float heat = (1.0 - smoothstep(0.04, 0.64, age)) * (0.42 + 0.58 * filament);
      vec3 source = mix(vec3(0.19, 0.037, 0.018), vec3(3.5, 1.13, 0.26), heat * heat);
      float ignition = (1.0 - smoothstep(0.045, 0.21, age)) * (0.35 + 0.65 * filament);
      source = mix(source, vec3(2.35, 2.85, 3.6), ignition);
      // Dense knots absorb the light from the center. Their inward faces stay hot.
      source *= mix(0.36, 1.5, smoothstep(-0.72, 0.54, -depth + mat.g - 0.45));
      col = mix(source, col, exp(-tau));
    }
  }
  return col;
}

// Intersect the small craft only inside its bounding sphere. Distances are in hull
// units throughout, including inside the individual modules' rotated frames.
void hullBox(vec3 ro, vec3 rd, vec3 light, vec3 center, vec3 halfSize, vec3 paint,
             inout float nearest, inout vec3 color) {
  vec3 inv = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), rd)) / max(abs(rd), vec3(1e-6));
  vec3 mid = (center - ro) * inv, span = halfSize * abs(inv);
  vec3 entry = mid - span, exitFace = mid + span;
  float t = max(entry.x, max(entry.y, entry.z));
  if (t <= 0.0 || t >= nearest || t > min(exitFace.x, min(exitFace.y, exitFace.z))) return;
  nearest = t;
  vec3 normal = -sign(rd) * step(vec3(t), entry);
  float lit = max(dot(normal, light), 0.0);
  float glint = pow(max(dot(reflect(-light, normal), -rd), 0.0), 12.0);
  color = paint * (vec3(0.020, 0.025, 0.033) + vec3(1.0, 0.75, 0.48) * lit)
        + vec3(0.70, 0.58, 0.38) * glint * lit;
}

vec3 spacecraft(vec3 background, vec3 ro, vec3 rd) {
  const vec3 center = vec3(1.82, 0.75, 7.8);
  vec3 offset = ro - center;
  float depth = -dot(offset, rd);
  vec3 closest = offset + rd * depth;
  if (depth <= 0.0 || dot(closest, closest) > 0.10) return background;

  vec3 axis = normalize(vec3(0.85, 0.32, -0.41));
  vec3 side = normalize(cross(vec3(0.38, -0.55, 0.74), axis));
  mat3 local = transpose(mat3(axis, side, cross(axis, side)));
  // Start just in front of the bound to retain precision at orbital distances.
  vec3 eye = local * (closest - 0.34 * rd) / 0.15;
  vec3 dir = local * rd;
  vec3 light = local * normalize(-center);
  vec3 hull = vec3(0.40, 0.37, 0.32), truss = vec3(0.16, 0.19, 0.21);
  float nearest = 1e6;
  vec3 color = background;
  hullBox(eye, dir, light, vec3(0), vec3(0.30, 0.25, 0.38), hull, nearest, color);
  hullBox(eye, dir, light, vec3(0.35, 0, 0), vec3(1.34, 0.07, 0.08), truss, nearest, color);
  hullBox(eye, dir, light, vec3(0), vec3(0.07, 0.97, 0.08), truss, nearest, color);
  hullBox(eye, dir, light, vec3(1.48, 0, 0.10), vec3(0.31, 0.18, 0.16), hull, nearest, color);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0;
    mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
    vec3 e = vec3(turn * eye.xy, eye.z), d = vec3(turn * dir.xy, dir.z);
    vec3 l = vec3(turn * light.xy, light.z);
    hullBox(e, d, l, vec3(0.95, 0, 0), vec3(0.18, 0.31, 0.19), hull, nearest, color);
    hullBox(e, d, l, vec3(0.92, 0.35, 0), vec3(0.08, 0.12, 0.09), truss, nearest, color);
  }
  return mix(background, color, smoothstep(0.0, 0.32, uCloseShot));
}

void writeScene(vec3 col, vec3 ro, vec3 rd) {
  if (uStellar.w < 1.0 && uStellar.w > 0.0) col = mix(stars(rd), col, uStellar.w);
  if (uStellar.y > 0.0) col = photosphere(col, ro, rd);
  if (uStellar.z > 0.0) col = ejecta(col, ro, rd);
  if (uCloseShot > 0.0) col = spacecraft(col, ro, rd);
  o = vec4(col * uEnc, 1.0);
}

/* ---- planets ---- */
vec3 atmOf(float ty) {
  if (ty < 0.5) return vec3(0.36, 0.62, 1.0);
  if (ty < 1.5) return vec3(1.0, 0.72, 0.42);
  if (ty < 2.5) return vec3(0.42, 0.78, 1.0);
  if (ty < 3.5) return vec3(1.0, 0.5, 0.3);
  if (ty < 4.5) return vec3(0.62, 0.86, 1.0);
  if (ty < 5.5) return vec3(0.72, 0.6, 1.0);
  return vec3(1.0, 0.78, 0.55);
}
const vec3 ringNormal = vec3(0.5345, 0.8018, 0.2673);
float ringDensity(float r, float footprint) {
  float bands = 0.64 + 0.17 * sin(r * 53.0) + 0.13 * sin(r * 127.0) * (1.0 - smoothstep(0.004, 0.032, footprint));
  float edges = smoothstep(1.36, 1.46, r) * (1.0 - smoothstep(2.41, 2.56, r));
  float division = smoothstep(0.013, 0.055, abs(r - 2.12));
  return bands * edges * division;
}
vec4 rings(vec3 ro, vec3 rd, float pixelAngle, out float t) {
  vec4 pl = uPl[5];
  vec3 oc = ro - pl.xyz;
  float tilt = dot(rd, ringNormal);
  t = 1e9;
  if (uCloseShot >= 1.0 || abs(tilt) < 0.001) return vec4(0.0);
  float hit = -dot(oc, ringNormal) / tilt;
  if (hit <= 0.0) return vec4(0.0);
  vec3 local = (oc + rd * hit) / pl.w;
  float r = length(local);
  if (r <= 1.36 || r >= 2.56) return vec4(0.0);
  t = hit;
  vec3 sun = normalize(-pl.xyz);
  float axis = dot(local, sun);
  float shadow = axis < 0.0 ? smoothstep(0.78, 1.20, length(local - sun * axis)) : 1.0;
  float density = ringDensity(r, hit * pixelAngle / pl.w);
  float alpha = 1.0 - exp(-density / max(abs(tilt), 0.18));
  alpha *= 1.0 - uCloseShot;
  vec3 ice = mix(vec3(0.32, 0.24, 0.18), vec3(0.83, 0.77, 0.67), density);
  return vec4(ice * alpha * (0.07 + 0.93 * shadow), alpha);
}

vec3 surface(vec3 n, float ty, vec4 m, vec4 towardLight, out float spec) {
  float relief = clamp(0.92 + (m.r - towardLight.r) * 4.8 + (m.g - towardLight.g) * 0.34, 0.48, 1.34);
  float height = m.r + m.g * 0.055;
  spec = 0.0;
  if (ty < 0.5) {
    float land = smoothstep(0.48, 0.505, height);
    vec3 rock = mix(vec3(0.20, 0.28, 0.21), vec3(0.64, 0.52, 0.34), m.g) * relief;
    vec3 c = mix(vec3(0.033, 0.13, 0.21), rock, land);
    vec2 cloudsUV = sphereUV(n) + vec2(uTime * 0.0007, 0.0);
    float vapour = textureLod(uWorldTex, cloudsUV, 0.0).b;
    float cloud = smoothstep(0.47, 0.65, vapour);
    c *= 1.0 - 0.36 * smoothstep(0.46, 0.65, towardLight.b);
    spec = (1.0 - land) * (1.0 - cloud);
    return mix(c, vec3(0.85, 0.88, 0.86), cloud);
  }
  if (abs(ty - 1.0) < 0.5 || abs(ty - 5.0) < 0.5) {
    bool amber = ty < 2.0;
    vec3 eye = amber ? vec3(0.82, -0.24, 0.52) : vec3(-0.72, 0.32, 0.61);
    vec3 delta = n - eye;
    float dist = length(delta * vec3(1.0, 2.7, 1.0));
    float swirl = exp(-dist * dist * 10.0);
    float jet = n.y + swirl * (delta.x * 0.6 - delta.y) + (m.r - 0.5) * 0.13;
    float belts = 0.5 + 0.5 * sin(jet * (amber ? 28.0 : 18.0) + 3.6 * m.b);
    vec3 c = amber ? mix(vec3(0.38, 0.19, 0.105), vec3(0.89, 0.79, 0.61), belts)
                   : mix(vec3(0.22, 0.24, 0.41), vec3(0.73, 0.71, 0.86), belts);
    c = mix(c, amber ? vec3(0.65, 0.29, 0.14) : vec3(0.34, 0.32, 0.55), swirl * (0.5 + 0.35 * sin(dist * 62.0 + m.b * 5.0)));
    return c * (0.65 + 0.53 * m.b + 0.17 * m.a);
  }
  if (ty < 2.5) {
    float swell = smoothstep(0.38, 0.66, m.b);
    spec = 0.68 + 0.32 * swell;
    return mix(vec3(0.027, 0.105, 0.19), vec3(0.14, 0.41, 0.44), swell)
         + vec3(0.19, 0.25, 0.24) * smoothstep(0.59, 0.75, m.a) * swell;
  }
  if (ty < 3.5) {
    float strata = smoothstep(0.18, 0.74, height + 0.045 * sin(height * 76.0));
    vec3 rock = mix(vec3(0.28, 0.115, 0.062), vec3(0.77, 0.44, 0.24), strata) * relief;
    return mix(rock, vec3(0.85, 0.84, 0.78), smoothstep(0.76, 0.86, abs(n.y) + 0.14 * height));
  }
  if (ty < 4.5) {
    float fault = smoothstep(0.82, 1.0, m.g);
    spec = mix(0.28, 0.75, fault);
    return mix(vec3(0.75, 0.86, 0.90) * (0.76 + 0.5 * m.a), vec3(0.12, 0.34, 0.43), fault) * relief;
  }
  float dune = 0.5 + 0.5 * sin(n.x * 98.0 + n.z * 22.0 + height * 56.0 + m.b * 2.0);
  return mix(vec3(0.41, 0.25, 0.14), vec3(0.83, 0.67, 0.45), height) * relief * (0.72 + 0.28 * dune);
}
vec3 shadePlanet(vec3 hp, vec3 rd, vec4 pl, vec4 pi) {
  vec3 n = normalize(hp - pl.xyz);
  vec3 L = normalize(-hp);                    // the disk is the only sun
  float ang = pi.y + uTime * 0.03;
  float cs = cos(ang), sn = sin(ang);
  vec3 tn = vec3(cs * n.x - sn * n.z, n.y, sn * n.x + cs * n.z);
  float spec;
  vec3 sunDir = vec3(cs * L.x - sn * L.z, L.y, sn * L.x + cs * L.z);
  vec4 m = textureLod(uWorldTex, sphereUV(tn), 0.0);
  vec4 towardLight = textureLod(uWorldTex, sphereUV(normalize(tn + 0.018 * sunDir)), 0.0);
  vec3 alb = lin(surface(tn, pi.x, m, towardLight, spec));
  float ndl = dot(n, L);
  vec3 lc = vec3(1.0, 0.8, 0.6) * 3.4 * pow(13.0 / length(pl.xyz), 0.6);
  if (pi.x == 5.0 && abs(dot(L, ringNormal)) > 0.001) {
    float travel = -dot(n, ringNormal) / dot(L, ringNormal);
    if (travel > 0.0) lc *= 1.0 - 0.65 * ringDensity(length(n + travel * L), 0.02);
  }
  // The extended disk still lights part of the sky when its center is below the horizon.
  float diskAngle = min(0.66, 7.5 / length(pl.xyz));
  float daylight = max(0.0, ndl + diskAngle);
  daylight = ndl > diskAngle ? ndl : daylight * daylight / (4.0 * diskAngle);
  vec3 skyFill = mix(vec3(0.019, 0.028, 0.047), vec3(0.095, 0.125, 0.15), smoothstep(-0.85, 0.12, ndl));
  vec3 c = alb * (daylight * lc + skyFill);
  vec3 hv = normalize(L - rd);
  c += lc * spec * 0.68 * pow(max(dot(n, hv), 0.0), mix(35.0, 130.0, m.a)) * smoothstep(0.0, 0.15, ndl);
  float fr = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  vec3 atm = lin(atmOf(pi.x));
  c += atm * fr * smoothstep(-0.36, 0.64, ndl) * 0.74;
  c += atm * pi.z * fr * 0.8;
  return c;
}

// The ring system is wholly outside the strong-field march. Composite straight-ray
// hits in depth order on each side of that region, including partial planet limbs.
void outerBodies(float limit, vec3 planetColor, float coverage,
                 inout float planetT, inout float haloT, vec3 halo, inout float ringT, vec4 ring,
                 inout vec3 col, inout float transmission) {
  for (int layer = 0; layer < 3; layer++) {
    float t = min(planetT, min(haloT, ringT));
    if (t >= limit || transmission < 0.001) break;
    if (t == planetT) {
      col += transmission * coverage * planetColor;
      transmission *= 1.0 - coverage;
      planetT = 1e9;
    } else if (t == haloT) {
      col += transmission * halo;
      haloT = 1e9;
    } else {
      col += transmission * ring.rgb;
      transmission *= 1.0 - ring.a;
      ringT = 1e9;
    }
  }
}

void main() {
  vec2 uv = (gl_FragCoord.xy + uJit - 0.5 * uRes) / (0.5 * uRes.y);
  vec2 suv = uv - uShift;
  vec3 rd = normalize(uFwd + (suv.x * uRight + suv.y * uUp) * uTan);
  vec3 ro = uCam;
  if (uStellar.w <= 0.0) {
    writeScene(stars(rd), ro, rd);
    return;
  }

  // planets: straight-ray hit (they orbit far enough out that the bend is negligible). Edges are
  // anti-aliased analytically: a ray within half a pixel of a limb takes that share of the planet,
  // and the rest of it carries on to whatever lies behind.
  float pixA = 2.0 * uTan / uRes.y;                 // radians per render pixel
  float tP = 1e9, cP = 0.0; vec4 pP = vec4(0.0); vec4 pI = vec4(0.0); vec3 hpP = vec3(0.0);
  float tH = 1e9; vec3 hC = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    if (uCloseShot >= 1.0) break;
    vec4 pl = uPl[i];
    vec3 oc = ro - pl.xyz;
    float b = dot(oc, rd);
    if (b >= 0.0) continue;                          // behind the camera
    vec3 perp = oc - b * rd;                         // centre to the ray's closest point
    float dd = length(perp);
    float cov = clamp((pl.w - dd) / (-b * pixA) + 0.5, 0.0, 1.0);
    if (cov > 0.0) {
      float t = -b - sqrt(max(pl.w * pl.w - dd * dd, 0.0));
      if (t > 0.0 && t < tP) {
        tP = t; cP = cov * (1.0 - uCloseShot); pP = pl; pI = uPi[i];
        hpP = dd < pl.w ? ro + rd * t : pl.xyz + perp / max(dd, 1e-5) * pl.w;
      }
    }
    if (dd > pl.w) {
      float x = (dd - pl.w) / (pl.w * 0.019);
      if (x < 7.0 && -b < tH) {
        float lit = smoothstep(-0.35, 0.6, dot(perp / max(dd, 1e-5), normalize(-pl.xyz)));
        tH = -b; hC = lin(atmOf(uPi[i].x)) * exp(-x) * lit * 0.7 * (1.0 - uCloseShot);
      }
    }
  }

  vec3 col = vec3(0.0);
  vec3 planetColor = cP > 0.0 ? shadePlanet(hpP, rd, pP, pI) : vec3(0.0);
  float ringT;
  vec4 ringLight = rings(ro, rd, pixA, ringT);
  float bImp = length(cross(ro, rd));

  // weak field: the ray never comes near the disk, so bend it analytically and skip the march
  if (bImp > 12.5) {
    float trF = 1.0;
    outerBodies(1e8, planetColor, cP, tP, tH, hC, ringT, ringLight, col, trF);
    if (trF > 0.001) {
      float s0 = dot(ro, rd);
      vec3 c0 = ro - rd * s0;
      float al = (1.0 - s0 / sqrt(s0 * s0 + bImp * bImp)) / bImp;
      vec3 bent = normalize(rd - normalize(c0) * al);
      col += trF * stars(normalize(mix(rd, bent, 0.1)));
    }
    writeScene(col, ro, rd);
    return;
  }

  // strong field. The nearly straight stretch down to r = RJ is skipped with its bend added
  // analytically; the geodesic is marched only inside RJ (r_s = 1: a = -1.5 h^2 r / |r|^5); and the
  // ray leaves the march as soon as it is outbound past RJ.
  const float RJ = 14.0;
  vec3 pos = ro, vel = rd;
  float trav = 0.0, tr0 = 1.0;
  float s0 = dot(ro, rd);
  if (dot(ro, ro) > RJ * RJ && s0 < 0.0) {
    float s1 = -sqrt(RJ * RJ - bImp * bImp);
    float jl = s1 - s0;
    outerBodies(jl, planetColor, cP, tP, tH, hC, ringT, ringLight, col, tr0);
    if (tr0 < 0.001) { writeScene(col, ro, rd); return; }
    vec3 c0 = ro - rd * s0;
    float bend = (s1 / sqrt(s1 * s1 + bImp * bImp) - s0 / sqrt(s0 * s0 + bImp * bImp)) / max(bImp, 1e-3);
    pos = ro + rd * jl;
    vel = normalize(rd - c0 / max(bImp, 1e-3) * bend);
    trav = jl;
  }
  vec3 hv = cross(pos, vel);
  float h2 = dot(hv, hv);
  float tr = tr0, glow = 0.0, rmin = 1e9;
  bool stop = false;
  for (int i = 0; i < 160; i++) {
    float r2 = dot(pos, pos);
    float r = sqrt(r2);
    rmin = min(rmin, r);
    if (r > RJ && dot(pos, vel) > 0.0) break;
    float dt = clamp(0.055 * r, 0.018, 1.2);
    float sl = dt * length(vel);
    if (trav + sl >= tH) { col += tr * hC; tH = 1e9; }
    if (trav + sl >= tP) {
      col += tr * cP * planetColor;
      tr *= 1.0 - cP; tP = 1e9;
      if (tr < 0.01) { stop = true; break; }
    }
    vec3 prev = pos;
    vel += -1.5 * h2 * pos / (r2 * r2 * r) * dt;
    pos += vel * dt;
    trav += sl;
    if (prev.y * pos.y < 0.0) {
      vec4 d = disk(mix(prev, pos, prev.y / (prev.y - pos.y)), -normalize(vel));
      col += tr * d.rgb;
      tr *= 1.0 - d.a;
    }
    float rho = length(pos.xz);
    float xw = clamp((rho - DIN) / (DOUT - DIN), 0.0, 1.0);
    float dd = abs(pos.y) + max(DIN - rho, 0.0) * 0.8 + max(rho - DOUT, 0.0) * 0.5;
    glow += tr * sl * exp(-dd * 3.6) * (1.0 - xw) * (1.0 - xw);
    if (dot(pos, pos) < 1.0 || tr < 0.01) { stop = true; break; }
  }
  if (!stop && dot(pos, pos) < 9.0) stop = true;   // still circling the photon sphere: dark
  if (!stop) {
    outerBodies(1e8, planetColor, cP, tP, tH, hC, ringT, ringLight, col, tr);
    if (tr > 0.001) {
      // the rest of the bend, analytically; full lensing near the hole, eased off further out
      // so stars stay points instead of arcs
      vec3 vn = normalize(vel);
      float s = dot(pos, vn);
      vec3 cc = pos - vn * s;
      float bb = max(length(cc), 1e-3);
      vec3 vEsc = normalize(vn - cc / bb * (1.0 - s / sqrt(s * s + bb * bb)) / bb);
      vec3 sd = normalize(mix(rd, vEsc, mix(1.0, 0.1, smoothstep(2.8, 10.0, rmin))));
      col += tr * stars(sd);
      // photon ring: placed by impact parameter, about a pixel wide at any distance, so it is a
      // clean line instead of a string of beads
      float ring = exp(-pow((bImp - 2.63) / max(length(ro) * pixA * 1.2, 0.006), 2.0));
      col += tr * vec3(1.0, 0.72, 0.45) * 0.3 * ring;
    }
  }
  col += glow * vec3(1.0, 0.48, 0.18) * 0.027;
  writeScene(col, ro, rd);
}
`;

export const ACCUM = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform vec4 uC;          // current frame: used fraction, last valid uv
uniform vec4 uP;          // history: the same, for the size it was drawn at
uniform float uHist;
uniform float uClamp;
uniform float uAspect;
// the camera now (0) and last frame (1): right, up, forward, and (shift.x, shift.y, tan)
uniform vec3 uR0; uniform vec3 uU0; uniform vec3 uF0; uniform vec3 uS0;
uniform vec3 uR1; uniform vec3 uU1; uniform vec3 uF1; uniform vec3 uS1;
vec3 cur(vec2 off) { return texture(uCur, min(v * uC.xy + off * uTexel, uC.zw)).rgb; }
void main() {
  // the neighbourhood's spread bounds how far history may stray (variance clipping)
  vec3 c = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), mn = vec3(1e9), mx = vec3(-1e9);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec3 s = cur(vec2(float(x), float(y)));
      if (x == 0 && y == 0) c = s;
      m1 += s; m2 += s * s; mn = min(mn, s); mx = max(mx, s);
    }
  }
  m1 /= 9.0;
  vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
  vec3 lo = max(mn, m1 - 1.25 * sd), hi = min(mx, m1 + 1.25 * sd);
  // reproject: where was this pixel's direction on last frame's screen?
  vec2 sv = (v - 0.5) * vec2(2.0 * uAspect, 2.0) - uS0.xy;
  vec3 d = normalize(uF0 + (sv.x * uR0 + sv.y * uU0) * uS0.z);
  float z = dot(d, uF1);
  vec2 pv = vec2(dot(d, uR1), dot(d, uU1)) / (max(z, 1e-4) * uS1.z) + uS1.xy;
  vec2 vp = pv / vec2(2.0 * uAspect, 2.0) + 0.5;
  float ok = (z > 0.0 && vp.x >= 0.0 && vp.y >= 0.0 && vp.x <= 1.0 && vp.y <= 1.0) ? 1.0 : 0.0;
  vec3 p = texture(uPrev, min(vp * uP.xy, uP.zw)).rgb;
  p = mix(p, clamp(p, lo, hi), uClamp);
  o = vec4(mix(c, p, uHist * ok), 1.0);
}
`;

export const DOWN = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform vec4 uS;
uniform float uFirst;
uniform float uEnc;
vec3 s(vec2 off) { return texture(uSrc, min(v * uS.xy + off * uTexel, uS.zw)).rgb; }
void main() {
  vec3 A = s(vec2(-2,-2)), B = s(vec2(0,-2)), C = s(vec2(2,-2));
  vec3 D = s(vec2(-1,-1)), E = s(vec2(1,-1));
  vec3 F = s(vec2(-2,0)), G = s(vec2(0,0)), H = s(vec2(2,0));
  vec3 I = s(vec2(-1,1)), J = s(vec2(1,1));
  vec3 K = s(vec2(-2,2)), L = s(vec2(0,2)), M = s(vec2(2,2));
  vec3 c = (D + E + I + J) * 0.125 + (A + B + G + F) * 0.03125 + (B + C + H + G) * 0.03125 + (F + G + L + K) * 0.03125 + (G + H + M + L) * 0.03125;
  if (uFirst > 0.5) {               // soft-knee threshold, in decoded light
    vec3 d = min(c / uEnc, vec3(40.0));
    float br = max(d.r, max(d.g, d.b));
    const float th = 0.85, kn = 0.55;
    float soft = clamp(br - th + kn, 0.0, 2.0 * kn);
    soft = soft * soft / (4.0 * kn + 1e-4);
    c = d * (max(soft, br - th) / max(br, 1e-4)) * uEnc;
  }
  o = vec4(c, 1.0);
}
`;

export const UP = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform vec4 uS;
vec3 s(vec2 off) { return texture(uSrc, min(v * uS.xy + off * uTexel * 1.2, uS.zw)).rgb; }
void main() {
  vec3 c = s(vec2(-1,-1)) + 2.0 * s(vec2(0,-1)) + s(vec2(1,-1))
         + 2.0 * s(vec2(-1,0)) + 4.0 * s(vec2(0,0)) + 2.0 * s(vec2(1,0))
         + s(vec2(-1,1)) + 2.0 * s(vec2(0,1)) + s(vec2(1,1));
  o = vec4(c / 16.0, 1.0);
}
`;

export const STREAK = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform vec4 uS;
uniform float uStep;
uniform float uFirst;
uniform float uEnc;
void main() {
  vec3 c = vec3(0.0); float ws = 0.0;
  for (int i = -8; i <= 8; i++) {
    float fi = float(i);
    float w = exp(-fi * fi / 28.0);
    vec3 s = texture(uSrc, min(v * uS.xy + vec2(fi * uStep * uTexel.x, 0.0), uS.zw)).rgb;
    if (uFirst > 0.5) s = max(s / uEnc - 1.4, 0.0) * uEnc;
    c += s * w; ws += w;
  }
  o = vec4(c / ws, 1.0);
}
`;

export const FINAL = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uStreak;
uniform vec4 uSF;
uniform vec2 uSize;       // allocated size of the scene texture
uniform float uUp;        // 1 when the scene is upscaled enough to want the bicubic filter
uniform vec4 uBF;
uniform vec4 uKF;
uniform vec2 uRes;
uniform float uExposure;
uniform float uBloomK;
uniform float uStreakK;
uniform float uTime;
uniform float uFade;
uniform float uGrain;
uniform float uEnc;
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 at(sampler2D t, vec4 f, vec2 uv) { return texture(t, min(uv * f.xy, f.zw)).rgb; }
// Catmull-Rom in five bilinear taps, clamped to the four nearest texels so bright light cannot ring
vec3 sceneCR(vec2 uv) {
  vec2 sp = uv * uSize;
  vec2 t1 = floor(sp - 0.5) + 0.5;
  vec2 f = sp - t1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = min((t1 - 1.0) / uSize, uSF.zw), p3 = min((t1 + 2.0) / uSize, uSF.zw), p12 = min((t1 + w2 / w12) / uSize, uSF.zw);
  vec3 r = texture(uScene, vec2(p12.x, p0.y)).rgb * (w12.x * w0.y) + texture(uScene, vec2(p0.x, p12.y)).rgb * (w0.x * w12.y)
         + texture(uScene, p12).rgb * (w12.x * w12.y) + texture(uScene, vec2(p3.x, p12.y)).rgb * (w3.x * w12.y)
         + texture(uScene, vec2(p12.x, p3.y)).rgb * (w12.x * w3.y);
  r /= w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  ivec2 i0 = ivec2(t1 - 0.5), lim = ivec2(uSF.zw * uSize);
  vec3 a = texelFetch(uScene, min(i0, lim), 0).rgb, b = texelFetch(uScene, min(i0 + ivec2(1, 0), lim), 0).rgb;
  vec3 c = texelFetch(uScene, min(i0 + ivec2(0, 1), lim), 0).rgb, d = texelFetch(uScene, min(i0 + ivec2(1, 1), lim), 0).rgb;
  return clamp(r, min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
}
void main() {
  vec2 dc = v - 0.5;
  vec3 c = uUp > 0.5 ? sceneCR(v * uSF.xy) : at(uScene, uSF, v);
  vec2 ca = dc * dot(dc, dc) * 0.005;                       // lens fringing, only where it shows
  if (length(ca * uRes) > 0.35) { c.r = at(uScene, uSF, v - ca).r; c.b = at(uScene, uSF, v + ca).b; }
  c += at(uBloom, uBF, v) * uBloomK;
  c += at(uStreak, uKF, v) * vec3(0.5, 0.68, 1.0) * uStreakK;
  c = c / uEnc * uExposure;
  vec2 vq = dc * vec2(uRes.x / uRes.y, 1.0);
  c *= 1.0 / pow(1.0 + dot(vq, vq) * 0.36, 2.0);            // natural (cos^4-like) falloff
  c = aces(c);
  c = pow(c, vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, c * vec3(0.93, 0.99, 1.07), (1.0 - l) * 0.35); // cool the shadows a touch
  float g = h12(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(37.0, 17.0)) - 0.5;
  c += g * uGrain * (0.45 + 0.55 * sqrt(l));                // 24 fps grain, stronger in the mids
  c *= uFade;
  c += (h12(gl_FragCoord.xy * 1.7 + fract(uTime) * 91.0) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}
`;
