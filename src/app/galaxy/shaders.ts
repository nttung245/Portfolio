// GLSL for the galaxy (WebGL 2, linear HDR). The pipeline, in order:
//   SCENE   ray-marched Schwarzschild geodesics: the lensed disk, the planets, the lensed sky
//   ACCUM   temporal accumulation with sub-pixel jitter (anti-aliasing, a little shutter blur in flight)
//   DOWN/UP bloom: 13-tap downsample, tent upsample
//   STREAK  a faint anamorphic streak from the brightest light
//   FINAL   lens fringing, ACES filmic curve, vignette, 24 fps grain
// BAKE_DISK and BAKE_SKY run once at start. "//#include noise" is replaced with NOISE.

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
  vec3 q = vec3(cos(a) * 1.5, sin(a) * 1.5, r * 1.5);
  vec3 q2 = vec3(cos(a) * 2.2, sin(a) * 2.2, r * 5.0);
  o = vec4(fbm4(q), vnoise(q2), fbm4(q + vec3(11.3, 7.9, 3.1)), vnoise(q2 + vec3(5.7, 2.3, 9.1)));
}
`;

export const BAKE_SKY = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
//#include noise
void main() {
  float lon = (v.x - 0.5) * 6.2831853, lat = (v.y - 0.5) * 3.14159265;
  vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  float gal = exp(-pow(dot(d, normalize(vec3(0.25, 1.0, -0.35))), 2.0) * 10.0);
  float neb = fbm4(d * 3.5 + 2.0);
  float dust = fbm4(d * 8.0 + 5.0);
  vec3 c = vec3(0.012, 0.013, 0.019) * gal * smoothstep(0.3, 0.85, neb) * (1.0 - 0.75 * smoothstep(0.45, 0.7, dust)) * 1.6;
  o = vec4(c * 20.0, 1.0);
}
`;

export const SCENE = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes;
uniform vec2 uJit;
uniform float uTime;
uniform float uInfallTime;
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
uniform float uPx;     // render pixels per screen (CSS) pixel

const float DIN = 2.6;    // disk inner edge (Schwarzschild radii)
const float DOUT = 9.5;   // disk outer edge
const float DUST_IN = 1.05;  // just above the event horizon
const float DUST_OUT = 12.0; // inside the strong-field ray march
const float TAU = 6.2831853;

//#include noise
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

// Trace the gas back to where it entered the flow. Both speeds rise toward the hole:
// the inward speed is proportional to 1/r and the angular speed to 1/r^1.5.
vec3 infallingDust(float r, float angle) {
  float age = (DUST_OUT * DUST_OUT - r * r) / 24.0;
  float sourceTime = uInfallTime - age;
  float sourceAngle = angle - 0.32 * (sqrt(DUST_OUT) - sqrt(r));

  vec2 uv = vec2(sourceAngle - sourceTime * 0.13,
                 0.5 + 0.35 * sin(TAU * sourceAngle + sourceTime * 0.41));
  vec4 dust = textureLod(uDiskTex, uv, 0.0);
  float phase = TAU * (5.0 * sourceAngle + 0.23 * dust.r);
  float filament = 1.0 - smoothstep(0.04, 0.48, abs(sin(phase * 0.5)));
  float pulse = 0.5 + 0.5 * cos(TAU * (0.86 * sourceTime + 7.0 * sourceAngle) + 5.0 * dust.b);
  float knots = pulse * pulse * pulse * (0.45 + 0.85 * dust.g);

  float edge = smoothstep(DUST_IN, 1.9, r) * (1.0 - smoothstep(DOUT, DUST_OUT, r));
  float heat = 1.0 - smoothstep(2.3, 10.5, r);
  float plunge = mix(0.45, 1.0, smoothstep(1.6, DIN, r));
  vec3 ember = mix(vec3(1.0, 0.25, 0.065), vec3(1.0, 0.68, 0.37), heat);
  return ember * (edge * plunge * filament * (0.1 + 1.5 * knots) * (0.65 + heat));
}

