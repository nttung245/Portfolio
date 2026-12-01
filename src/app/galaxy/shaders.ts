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

//#include noise
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

/* ---- accretion disk ----
   Turbulence (baked into uDiskTex: angle x radius, two independent layers) advected at Keplerian
   speed. Each layer is sheared for one period, then re-seeded with a random turn, and the two
   cross-fade, so the flow never smears into fine stripes. Doppler beaming is kept mild, as the film
   did, plus gravitational redshift. */
vec4 disk(vec3 p, vec3 toEye) {
  float r = length(p.xz);
  float x = (r - DIN) / (DOUT - DIN);
  if (x < 0.0 || x > 1.0) return vec4(0.0);
  float w = 0.62 * pow(DIN / r, 1.5) / 6.2831853;   // turns per second
  const float P = 7.0;
  float ph = uTime / P;
  float t1 = fract(ph), t2 = fract(ph + 0.5);
  float wA = 1.0 - abs(2.0 * t1 - 1.0), wB = 1.0 - wA;
  float u = atan(p.z, p.x) / 6.2831853, vv = (r - 2.3) / 7.5;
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
  return vec4(c * I, al);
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

  // planets: straight-ray hit (they orbit far enough out that the bend is negligible)
  float tP = 1e9; vec4 pP = vec4(0.0); vec4 pI = vec4(0.0);
  float tH = 1e9; vec3 hC = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    vec4 pl = uPl[i];
    vec3 oc = ro - pl.xyz;
    float b = dot(oc, rd);
    float cc = dot(oc, oc) - pl.w * pl.w;
    float disc = b * b - cc;
    if (disc > 0.0) {
      float t = -b - sqrt(disc);
      if (t > 0.0 && t < tP) { tP = t; pP = pl; pI = uPi[i]; }
    } else if (b < 0.0) {
      float dd = sqrt(max(dot(oc, oc) - b * b, 0.0));
      float x = (dd - pl.w) / (pl.w * 0.045);
      if (x < 7.0 && -b < tH) {
        vec3 nh = normalize(oc - b * rd);
        float lit = smoothstep(-0.35, 0.6, dot(nh, normalize(-pl.xyz)));
        tH = -b; hC = lin(atmOf(uPi[i].x)) * exp(-x) * lit * 0.7;
      }
    }
  }

  vec3 col = vec3(0.0);
  float bImp = length(cross(ro, rd));

  // weak field: the ray never comes near the disk, so bend it analytically and skip the march
  if (bImp > 12.5) {
    if (tH < tP) col += hC;
    if (tP < 1e8) { o = vec4((col + shadePlanet(ro + rd * tP, rd, pP, pI)) * uEnc, 1.0); return; }
    float s0 = dot(ro, rd);
    vec3 c0 = ro - rd * s0;
    float al = (1.0 - s0 / sqrt(s0 * s0 + bImp * bImp)) / bImp;
    vec3 bent = normalize(rd - normalize(c0) * al);
    col += stars(normalize(mix(rd, bent, 0.1)));
    o = vec4(col * uEnc, 1.0);
    return;
  }

  // strong field. The nearly straight stretch down to r = RJ is skipped with its bend added
  // analytically; the geodesic is marched only inside RJ (r_s = 1: a = -1.5 h^2 r / |r|^5); and the
  // ray leaves the march as soon as it is outbound past RJ.
  const float RJ = 14.0;
  vec3 pos = ro, vel = rd;
  float trav = 0.0;
  float s0 = dot(ro, rd);
  if (dot(ro, ro) > RJ * RJ && s0 < 0.0) {
    float s1 = -sqrt(RJ * RJ - bImp * bImp);
    float jl = s1 - s0;
    if (tH < jl) { col += hC; tH = 1e9; }
    if (tP < jl) { o = vec4((col + shadePlanet(ro + rd * tP, rd, pP, pI)) * uEnc, 1.0); return; }
    vec3 c0 = ro - rd * s0;
    float bend = (s1 / sqrt(s1 * s1 + bImp * bImp) - s0 / sqrt(s0 * s0 + bImp * bImp)) / max(bImp, 1e-3);
    pos = ro + rd * jl;
    vel = normalize(rd - c0 / max(bImp, 1e-3) * bend);
    trav = jl;
  }
  vec3 hv = cross(pos, vel);
  float h2 = dot(hv, hv);
  float tr = 1.0, glow = 0.0, rmin = 1e9;
  bool stop = false;
  for (int i = 0; i < 160; i++) {
    float r2 = dot(pos, pos);
    float r = sqrt(r2);
    rmin = min(rmin, r);
    if (r > RJ && dot(pos, vel) > 0.0) break;
    float dt = clamp(0.055 * r, 0.018, 1.2);
    float sl = dt * length(vel);
    if (trav + sl >= tH) { col += tr * hC; tH = 1e9; }
    if (trav + sl >= tP) { col += tr * shadePlanet(ro + rd * tP, rd, pP, pI); stop = true; break; }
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
    if (tP < 1e8) col += tr * shadePlanet(ro + rd * tP, rd, pP, pI);   // behind the hole, drawn unlensed
    else {
      // the rest of the bend, analytically; full lensing near the hole, eased off further out
      // so stars stay points instead of arcs
      vec3 vn = normalize(vel);
      float s = dot(pos, vn);
      vec3 cc = pos - vn * s;
      float bb = max(length(cc), 1e-3);
      vec3 vEsc = normalize(vn - cc / bb * (1.0 - s / sqrt(s * s + bb * bb)) / bb);
      vec3 sd = normalize(mix(rd, vEsc, mix(0.1, 1.0, smoothstep(10.0, 2.8, rmin))));
      col += tr * stars(sd);
      col += tr * vec3(1.0, 0.72, 0.45) * 0.35 * exp(-abs(rmin - 1.5) * 14.0);   // photon ring
    }
  }
  col += glow * vec3(1.0, 0.48, 0.18) * 0.09;
  o = vec4(col * uEnc, 1.0);
}
`;

export const ACCUM = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform vec4 uC;
uniform vec4 uP;
uniform float uHist;
uniform float uClamp;
vec3 cur(vec2 off) { return texture(uCur, min(v * uC.xy + off * uTexel, uC.zw)).rgb; }
void main() {
  vec3 c = cur(vec2(0.0));
  vec3 a = cur(vec2(1.0, 0.0)), b = cur(vec2(-1.0, 0.0)), d = cur(vec2(0.0, 1.0)), e = cur(vec2(0.0, -1.0));
  vec3 mn = min(c, min(min(a, b), min(d, e))), mx = max(c, max(max(a, b), max(d, e)));
  vec3 p = texture(uPrev, min(v * uP.xy, uP.zw)).rgb;   // same screen point, whatever size it was drawn at
  p = mix(p, clamp(p, mn, mx), uClamp);
  o = vec4(mix(c, p, uHist), 1.0);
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
void main() {
  vec2 dc = v - 0.5;
  vec2 ca = dc * dot(dc, dc) * 0.005;                       // lens fringing toward the edges
  vec3 c = vec3(at(uScene, uSF, v - ca).r, at(uScene, uSF, v).g, at(uScene, uSF, v + ca).b);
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