/* ---- accretion disk ----
   Turbulence (baked into uDiskTex: angle x radius, two independent layers) advected at Keplerian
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
  const float P = 7.0;
  float ph = uTime / P;
  float t1 = fract(ph), t2 = fract(ph + 0.5);
  float wA = 1.0 - abs(2.0 * t1 - 1.0), wB = 1.0 - wA;
  float vv = (r - 2.3) / 7.5;
  vec4 A = textureLod(uDiskTex, vec2(u + h13(vec3(floor(ph), 1.0, 7.0)) - w * (t1 - 0.5) * P, vv), 0.0);
  vec4 B = textureLod(uDiskTex, vec2(u + h13(vec3(floor(ph + 0.5), 3.0, 9.0)) - w * (t2 - 0.5) * P, vv), 0.0);
  float nA = A.r + (A.g - 0.5) * 0.28, nB = B.b + (B.a - 0.5) * 0.28;
  float n = 0.47 + ((nA - 0.47) * wA + (nB - 0.47) * wB) / sqrt(wA * wA + wB * wB);
  float rings = 0.88 + 0.12 * sin(r * 10.0 + n * 4.0);
  float dens = clamp(0.58 + (n - 0.47) * 1.8, 0.0, 1.35) * rings;
  float inner = smoothstep(0.0, 0.04, x);
  float outer = 1.0 - smoothstep(0.28, 1.0, x);
  float prof = pow(1.0 - x, 2.2);
  vec3 vdir = vec3(-p.z, 0.0, p.x) / r;
  float beta = 0.3 * sqrt(0.5 / (r - 1.0));
  float dop = 1.0 / (sqrt(1.0 - beta * beta) * (1.0 - beta * dot(vdir, toEye)));
  float boost = dop * dop * dop * sqrt(1.0 - 1.0 / r);
  float I = (0.1 + 4.0 * prof) * inner * outer * dens * boost;
  vec3 c = mix(vec3(1.0, 0.8, 0.58), vec3(1.0, 0.46, 0.17), smoothstep(0.0, 0.42, x));
  c = mix(c, vec3(0.55, 0.15, 0.04), smoothstep(0.38, 1.0, x));
  c = mix(c, c * vec3(0.84, 0.93, 1.14), clamp((dop - 1.0) * 2.0, 0.0, 0.6));
  c = mix(c, c * vec3(1.1, 0.76, 0.56), clamp((1.0 - dop) * 2.2, 0.0, 0.6));
  float al = clamp(inner * outer * (0.3 + 0.7 * dens) * (0.55 + 0.6 * prof), 0.0, 0.97);
  return vec4(c * I + dust, al);
}

/* ---- sky: stars on a cube map (round points at any angle) and a faint galactic band ---- */
vec3 stars(vec3 d) {
  vec3 c = vec3(0.0);
  vec3 gN = normalize(vec3(0.25, 1.0, -0.35));
  float gal = exp(-pow(dot(d, gN), 2.0) * 10.0);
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
    if (h > thr) {
      vec2 o2 = vec2(h13(vec3(id, face + 11.0)), h13(vec3(id, face + 23.0))) - 0.5;
      vec2 f = q - id - 0.5 - o2 * 0.4;
      float s = sR / (pxr / (sc * stretch));
      float b = exp(-dot(f, f) / (s * s));
      float m = pow((h - thr) / (1.0 - thr), 2.6);
      vec3 sc2 = mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.8, 0.6), h13(vec3(id, face + 31.0)));
      c += sc2 * b * norm * (0.01 + 2.4 * m) * (0.92 + 0.08 * sin(uTime * 1.9 + h * 90.0));
    }
  }
  c += textureLod(uSkyTex, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5), 0.0).rgb * 0.05;
  return c;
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
  float halo = exp(-max(impact - radius, 0.0) * 3.5 / radius);
  col += vec3(1.0, 0.23, 0.055) * light * halo * 0.11;
  if (coverage <= 0.0) return col;

  float nearHit = closest - sqrt(max(radius * radius - impact * impact, 0.0));
  vec3 n = normalize(ro + rd * nearHit);
  float angle = uTime * 0.18;
  vec3 p = vec3(cos(angle) * n.x + sin(angle) * n.z, n.y, -sin(angle) * n.x + cos(angle) * n.z);
  vec3 flow = p * 6.0 + vec3(uTime * 0.17, 0.0, -uTime * 0.09);
  float granules = fbm4(flow + vec3(vnoise(p * 14.0)) * 0.7);
  float cells = vnoise(p * 46.0 + granules * 1.6);
  float hot = smoothstep(0.27, 0.77, granules * 0.75 + cells * 0.25);
  float limb = 0.26 + 0.74 * pow(max(0.0, dot(-rd, n)), 0.48);
  float heat = light * (0.36 + hot * 1.12) * limb;
  vec3 surfaceLight = mix(vec3(0.83, 0.08, 0.018), vec3(1.74, 0.94, 0.45), hot) * heat;
  return mix(col, surfaceLight, coverage);
}

vec3 ejecta(vec3 col, vec3 ro, vec3 rd) {
  float age = uStellar.z;
  if (age <= 0.0 || age >= 1.0) return col;

  // A thick, slightly elongated shell. The chord through the near side sets optical depth,
  // so the thinner-looking filaments at its edge can glow without a screen-wide flash.
  vec3 shape = vec3(1.0, 1.19, 0.92);
  vec3 origin = (ro - vec3(0.55, 0.4, -0.45) * age) * shape;
  vec3 ray = normalize(rd * shape);
  float closest = -dot(origin, ray);
  float impact = length(origin + closest * ray);
  float outer = 3.5 + 24.0 * age;
  if (impact >= outer) return col;
  float inner = outer - (0.58 + 6.2 * age);
  float outerChord = sqrt(outer * outer - impact * impact);
  float innerChord = sqrt(max(inner * inner - impact * impact, 0.0));
  float nearStart = max(0.0, closest - outerChord);
  float nearEnd = closest - innerChord;
  float path = nearEnd - nearStart;
  if (path <= 0.0) return col;

  vec3 p = origin + ray * (nearStart + path * 0.42);
  vec3 dir = normalize(p);
  float large = fbm4(dir * 4.0 + vec3(4.0, 0.8, 1.3));
  float fine = fbm4(dir * 15.0 + large * 2.0 + vec3(0.0, age * 1.5, 0.0));
  float clumps = smoothstep(0.32, 0.67, large * 0.62 + fine * 0.38);
  float density = (0.10 + 1.35 * clumps) / (1.0 + 22.0 * age * age);
  float envelope = smoothstep(0.0, 0.09, age) * (1.0 - smoothstep(0.59, 1.0, age));
  float opacity = (1.0 - exp(-path * density)) * envelope;
  float flash = 1.0 - smoothstep(0.09, 0.52, age);
  vec3 gas = mix(vec3(0.28, 0.038, 0.013), vec3(1.14, 0.45, 0.18), flash);
  gas *= 0.3 + 0.95 * fine + 0.72 * clumps;
  return mix(col, gas, opacity);
}

void writeScene(vec3 col, vec3 ro, vec3 rd) {
  if (uStellar.w < 1.0 && uStellar.w > 0.0) col = mix(stars(rd), col, uStellar.w);
  if (uStellar.y > 0.0) col = photosphere(col, ro, rd);
  if (uStellar.z > 0.0) col = ejecta(col, ro, rd);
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
vec3 surface(vec3 n, float ty, out float spec) {
  spec = 0.0;
  if (ty < 0.5) {            // Profile: a dusty blue home world
    float h = fbm5(n * 2.3 + 4.0);
    float land = smoothstep(0.5, 0.535, h);
    vec3 c = mix(vec3(0.02, 0.07, 0.16), vec3(0.38, 0.33, 0.25) * (0.75 + 0.5 * vnoise(n * 14.0)), land);
    float cl = smoothstep(0.48, 0.78, fbm5(n * 3.2 + vec3(uTime * 0.012, 0.0, 0.0)));
    c = mix(c, vec3(0.86, 0.86, 0.84), cl * 0.9);
    spec = (1.0 - land) * (1.0 - cl);
    return c;
  }
  if (ty < 1.5) {            // Objective: amber gas giant
    float t = n.y * 6.0 + fbm5(n * vec3(2.0, 5.0, 2.0)) * 2.6;
    vec3 c = mix(vec3(0.5, 0.3, 0.16), vec3(0.86, 0.7, 0.5), 0.5 + 0.5 * sin(t * 3.1));
    return c * (0.78 + 0.32 * fbm5(n * vec3(3.0, 16.0, 3.0)));
  }
  if (ty < 2.5) {            // Experience: water world
    float w = sin(n.y * 70.0 + fbm5(n * 4.0) * 9.0) * 0.5 + 0.5;
    spec = 1.0;
    return mix(vec3(0.05, 0.17, 0.24), vec3(0.1, 0.3, 0.38), w * 0.6 + 0.4 * fbm5(n * 6.0));
  }
  if (ty < 3.5) {            // Playground: rust world
    float h = fbm5(n * 3.0 + 9.0);
    vec3 c = mix(vec3(0.34, 0.11, 0.05), vec3(0.72, 0.36, 0.18), h);
    c *= 0.8 + 0.35 * vnoise(n * 20.0);
    return mix(c, vec3(0.9, 0.87, 0.84), smoothstep(0.8, 0.86, abs(n.y) + h * 0.08));
  }
  if (ty < 4.5) {            // Skills: ice world
    float h = fbm5(n * 3.6 + 2.0);
    vec3 c = vec3(0.74, 0.82, 0.9) * (0.78 + 0.3 * h);
    float cr = 1.0 - smoothstep(0.0, 0.025, abs(fbm5(n * 5.0 + 7.0) - 0.48));
    spec = 0.35;
    return mix(c, vec3(0.2, 0.36, 0.52), cr * 0.75);
  }
  if (ty < 5.5) {            // Education: violet giant
    float t = n.y * 5.0 + fbm5(n * vec3(2.0, 4.0, 2.0)) * 2.0;
    vec3 c = mix(vec3(0.36, 0.32, 0.5), vec3(0.78, 0.74, 0.88), 0.5 + 0.5 * sin(t * 2.6));
    return c * (0.82 + 0.25 * fbm5(n * vec3(3.0, 14.0, 3.0)));
  }
  float h = fbm5(n * 2.6 + 5.0);  // Contact: desert world
  float rid = abs(sin(n.x * 26.0 + n.z * 9.0 + h * 12.0));
  return mix(vec3(0.5, 0.34, 0.2), vec3(0.84, 0.66, 0.44), h) * (0.82 + 0.18 * rid);
}
vec3 shadePlanet(vec3 hp, vec3 rd, vec4 pl, vec4 pi) {
  vec3 n = normalize(hp - pl.xyz);
  vec3 L = normalize(-hp);                    // the disk is the only sun
  float ang = pi.y + uTime * 0.03;
  float cs = cos(ang), sn = sin(ang);
  vec3 tn = vec3(cs * n.x - sn * n.z, n.y, sn * n.x + cs * n.z);
  float spec;
  vec3 alb = lin(surface(tn, pi.x, spec));
  float ndl = dot(n, L);
  vec3 lc = vec3(1.0, 0.8, 0.6) * 3.4 * pow(13.0 / length(pl.xyz), 0.6);
  vec3 c = alb * (smoothstep(-0.06, 1.0, ndl) * lc + vec3(0.0012, 0.0018, 0.0032));
  vec3 hv = normalize(L - rd);
  c += lc * spec * 0.28 * pow(max(dot(n, hv), 0.0), 60.0) * smoothstep(0.0, 0.15, ndl);
  float fr = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  vec3 atm = lin(atmOf(pi.x));
  c += atm * fr * smoothstep(-0.3, 0.7, ndl) * 1.3;
  c += atm * pi.z * fr * 0.8;
  return c;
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
        tP = t; cP = cov; pP = pl; pI = uPi[i];
        hpP = dd < pl.w ? ro + rd * t : pl.xyz + perp / max(dd, 1e-5) * pl.w;
      }
    }
    if (dd > pl.w) {
      float x = (dd - pl.w) / (pl.w * 0.045);
      if (x < 7.0 && -b < tH) {
        float lit = smoothstep(-0.35, 0.6, dot(perp / max(dd, 1e-5), normalize(-pl.xyz)));
        tH = -b; hC = lin(atmOf(uPi[i].x)) * exp(-x) * lit * 0.7;
      }
    }
  }

  vec3 col = vec3(0.0);
  float bImp = length(cross(ro, rd));

  // weak field: the ray never comes near the disk, so bend it analytically and skip the march
  if (bImp > 12.5) {
    float trF = 1.0;
    if (tH < tP) col += hC;
    if (tP < 1e8) { col += cP * shadePlanet(hpP, rd, pP, pI); trF = 1.0 - cP; }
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
    if (tH < jl) { col += hC; tH = 1e9; }
    if (tP < jl) {
      col += cP * shadePlanet(hpP, rd, pP, pI);
      if (cP > 0.999) { writeScene(col, ro, rd); return; }
      tr0 = 1.0 - cP; tP = 1e9;
    }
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
      col += tr * cP * shadePlanet(hpP, rd, pP, pI);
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
    glow += tr * sl * exp(-dd * 2.4) * (1.0 - xw) * (1.0 - xw);
    if (dot(pos, pos) < 1.0 || tr < 0.01) { stop = true; break; }
  }
  if (!stop && dot(pos, pos) < 9.0) stop = true;   // still circling the photon sphere: dark
  if (!stop) {
    if (tH < 1e8) col += tr * hC;
    if (tP < 1e8) { col += tr * cP * shadePlanet(hpP, rd, pP, pI); tr *= 1.0 - cP; }   // behind the hole, unlensed
    if (tr > 0.001) {
      // the rest of the bend, analytically; full lensing near the hole, eased off further out
      // so stars stay points instead of arcs
      vec3 vn = normalize(vel);
      float s = dot(pos, vn);
      vec3 cc = pos - vn * s;
      float bb = max(length(cc), 1e-3);
      vec3 vEsc = normalize(vn - cc / bb * (1.0 - s / sqrt(s * s + bb * bb)) / bb);
      vec3 sd = normalize(mix(rd, vEsc, mix(0.1, 1.0, smoothstep(10.0, 2.8, rmin))));
      col += tr * stars(sd);
      // photon ring: placed by impact parameter, about a pixel wide at any distance, so it is a
      // clean line instead of a string of beads
      float ring = exp(-pow((bImp - 2.63) / max(length(ro) * pixA * 1.2, 0.006), 2.0));
      col += tr * vec3(1.0, 0.72, 0.45) * 0.3 * ring;
    }
  }
  col += glow * vec3(1.0, 0.48, 0.18) * 0.09;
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
