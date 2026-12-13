import {
  DEFLECTOR_FLOATS,
  FX_FLOATS,
  INSTANCE_FLOATS,
  ModelRange,
  RendererBackend,
} from './wasmBridge';
import {
  buildDeflectorSphereVertices,
  TextureKey,
  TextureStreamer,
} from './textureLoader';

const FULL_VS = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
}
`;

const SHADOW_VS = `#version 300 es
layout(location = 0) in vec3 p;
layout(location = 4) in vec4 m0;
layout(location = 5) in vec4 m1;
layout(location = 6) in vec4 m2;
layout(location = 7) in vec4 m3;
uniform mat4 vp;
void main() {
  mat4 model = mat4(m0, m1, m2, m3);
  gl_Position = vp * model * vec4(p, 1.0);
}
`;

const SHADOW_FS = `#version 300 es
precision mediump float;
void main() {}
`;

const HULL_VS = `#version 300 es
layout(location = 0) in vec3 p;
layout(location = 1) in vec3 n;
layout(location = 2) in vec3 c;
layout(location = 3) in float surface;
layout(location = 4) in vec4 m0;
layout(location = 5) in vec4 m1;
layout(location = 6) in vec4 m2;
layout(location = 7) in vec4 m3;
layout(location = 8) in vec4 mark;

uniform mat4 vp;

out vec3 pos;
out vec3 normal;
out vec3 base;
out vec4 objectPt;
out vec3 objectN;
out vec2 tile;
flat out float kind;
flat out vec4 flags;

void main() {
  mat4 model = mat4(m0, m1, m2, m3);
  pos = (model * vec4(p, 1.0)).xyz;
  normal = normalize(mat3(model) * n);
  vec3 a = abs(n);
  objectPt = vec4(p, n.y);
  objectN = n;
  tile = (a.y >= a.x && a.y >= a.z ? p.xz : (a.x > a.z ? p.zy : p.xy))
       * (mark.y >= 16.0 ? 0.0063 : (mark.y >= 10.0 ? 0.048 : mark.y));
  base = c;
  kind = surface;
  flags = mark;
  gl_Position = vp * vec4(pos, 1.0);
}
`;

const HULL_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

in vec3 pos;
in vec3 normal;
in vec3 base;
in vec4 objectPt;
in vec3 objectN;
in vec2 tile;
flat in float kind;
flat in vec4 flags;

out vec4 color;

uniform vec3 eye, sun, tint, keyCol, fillCol, sphere;
uniform sampler2D plates, field, paintMask, terrain, spaceMap;
uniform sampler2DShadow depth1, depth2;
uniform mat4 shadow1, shadow2;
uniform vec4 lamps[8], flare[8];
uniform int lightCount, zone;
uniform float t;

vec2 pano(vec3 v) {
  return vec2(atan(v.z, v.x) / 6.2831853 + 0.5, acos(clamp(v.y, -1.0, 1.0)) / 3.14159265);
}

vec3 reflectSky(vec3 ray, vec3 dir) {
  vec3 stars = textureLod(spaceMap, pano(ray), 1.8).rgb;
  float plane = dot(ray, sphere);
  vec3 tang = plane * ray - sphere;
  float disc = length(tang);
  float h = sqrt(max(0.0, 1.0 - disc * disc));
  vec3 n = normalize(tang - ray * h);
  vec3 ground = textureLod(terrain, pano(n) + vec2(0.35, 0.0), 3.45).rgb;
  float s = max(0.0, dot(n, dir));
  vec3 planet = ground * ground * (0.114 + 0.94 * s) + vec3(0.023, 0.057, 0.126);
  vec3 sky = vec3(0.004, 0.009, 0.022) + stars * stars * 0.96;
  float visibility = smoothstep(0.0, 0.23, plane);
  vec3 col = mix(sky, planet, visibility * (1.0 - smoothstep(0.977, 1.021, disc)));
  col += visibility * exp(-abs(disc - 1.0) * 49.0) * vec3(0.34, 0.58, 0.91) * (0.36 + s);
  float glint = max(dot(ray, dir), 0.0);
  col += vec3(1.42, 1.11, 0.8) * (pow(glint, 13.0) * 0.5 + pow(glint, 152.0) * 4.0 + pow(glint, 773.0) * 26.0);
  return col;
}

float occlusion(vec3 p, vec3 n) {
  vec3 s = (shadow1 * vec4(p + n * 0.045, 1.0)).xyz * 0.5 + 0.5;
  if (min(s.x, s.y) > 0.003 && max(s.x, s.y) < 0.997 && s.z > 0.0 && s.z < 1.0) {
    s.z -= 0.00045;
    return (
      texture(depth1, s + vec3(0.00039, 0.00026, 0.0)) +
      texture(depth1, s + vec3(-0.00026, 0.00039, 0.0)) +
      texture(depth1, s + vec3(0.00026, -0.00039, 0.0)) +
      texture(depth1, s + vec3(-0.00039, -0.00026, 0.0))
    ) * 0.25;
  }
  s = (shadow2 * vec4(p + n * 0.65, 1.0)).xyz * 0.5 + 0.5;
  return (min(s.x, s.y) < 0.001 || max(s.x, s.y) > 0.999 || s.z <= 0.0 || s.z >= 1.0)
    ? 1.0
    : texture(depth2, s - vec3(0.0, 0.0, 0.00085));
}

void main() {
  vec3 v = eye - pos;
  float dist = length(v);
  v /= max(0.001, dist);
  vec3 n = normalize(normal);
  if (dot(n, v) < 0.0) n = -n;

  vec3 dx = dFdx(pos), dy = dFdy(pos);
  vec2 ux = dFdx(tile), uy = dFdy(tile);
  vec3 T = dx * uy.y - dy * ux.y;
  vec3 B = dy * ux.x - dx * uy.x;
  float signD = (ux.x * uy.y - ux.y * uy.x) >= 0.0 ? 1.0 : -1.0;

  vec4 tex = texture(plates, tile);
  vec4 grit = texture(field, tile * 2.58);
  vec3 col;

  if (kind > 0.0) {
    float fire = kind > 8.0 ? (0.96 + 0.11 * sin(43.0 * t + pos.z)) : 1.0;
    col = base * kind * fire * flags.z;
  } else {
    bool rock = kind < -2.5;
    bool window = kind < -0.5 && kind > -1.5;
    if (rock) {
      vec3 p = objectPt.xyz * 0.96;
      vec3 na = abs(objectN);
      na = na * na; na = na * na;
      na /= max(dot(na, vec3(1.0)), 0.0001);
      vec4 rx = texture(field, p.zy);
      vec4 ry = texture(field, p.xz);
      vec4 rz = texture(field, p.xy);
      grit = rx * na.x + ry * na.y + rz * na.z;
      grit.rg = mix(grit.rg, texture(field, p.xy * 4.3 + vec2(p.z)).rg, 0.38);
    }
    bool craft = flags.y >= 10.0 && flags.y < 16.0;
    int model = int(floor(flags.y)) - 10;
    vec2 norm = rock ? (grit.xy - 0.5) * 1.94 : (tex.rg - 0.5) * (craft ? 0.66 : 0.92);
    if (!window) {
      n = normalize(n + (T * norm.x + B * norm.y) * signD * inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-18)));
    }
    vec3 r = reflect(-v, n);
    float nv = max(dot(n, v), 0.0);
    float nl = max(dot(n, sun), 0.0);
    float rough = rock ? 0.81 : (window ? 0.11 : clamp(0.39 + (tex.a - 0.5) * 0.6, 0.2, 0.77));
    float fres = pow(1.0 - nv, 4.0);
    float oc = nl > 0.001 ? occlusion(pos, n) : 0.0;
    float ao = window ? 1.0 : (rock ? 0.355 + 0.99 * grit.b : clamp(tex.b * 1.57 + 0.11, 0.12, 1.14));
    float dirt = smoothstep(0.32, 0.91, grit.r * 0.71 + texture(field, tile * 0.78).b * 0.54);
    if (!window && !rock) ao *= 1.0 - dirt * 0.31;

    vec3 pigment = base;
    if (rock) {
      pigment *= mix(vec3(0.72, 0.74, 0.78), vec3(1.16, 1.12, 1.09), smoothstep(0.16, 0.83, grit.a));
    }
    if (model >= 6 && model < 15 && !window) {
      vec4 macro = texture(plates, tile * 0.173 + vec2(0.31, 0.17));
      float panel = smoothstep(0.32, 0.73, macro.b);
      float patina = smoothstep(0.15, 0.71, grit.a);
      float accent = fract(flags.y);
      ao = mix(1.0, ao, 0.54) * (0.71 + 0.41 * panel);
      rough = clamp(0.38 + 0.39 * (tex.a - 0.5) + 0.27 * (macro.a - 0.5) - 0.044 * patina, 0.29, 0.71);
      bool allyCap = (model == 6 || model == 9 || model == 10);
      vec3 solid = allyCap ? vec3(0.84, 0.9, 0.97) : vec3(0.795, 0.735, 0.823);
      pigment *= mix(vec3(0.76, 0.78, 0.84), solid * 1.14, 0.32 + 0.52 * panel + 0.26 * patina);
      pigment = mix(pigment, pigment.bgr, accent * 0.14);
      float livery = step(0.262, accent);
      if (allyCap) {
        if (base.r > 1.81 * base.g && base.r > 0.57) pigment = mix(pigment, vec3(0.153, 0.517, 0.662), livery * 0.86);
        if (model == 9 && base.r > 0.66 && base.g > 0.46 && base.b < 0.29) pigment = mix(pigment, vec3(0.882, 0.346, 0.16), livery);
      } else if (model == 7 || model == 11) {
        if (base.r > base.g * 1.89) pigment = mix(pigment, vec3(0.827, 0.352, 0.125), livery * 0.66);
      }
    }
    if (rock && zone == 3) {
      float inclusion = smoothstep(0.18, 0.81, grit.a * 0.6 + grit.g * 0.43);
      pigment = mix(vec3(0.175, 0.263, 0.364), vec3(0.851, 0.927, 0.956), inclusion);
      rough = mix(0.23, 0.62, grit.b);
    }
    if (craft && !window) {
      ao = mix(1.0, ao, 0.61);
      float variant = fract(flags.y);
      if (variant > 0.46 && model < 3) {
        vec3 q = objectPt.xyz;
        float x = abs(q.x);
        float value = dot(base, vec3(0.31, 0.56, 0.13));
        bool trim = (model == 0) ? (base.r > base.g * 1.95)
                  : (model == 1) ? (base.g > base.r * 2.33)
                  : (base.r > base.b * 1.8 && base.g > 0.42);
        bool body = value > 0.521 || (model == 2 && base.g > base.r && base.g > base.b * 1.12 && base.g > 0.323);
        if (body || trim) {
          float shade = trim ? 0.98 : clamp(0.55 + 0.58 * value, 0.55, 1.09);
          float w = clamp(length(fwidth(q)) * 0.68, 0.008, 0.134);
          float diagonal = x * 0.91 + q.z * 0.31 + q.y * 0.13;
          if (variant < 0.57) {
            float wedge = abs(q.z - x * 0.57 + 3.61 - float(model) * 0.68);
            float slash = 1.0 - smoothstep(0.147 - w, 0.147 + w, abs(diagonal - 6.12));
            float twin = 1.0 - smoothstep(0.068 - w, 0.068 + w, abs(diagonal - 5.62));
            vec3 shell = mix(vec3(0.09, 0.159, 0.254), vec3(0.243, 0.352, 0.46), smoothstep(2.44, 2.48, wedge));
            shell = mix(shell, vec3(0.367, 0.658, 0.866), 1.0 - smoothstep(0.097, 0.134, abs(wedge - 2.47)));
            shell = mix(shell, vec3(0.139, 0.823, 1.0), max(slash, twin));
            pigment = (trim ? vec3(0.258, 0.557, 0.82) : shell) * shade;
            rough *= 0.71;
          } else if (variant < 0.69) {
            float lane = abs(diagonal - 4.84 - 0.18 * float(model));
            float flag = mod(floor((q.z + 0.17) * 2.1) + floor(x * 2.1), 2.0);
            float check = smoothstep(6.28 - w, 6.28 + w, x) * mix(flag, 0.5, smoothstep(0.059, 0.18, w));
            vec3 shell = mix(vec3(0.854, 0.117, 0.067), vec3(0.343, 0.033, 0.073), smoothstep(2.46, 2.54, x + 0.31 * q.z));
            shell = mix(shell, vec3(0.95, 0.91, 0.783), 1.0 - smoothstep(0.49 - w, 0.49 + w, lane));
            shell = mix(shell, vec3(0.06, 0.092, 0.123), check);
            pigment = (trim ? vec3(0.929, 0.683, 0.233) : shell) * shade;
            rough *= 0.83;
          } else {
            vec3 grid = floor(q * vec3(1.81, 1.65, 1.32));
            float cell = fract(dot(grid, vec3(0.731, 0.461, 0.622)) + floor(grid.x * 0.48) * 0.311 + floor(grid.z * 0.333) * 0.83);
            float panelMask = smoothstep(0.11, 0.58, q.y + 0.46 * q.x * 0.21 - 0.24 * q.z);
            vec3 shell = mix(vec3(0.937, 0.984, 1.0), vec3(0.486, 0.636, 0.718), step(0.63, cell) * panelMask);
            shell = mix(shell, vec3(0.246, 0.388, 0.55), step(0.858, cell) * panelMask);
            shell = mix(shell, vec3(0.13, 0.246, 0.602), 1.0 - smoothstep(0.153 - w, 0.153 + w, abs(diagonal - 7.14)));
            pigment = (trim ? vec3(0.089, 0.188, 0.375) : shell) * shade;
          }
        }
      } else if (variant > 0.06) {
        if (model == 0 && base.r > base.g * 2.1) pigment = variant < 0.19 ? vec3(0.133, 0.46, 0.71) : (variant < 0.31 ? vec3(0.94, 0.69, 0.19) : vec3(0.85, 0.21, 0.11));
        if (model == 1 && base.g > base.r * 2.6) pigment = variant < 0.19 ? vec3(0.27, 0.51, 0.93) : (variant < 0.31 ? vec3(0.66, 0.89, 0.84) : vec3(0.22, 0.77, 0.72));
        if (model == 2 && base.r > 0.64 && base.b > 0.36) pigment *= variant < 0.19 ? vec3(0.79, 0.87, 1.25) : vec3(0.91, 1.0, 1.16);
        if (model >= 3) pigment *= vec3(0.79 + variant * 1.16, 0.72 + variant, 1.0);
      }
      float edge = smoothstep(0.083, 0.29, length(tex.rg - 0.5));
      float wear = edge * smoothstep(0.51, 0.76, grit.g) * 0.72;
      pigment = mix(pigment, vec3(0.67, 0.66, 0.64), wear);
      if (model >= 0 && model <= 2 && objectPt.y > -0.935) {
        vec2 atlas = objectPt.xz * 0.025 + vec2(0.25) + vec2(float(model % 2), float(model / 2)) * 0.5;
        vec4 art = texture(paintMask, atlas);
        if (variant > 0.46 && variant < 0.69 && dot(art.rgb, vec3(0.333)) < 0.4) {
          art.rgb = mix(art.rgb, vec3(0.776, 0.862, 0.922), 0.83);
        }
        pigment = mix(pigment, art.rgb, art.a * smoothstep(0.38, 0.86, objectPt.w) * (0.991 - 0.63 * wear));
      }
    }

    vec3 albedo = pow(max(pigment, vec3(0.0)), vec3(2.08)) * ao;
    vec3 fill = mix(fillCol, vec3(0.066, 0.089, 0.145), 0.5 + 0.5 * n.y);
    vec3 env = mix(fillCol, vec3(0.018, 0.032, 0.085), smoothstep(-0.35, 0.14, r.y));
    env += keyCol * (pow(max(dot(r, sun), 0.0), 8.0) * 0.89 + 0.42 * exp(-abs(r.y + 0.17) * 10.0));
    float power = 1.55 / pow(rough, 3.35);
    vec3 spec = window ? vec3(0.39) : (rock ? vec3(0.018) : (vec3(0.056) + albedo * 0.12));
    vec3 f = mix(spec, vec3(0.87), fres);
    float highlight = pow(max(dot(normalize(v + sun), n), 0.0), power) * (0.25 + power * 0.041);
    col = albedo * (fill + keyCol * nl * oc) * ao + f * (env * (1.2 - rough * 0.51) + keyCol * highlight * nl * oc) * ao;
    col += vec3(0.025, 0.047, 0.096) * pow(max(dot(n, normalize(vec3(-0.52, 0.65, 0.45))), 0.0), 3.0) * (0.55 + albedo) * ao;

    for (int i = 0; i < 8; i++) {
      if (i >= lightCount) break;
      vec3 l = lamps[i].xyz - pos;
      float d2 = max(dot(l, l), 0.0001);
      if (d2 * lamps[i].w * lamps[i].w >= 1.0) continue;
      float lum = max(0.0, 1.0 - sqrt(d2) * lamps[i].w);
      l *= inversesqrt(d2);
      float shine = pow(max(dot(r, l), 0.0), mix(54.0, 8.0, rough));
      col += flare[i].rgb * lum * lum * (albedo * (0.13 + max(dot(n, l), 0.0)) + f * (0.18 + shine * 4.0));
    }

    if (window) {
      vec3 mirror = reflectSky(r, sun);
      float film = pow(1.0 - clamp(nv, 0.0, 1.0), 2.53);
      vec3 coat = mix(vec3(0.25, 0.68, 0.98), vec3(1.12, 0.719, 0.43), film);
      vec3 inside = vec3(0.004, 0.011, 0.022) + vec3(0.032, 0.119, 0.16) * pow(grit.g, 2.2) * (0.25 + 0.74 * nl);
      float frame = exp(-pow(abs(objectPt.z + (model == 1 ? 2.84 : (model == 2 ? 3.12 : 2.48))) * 4.0, 2.0));
      col = inside * (1.0 - 0.68 * frame) + mirror * coat * (0.54 + film * 0.8) * (0.57 + 0.43 * oc);
      col += vec3(0.12, 0.28, 0.51) * film + vec3(0.159, 0.096, 0.035) * pow(film, 6.0);
      col += vec3(0.159, 0.551, 0.827) * 0.082 * exp(-abs(objectPt.x) * 6.0) * smoothstep(0.5, 0.82, grit.g);
    }

    if (kind < -1.5 && !rock) {
      col += (zone == 2 ? vec3(0.098, 0.37, 0.89) : vec3(0.86, 0.29, 0.056)) * (1.5 * pow(max(0.0, cos(pos.x * 0.484)), 35.0) + 0.06) * (0.11 + pow(1.0 - nv, 2.0)) * ao;
    }

    col += flags.x * vec3(0.93, 0.095, 0.009) * (0.28 + grit.x * grit.x);
    col += flags.w * vec3(0.88, 0.47, 0.153);
  }

  float haze = 1.0 - exp(-dist * 0.000054);
  col = mix(col, vec3(0.052, 0.089, 0.148) * 0.72 + tint * 0.03, haze);
  color = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const SKY_FS = `#version 300 es
precision highp float;

in vec2 uv;
out vec4 color;

uniform mat4 back;
uniform vec3 sun, planet, moon, tint;
uniform sampler2D stars, base, cloud, night, luna, field, belt;
uniform float slip, t;
uniform int sector;

const vec3 orbitNormal = vec3(0.331042, 0.877458, 0.346642);
const float pi = 3.14159265;

vec2 polar(vec3 v) {
  return vec2(atan(v.z, v.x) / (2.0 * pi) + 0.5, acos(clamp(v.y, -1.0, 1.0)) / pi);
}

vec3 orb(vec3 rd, vec3 center, float radius, vec3 bg, bool small) {
  float dt = dot(center, rd);
  if (dt <= 0.0) return bg;
  float b = length(rd * dt - center) / radius;
  float at = small ? 0.002 : 0.0062;
  float limb = exp(-abs(b - 1.0) / at);
  vec3 rim = small ? vec3(0.15, 0.19, 0.26) : (sector == 0 ? vec3(0.14, 0.42, 0.84) : (sector == 1 ? vec3(0.94, 0.32, 0.108) : vec3(0.99, 0.72, 0.43)));
  vec3 light = vec3(1.12, 0.976, 0.86);
  float dusk = clamp(dot(normalize(dt * rd - center), sun) * 1.9 + 0.26, 0.026, 1.0);
  if (b > 1.0) return bg + rim * (limb * 1.08 + pow(limb, 0.26) * 0.178) * dusk * smoothstep(0.0, 0.29, dt);
  float h = sqrt(max(0.0, 1.0 - b * b));
  vec3 n = normalize((dt - radius * h) * rd - center);
  float ndl = dot(n, sun);
  vec2 st = polar(normalize(vec3(n.y + 0.25 * n.x, n.z * 0.76 - n.x * 0.65, n.x * 0.76 + n.z * 0.65)));
  st.x += small ? 0.68 : (sector == 0 ? 0.32 : (sector == 1 ? 0.4 : 0.29));
  if (sector == 3 && !small) {
    vec3 axis = normalize(orbitNormal);
    vec3 equator = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
    st = polar(vec3(dot(n, equator), dot(n, axis), dot(n, cross(equator, axis))));
  }
  if (sector == 2 && !small) st = polar(normalize(n + vec3(-n.y * 0.32, n.x * 0.32, 0.0))) + vec2(0.65, 0.0);
  vec3 albedo = small ? texture(luna, st).rrr : texture(base, st).rgb;
  vec3 col = pow(albedo, vec3(2.1)) * light * (max(0.0, ndl) * 1.16 + 0.025);
  if (small) return col * 0.63 + vec3(0.008, 0.01, 0.019);
  if (sector == 0) {
    vec2 cq = st + vec2(t * 0.000044, 0.005);
    vec2 uv2 = vec2(cq.x * 6.0 + 0.123, 0.50 + 0.30 * sin(cq.y * 21.71 + 1.66));
    float breakup = texture(cloud, uv2).r;
    float cl = texture(cloud, cq).r * 0.66 + breakup * 0.63;
    float sh = texture(cloud, cq + vec2(0.00027, -0.00053)).r * 0.83 + texture(cloud, uv2 + vec2(0.0021, -0.0033)).r * 0.54;
    float micro = texture(field, cq * vec2(32.0, 16.0)).r;
    cl = clamp(cl * (0.7 + micro * 0.54), 0.0, 1.0);
    float spec = pow(max(dot(reflect(rd, n), sun), 0.0), 83.0) * (0.34 + 0.46 * smoothstep(0.02, 0.2, albedo.b - albedo.r));
    vec3 city = texture(night, st).rgb;
    col *= vec3(0.39, 0.46, 0.66);
    col += vec3(0.008, 0.028, 0.069) * (ndl * 0.55 + 0.57) + spec * light * 0.4;
    col *= 1.0 - sh * 0.67;
    col = mix(col, vec3(0.9, 0.957, 1.0) * (max(ndl, 0.0) * 0.66 + 0.022) * (0.77 + 0.23 * cl), cl);
    col += city * city * vec3(2.17, 1.06, 0.41) * (1.0 - smoothstep(-0.24, 0.06, ndl)) * (1.0 - cl * 0.66);
    col += vec3(0.0018, 0.003, 0.007);
  } else {
    vec3 detail = texture(field, st * vec2(27.0, 13.0)).rgb;
    col *= 0.66 + 0.42 * detail.g;
    col += vec3(0.012, 0.009, 0.009);
  }
  if (sector == 3) {
    vec3 axis = normalize(orbitNormal);
    float u = -dot(n, axis) / dot(sun, axis);
    float shade = (length(n + sun * u) - 1.115) / 1.211;
    if (u > 0.0 && shade > 0.0 && shade < 1.0) col *= 1.0 - 0.86 * textureLod(belt, vec2(shade, 0.5), 2.0).a;
    col += vec3(0.002, 0.011, 0.025) * (1.0 - max(ndl, 0.0));
  }
  float haze = pow(1.0 - h, 3.0);
  vec3 dawn = mix(rim, vec3(1.0, 0.32, 0.115), 0.64 * exp(-abs(ndl) * 13.0));
  col = mix(col, dawn * (0.41 * dusk + 0.036), haze * 0.76);
  col += dawn * limb * (1.16 * dusk + 0.014);
  return col;
}

void main() {
  vec3 rd = normalize((back * vec4(uv * 2.0 - 1.0, 1.0, 1.0)).xyz);
  vec2 pp = polar(rd);
  vec3 star = texture(stars, pp).rgb;
  vec3 g = normalize(rd + vec3(0.28 * rd.y, -0.28 * rd.x, 0.0));
  vec2 u = polar(g) * vec2(4.0, 2.0);
  vec4 a = texture(field, u * 0.5);
  vec4 m = texture(field, u + vec2(a.g, a.a) * 0.23);
  vec3 neb = mix(vec3(0.026, 0.061, 0.132), tint * 0.103, smoothstep(0.32, 0.72, a.b));
  float stripe = exp(-abs(g.y - 0.23 + a.a * 0.36 - 0.18) * 3.6);
  vec3 col = vec3(0.0014, 0.0022, 0.0054) + neb * (0.11 + pow(a.r * m.r, 1.5) * 3.3) * stripe;
  col += star * star * (1.3 + star.g * 2.0);
  col = orb(rd, moon, 1.0, col, true);
  col = orb(rd, planet, 1.0, col, false);
  if (sector == 3) {
    vec3 axis = normalize(orbitNormal);
    float denom = dot(rd, axis);
    float at = dot(planet, axis) / (denom < 0.0 ? min(-0.00001, denom) : max(0.00001, denom));
    vec3 p = rd * at - planet;
    float b = (length(p) - 1.115) / 1.211;
    float dt = dot(planet, rd);
    float h = 1.0 - dot(planet, planet) + dt * dt;
    float cover = dt - sqrt(max(0.0, h));
    float lod = clamp(log2(max(0.1, fwidth(b) * 4096.0)), 0.29, 5.6);
    if (at > 0.0 && b > 0.0 && b < 1.0 && (h < 0.0 || cover <= 0.0 || at < cover)) {
      float off = dot(sun, -p);
      float shadow = off > 0.0 ? smoothstep(0.978, 1.035, length(p + sun * off)) : 1.0;
      vec4 ring = textureLod(belt, vec2(b, 0.499), lod);
      float rm = 1.0 - pow(max(0.0, 1.0 - ring.a), clamp(0.84 / abs(denom), 0.4, 3.1));
      float sheen = 0.57 + 0.38 * smoothstep(1.0, 2.9, at);
      vec3 bands = (ring.rgb * vec3(1.221, 1.056, 0.886) * sheen + 0.034) * (0.037 + 0.96 * shadow);
      bands += vec3(0.012, 0.028, 0.053) * (1.0 - shadow);
      col = mix(col, bands, rm);
    }
  }
  float s = length(rd - sun);
  col += vec3(1.0, 0.79, 0.56) * (0.00048 / (s * s + 0.0003) + 0.049 * exp(-s * 4.0) + 12.0 * exp(-s * 90.0) + 35.0 * (1.0 - smoothstep(0.008, 0.011, s)));
  if (slip > 0.0) {
    vec2 screen = vec2((uv.x - 0.5) * 1.77778, uv.y - 0.5);
    float radial = max(0.013, length(screen));
    float azimuth = atan(screen.y, screen.x) / pi;
    vec2 cur = vec2(azimuth, 0.067 / radial + t * 0.806);
    vec4 dust = texture(field, cur * vec2(2.5, 0.359));
    vec4 vortex = texture(field, cur * vec2(1.5, 0.18) + 0.173 * dust.ra);
    vec3 cloud_c = mix(vec3(0.019, 0.107, 0.352), vec3(0.027, 0.863, 0.917), pow(vortex.b, 2.6));
    float ripple = 0.9 + 0.35 * sin(0.9 / radial + 11.0 * t + dust.a * 2.7);
    vec3 sky_c = cloud_c * (0.135 + pow(vortex.r * dust.a, 2.0) * 7.6) * ripple;
    sky_c += vec3(0.9, 1.3, 1.6) * 0.00043 / (radial * radial + 0.00012);
    col = mix(col, sky_c, slip);
  }
  color = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const FX_VS = `#version 300 es
layout(location = 0) in vec4 p0_w;
layout(location = 1) in vec4 p1_k;
layout(location = 2) in vec4 tint;
layout(location = 3) in vec4 extra;

uniform mat4 vp;
uniform vec3 eye, camRight, camUp;

out vec2 uv;
out vec4 col;
flat out vec3 cfg;

void main() {
  const vec2 corners[6] = vec2[6](
    vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
    vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0)
  );
  vec2 c = corners[gl_VertexID];
  vec3 p0 = p0_w.xyz;
  float w = p0_w.w;
  vec3 p1 = p1_k.xyz;
  float kind = p1_k.w;
  float ratio = max(0.01, extra.z);
  bool isLine = (abs(kind - 1.0) < 0.25) || (abs(kind - 2.0) < 0.25) || (abs(kind - 9.0) < 0.25);

  vec3 wp;
  if (isLine) {
    vec3 dir = p1 - p0;
    vec3 view = eye - p0;
    vec3 side = cross(dir, view);
    float sl = length(side);
    side = sl < 1e-5 ? camUp : (side / sl);
    vec3 anchor = c.x > 0.0 ? p1 : p0;
    wp = anchor + side * (c.y * w);
  } else {
    wp = p0 + camRight * (c.x * w) + camUp * (c.y * w * ratio);
  }
  uv = c;
  col = tint;
  cfg = vec3(kind, extra.x, extra.y);
  gl_Position = vp * vec4(wp, 1.0);
}
`;

const FX_FS = `#version 300 es
precision highp float;

in vec2 uv;
in vec4 col;
flat in vec3 cfg;
out vec4 color;

uniform sampler2D field;

void main() {
  float l = length(uv), s = cfg.y, seed = cfg.z;
  int k = int(floor(cfg.x + 0.5));
  if (k == 0) {
    float g = exp(-l * l * 6.0) * 0.42 + exp(-l * l * 37.0) * 0.7;
    color = col * g;
  } else if (k == 9) {
    float y = uv.y * uv.y;
    color = col * (0.81 * exp(-y * 5.7) + 0.255 * exp(-y * 24.0));
  } else if (k == 1) {
    float r = abs(uv.y);
    float g = exp(-r * r * 7.0) * 0.25 + exp(-r * r * 64.0) * 0.86;
    color = vec4(col.rgb * g, col.a) * (1.0 - smoothstep(0.67, 1.0, abs(uv.x)));
  } else if (k == 2) {
    float v = clamp(0.5 - 0.5 * uv.x, 0.0, 1.0);
    float y = uv.y / (0.16 + 0.84 * pow(v, 0.78));
    float m = texture(field, uv * vec2(0.19, 0.37) + vec2(seed - s, 0.1)).r;
    y += 0.21 * (m - 0.5);
    float diamond = 0.93 + 0.14 * cos(27.0 * v);
    y *= diamond;
    color = col * (exp(-y * y * 5.0) * 0.82 + exp(-y * y * 32.0) * 1.65) * pow(v, 1.27) * (0.44 + m * 0.91);
  } else if (k == 3 || k == 4) {
    if (l > 1.0) discard;
    vec2 q = uv * (0.32 - 0.09 * s) + seed;
    vec4 a = texture(field, q + vec2(0.0, s * 0.13));
    vec4 b = texture(field, q * 2.4 + 0.29 * a.gr + vec2(0.37 * s, -s * 0.3));
    float den = (1.0 - l) * 1.32 + 0.58 * (a.r - 0.5) + 0.78 * (b.b - 0.5) + 0.26 * (b.g - 0.5);
    float alpha = smoothstep(0.03, 0.49, den) * (1.0 - smoothstep(0.76, 1.0, l)) * (1.0 - smoothstep(0.46, 1.0, s));
    float heat = clamp(den * 1.16 + 0.62 * b.r - s * 1.83 + 0.056, 0.0, 1.0);
    vec4 plume = texture(field, q * 5.62 + b.gb * 0.57 + vec2(s * 0.43, s * 0.18));
    float grit = plume.g * 0.83 + plume.a * 0.17;
    heat = clamp(heat + (grit - 0.52) * 0.48, 0.0, 1.0);
    float flameEdge = pow(clamp((1.0 - s) * (1.0 - l * 0.45) + 0.36 * (plume.r - 0.51), 0.0, 1.0), 1.6);
    vec3 flame = vec3(3.92, 0.784, 0.049) * pow(heat, 3.0)
               + vec3(3.7, 2.6, 0.911) * pow(heat, 13.0) * flameEdge
               + vec3(0.61, 0.067, 0.002) * heat;
    vec3 soot = mix(vec3(0.026, 0.024, 0.033), vec3(0.081, 0.071, 0.072), smoothstep(0.29, 0.74, grit + uv.y * 0.21)) * (0.33 + a.g * b.r * 2.3);
    soot += exp(-abs(den - 0.24) * 7.0) * vec3(0.118, 0.081, 0.058) * grit;
    alpha *= 0.79 + 0.21 * smoothstep(0.08, 0.32, den + plume.g - 0.53);
    color = vec4((soot + (k == 3 ? flame : vec3(0.0))) * col.rgb, alpha * col.a);
  } else if (k == 5) {
    float g = exp(-abs(l - 0.79) * 52.0) + 0.15 * exp(-abs(l - 0.79) * 13.0);
    color = col * g;
  } else {
    float g = exp(-abs(uv.y) * 11.0) * pow(clamp(1.0 - abs(uv.x), 0.0, 1.0), 2.0);
    color = col * g;
  }
}
`;

const DEFLECTOR_VS = `#version 300 es
layout(location = 0) in vec3 p;
layout(location = 1) in vec4 m0;
layout(location = 2) in vec4 m1;
layout(location = 3) in vec4 m2;
layout(location = 4) in vec4 m3;
layout(location = 5) in vec4 color_age;
layout(location = 6) in vec4 contact_kind;
layout(location = 7) in vec4 observer_pad;

uniform mat4 vp;

out vec3 uvw;
flat out vec4 fColorAge;
flat out vec4 fContactKind;
flat out vec3 fObserver;

void main() {
  mat4 m = mat4(m0, m1, m2, m3);
  uvw = p;
  fColorAge = color_age;
  fContactKind = contact_kind;
  fObserver = observer_pad.xyz;
  gl_Position = vp * m * vec4(p, 1.0);
}
`;

const DEFLECTOR_FS = `#version 300 es
precision highp float;

in vec3 uvw;
flat in vec4 fColorAge;
flat in vec4 fContactKind;
flat in vec3 fObserver;
out vec4 color;

float hex(vec2 p) {
  const vec2 g = vec2(1.0, 1.73205);
  vec2 a = mod(p, g) - g * 0.5;
  vec2 b = mod(p + g * 0.5, g) - g * 0.5;
  vec2 d = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(d.x, dot(d, vec2(0.5, 0.866025)));
}

void main() {
  vec3 n = normalize(uvw);
  vec3 v = normalize(fObserver - uvw);
  float nv = dot(n, v);
  float rim = pow(max(0.0, 1.0 - abs(nv)), 2.83);
  vec3 contact = fContactKind.xyz;
  int kind = int(floor(fContactKind.w + 0.5));
  float k = fColorAge.w;
  float dist = length(n - contact);
  float front = nv < 0.0 ? 0.45 : 1.0;

  vec3 w = n * n;
  w *= w;
  w /= max(0.01, dot(w, vec3(1.0)));
  vec3 p = n * (kind == 3 ? 11.0 : (kind == 2 ? 19.0 : 6.4));
  vec3 hatch = vec3(hex(p.yz), hex(p.xz), hex(p.xy));
  float aa = clamp(length(fwidth(p)) * 0.48, 0.012, 0.24);
  vec3 layer = 1.0 - smoothstep(vec3(0.0), vec3(0.036 + aa), hatch);
  float grid = dot(layer, w) * (0.035 / (0.035 + aa));

  float value;
  if (kind == 2) {
    float q = abs(n.y + 0.025 * sin(n.x * 23.0 + k * 5.0) + 0.018 * sin(36.0 * n.z - 4.0 * k));
    float s = 0.5 + 0.44 * cos(49.0 * q - 13.0 * k);
    float c = exp(-q * 31.0) * 0.58 + 0.14 * exp(-abs(q - 0.076) * 97.0);
    value = (rim * (0.59 + 1.36 * grid) + 0.075 * grid + c * s) * pow(max(0.0, 1.0 - k), 1.45);
    front = nv < 0.0 ? 0.71 : 1.0;
  } else if (kind == 3) {
    float sweep = exp(-abs(n.y - sin(k * 0.83)) * 17.0);
    float seam = pow(abs(sin(4.0 * n.x + 8.0 * n.y - 2.0 * k)), 21.0);
    value = (0.042 * grid + 0.051 * seam + 0.34 * rim + 0.091 * sweep) * (0.81 + 0.12 * sin(2.0 * k) + 0.71 * grid);
  } else {
    float peak = exp(-dist * dist * 3.4);
    float crest = exp(-abs(dist - 1.94 * k) * 14.0);
    float echo = exp(-abs(dist - 1.49 * k + 0.27) * 19.0);
    value = ((0.16 + grid * 2.1) * peak + (0.19 + 0.52 * grid) * crest + 0.156 * echo + rim * (0.35 + 0.78 * grid) + 0.056 * grid) * (1.0 - k) * (1.0 - k);
  }
  color = vec4(fColorAge.rgb * front * value, 1.0);
}
`;

const OPTICS_FS = `#version 300 es
precision highp float;

in vec2 uv;
out vec4 color;

uniform vec2 solar;
uniform sampler2D zbuf;
uniform float aspect;

const vec3 warm = vec3(1.0, 0.672, 0.34);

float clearDisk(vec2 p) {
  float d = textureLod(zbuf, clamp(p, vec2(0.0), vec2(1.0)), 0.0).r;
  float z_eye = (2.0 * 0.35 * 85000.0) / max(85000.0 + 0.35 - (d * 2.0 - 1.0) * (85000.0 - 0.35), 1e-4);
  return smoothstep(30000.0, 68000.0, z_eye);
}

void main() {
  float occ = 0.0;
  vec2 shape = vec2(aspect, 1.0);
  for (int i = 0; i < 12; i++) {
    float k = float(i), a = 2.4 * k;
    occ += clearDisk(solar + 0.011 * sqrt(k / 12.0) * vec2(cos(a), sin(a)) / shape);
  }
  occ /= 12.0;
  vec2 q = (uv - solar) * shape;
  float d = length(q);
  vec2 axis = (solar - 0.5) * shape;
  vec3 col = vec3(0.0);
  if (d < 0.58) {
    float radiance = 0.0;
    float shift = fract(79.16 * fract(dot(gl_FragCoord.xy, vec2(0.0741, 0.01533))));
    for (int i = 0; i < 18; i++) {
      float r = (float(i) + shift) / 18.0;
      radiance += clearDisk(mix(solar, uv, r * r)) * (1.0 - r * 0.66);
    }
    radiance /= 12.0;
    float angle = atan(q.y, q.x);
    float blades = 0.087 * pow(max(cos(angle * 8.0), 0.0), 17.0) + 0.049 * pow(max(cos(angle * 16.0), 0.0), 6.0);
    col += warm * (radiance * (0.132 * exp(-d * 6.0) + 0.35 * exp(-d * 16.0)) + (blades * occ) * exp(-d * 13.0)) * (1.0 - smoothstep(0.38, 0.58, d));
  }
  vec2 v = (uv - 0.5) * shape;
  vec3 streak = vec3(1.0, 0.731, 0.51) * exp(-abs(q.y) * 247.0 - abs(q.x) * 3.91) * 0.34;
  streak += vec3(0.23, 0.47, 0.86) * exp(-abs(q.y) * 987.0 - abs(q.x) * 2.43) * 0.42;
  float a = length(v + axis * 0.786);
  vec3 ghosts = vec3(0.042, 0.067, 0.092) * (1.0 - smoothstep(0.048, 0.062, a));
  ghosts += vec3(0.034, 0.056, 0.048) * exp(-abs(a - 0.075) * 228.0);
  ghosts += vec3(0.087, 0.041, 0.025) * (1.0 - smoothstep(0.082, 0.103, length(v + axis * 0.613)));
  ghosts += vec3(0.059, 0.077, 0.107) * exp(-length(v + axis * 0.176) * 88.0);
  ghosts += vec3(0.079, 0.052, 0.029) * exp(-abs(length(v + axis * 1.13) - 0.182) * 92.0);
  ghosts += vec3(0.094, 0.126, 0.176) * exp(-abs(length(v - axis * 0.592) - 0.016) * 203.0);
  col += (streak + ghosts * smoothstep(0.11, 0.51, length(axis)) * 0.69) * occ;
  float rim = 1.0 - smoothstep(0.448, 0.501, max(abs(solar.x - 0.5), abs(solar.y - 0.5)));
  color = vec4(col * rim, 1.0);
}
`;

const GLOW_FS = `#version 300 es
precision highp float;

in vec2 uv;
out vec4 color;

uniform sampler2D src;
uniform vec2 stepUV;
uniform float threshold;

void main() {
  vec2 d = stepUV;
  vec3 c = texture(src, uv).rgb * 4.0;
  c += (texture(src, uv + vec2(0.0, d.y)).rgb + texture(src, uv - vec2(0.0, d.y)).rgb + texture(src, uv + vec2(d.x, 0.0)).rgb + texture(src, uv - vec2(d.x, 0.0)).rgb) * 2.0;
  c += texture(src, uv + d).rgb + texture(src, uv - d).rgb + texture(src, uv + vec2(d.x, -d.y)).rgb + texture(src, uv + vec2(-d.x, d.y)).rgb;
  c *= 0.0625;
  float l = max(c.r, max(c.g, c.b));
  color = vec4(min(vec3(22.0), c * (1.0 - threshold + threshold * smoothstep(0.2, 1.48, l))), 1.0);
}
`;

const POST_FS = `#version 300 es
precision highp float;

in vec2 uv;
out vec4 color;

uniform sampler2D src, b0, b1, b2, b3, b4, zbuf, scattering;
uniform float radiance, exposure, clock, zoom, impact, fade, film, shock, quality;
uniform vec2 pixel;

float depthAt(vec2 st) {
  float d = textureLod(zbuf, clamp(st, vec2(0.0), vec2(1.0)), 0.0).r;
  return (2.0 * 0.35 * 85000.0) / max(85000.0 + 0.35 - (d * 2.0 - 1.0) * (85000.0 - 0.35), 1e-4);
}

float cavity(float z) {
  if (z > 4300.0) return 1.0;
  float radius = clamp(184.0 / z + 7.0, 6.0, 20.0);
  float total = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 2.39996;
    vec2 d = vec2(cos(a), sin(a)) * pixel * radius * (0.15 + 0.16 * float(i));
    float delta = (z - depthAt(uv + d)) / z;
    float opposite = (z - depthAt(uv - d)) / z;
    float edge = max(abs(delta), abs(opposite));
    float ao = smoothstep(0.0004, 0.031, delta + opposite) * (1.0 - smoothstep(0.042, 0.16, edge));
    total += ao;
  }
  return 1.0 - total * 0.087;
}

vec3 curve(vec3 c) {
  c = max(vec3(0.0), c - 0.002);
  vec3 t = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(t, 0.0, 1.0), vec3(0.45455));
}

float luma(vec3 c) {
  return dot(c, vec3(0.25, 0.60, 0.15));
}

void main() {
  vec2 d = uv - 0.5;
  float r = dot(d, d);
  vec3 c = texture(src, uv).rgb;
  if (quality > 0.5) {
    float a = luma(texture(src, uv + pixel * vec2(-0.66, -0.66)).rgb);
    float b = luma(texture(src, uv + pixel * vec2(0.66, -0.66)).rgb);
    float g = luma(texture(src, uv + pixel * vec2(-0.66, 0.66)).rgb);
    float h = luma(texture(src, uv + pixel * 0.66).rgb);
    float mx = max(max(a, b), max(g, h)), mn = min(min(a, b), min(g, h));
    if (mx - mn > 0.18 * mx + 0.014) {
      vec2 edge = vec2(g + h - a - b, a + g - b - h);
      vec2 e = clamp(edge / (min(abs(edge.x), abs(edge.y)) + 0.0625 * (a + b + g + h) + 0.006), -4.0, 4.0) * pixel;
      c = 0.4 * c + 0.3 * (texture(src, uv - e * 0.27).rgb + texture(src, uv + e * 0.27).rgb);
    }
  }
  if (quality > 1.5) c *= cavity(depthAt(uv));
  if (zoom > 0.03) {
    vec2 delta = d * r * 0.021 * zoom;
    for (int k = 1; k <= 5; k++) c += texture(src, uv - delta * float(k)).rgb;
    c /= 6.0;
  }
  vec3 b = texture(b0, uv).rgb * 0.19 + texture(b1, uv).rgb * 0.24 + texture(b2, uv).rgb * 0.21 + texture(b3, uv).rgb * 0.18 + texture(b4, uv).rgb * 0.25;
  b += 0.061 * (texture(b3, uv + vec2(0.037, 0.0)).rgb + texture(b3, uv - vec2(0.037, 0.0)).rgb);
  c += b * 0.267;
  if (radiance > 0.5) c += texture(scattering, uv).rgb;
  c *= 1.0 - 0.94 * r;
  c += impact * r * vec3(0.98, 0.042, 0.012);
  c = curve(c * (1.12 * exposure));
  c = mix(vec3(luma(c)), c, 1.055);
  c += vec3(-0.001, 0.002, 0.009) * (1.0 - c);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy + clock, vec2(0.06711, 0.00584))));
  c += (grain - 0.5) * (0.012 + 0.014 * film);
  color = vec4(mix(c, vec3(0.772, 0.936, 1.0), shock) * fade, 1.0);
}
`;

interface FboTarget {
  fbo: WebGLFramebuffer;
  color: WebGLTexture | null;
  depth: WebGLTexture | null;
  w: number;
  h: number;
}

export class WebGl2Renderer implements RendererBackend {
  public readonly backendName = 'WebGL2' as const;
  public readonly useWgpuProjection = false;
  public readonly isSoftwareGpu: boolean;
  public onTextureUpdated?: () => void;

  private gl: WebGL2RenderingContext;
  private supportsFloatRT: boolean;
  private anisoExt: EXT_texture_filter_anisotropic | null;
  private maxAniso = 1;

  // Programs
  private shadowProg: WebGLProgram;
  private hullProg: WebGLProgram;
  private skyProg: WebGLProgram;
  private fxProg: WebGLProgram;
  private deflectorProg: WebGLProgram;
  private opticsProg: WebGLProgram;
  private glowProg: WebGLProgram;
  private postProg: WebGLProgram;

  // VAOs & VBOs
  private emptyVao: WebGLVertexArrayObject;
  private hullVao: WebGLVertexArrayObject;
  private shadowVao: WebGLVertexArrayObject;
  private fxAddVao: WebGLVertexArrayObject;
  private fxAlphaVao: WebGLVertexArrayObject;
  private deflectorVao: WebGLVertexArrayObject;

  private meshBuf: WebGLBuffer;
  private instBuf: WebGLBuffer;
  private fxAddBuf: WebGLBuffer;
  private fxAlphaBuf: WebGLBuffer;
  private deflectorVertBuf: WebGLBuffer;
  private deflectorInstBuf: WebGLBuffer;
  private deflectorVertCount: number;
  private ranges: ModelRange[] = [];

  // Uniform locations
  private shU: { vp: WebGLUniformLocation | null };
  private hullU: Record<string, WebGLUniformLocation | null>;
  private skyU: Record<string, WebGLUniformLocation | null>;
  private fxU: Record<string, WebGLUniformLocation | null>;
  private defU: { vp: WebGLUniformLocation | null };
  private optU: Record<string, WebGLUniformLocation | null>;
  private glowU: Record<string, WebGLUniformLocation | null>;
  private postU: Record<string, WebGLUniformLocation | null>;

  // FBO targets
  private width = 0;
  private height = 0;
  private shadowSize: number;
  private nearSh: FboTarget;
  private farSh: FboTarget;
  private mainTarget: FboTarget | null = null;
  private msaaFbo: WebGLFramebuffer | null = null;
  private msaaColorRb: WebGLRenderbuffer | null = null;
  private msaaDepthRb: WebGLRenderbuffer | null = null;
  private opticsTarget: FboTarget | null = null;
  private blurTargets: FboTarget[] = [];

  // Textures
  private textures = new Map<TextureKey, WebGLTexture>();
  private streamer: TextureStreamer;
  private lastSector = -1;
  private disposed = false;

  // Scratch subarrays to avoid per-frame allocations
  private readonly mat4Scratch = new Float32Array(16);

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    let rendererStr = '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    } else {
      rendererStr = String(gl.getParameter(gl.RENDERER) || '');
    }
    this.isSoftwareGpu = /SwiftShader|llvmpipe|Software|Basic Render/i.test(rendererStr);

    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalf = gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.supportsFloatRT = Boolean(extFloat || extHalf);
    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    if (this.anisoExt) {
      this.maxAniso = Math.min(8, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4);
    }

    this.shadowSize = this.isSoftwareGpu ? 1024 : 2048;

    // Compile all 8 shader programs
    this.shadowProg = this.compileProgram(SHADOW_VS, SHADOW_FS);
    this.hullProg = this.compileProgram(HULL_VS, HULL_FS);
    this.skyProg = this.compileProgram(FULL_VS, SKY_FS);
    this.fxProg = this.compileProgram(FX_VS, FX_FS);
    this.deflectorProg = this.compileProgram(DEFLECTOR_VS, DEFLECTOR_FS);
    this.opticsProg = this.compileProgram(FULL_VS, OPTICS_FS);
    this.glowProg = this.compileProgram(FULL_VS, GLOW_FS);
    this.postProg = this.compileProgram(FULL_VS, POST_FS);

    this.shU = { vp: gl.getUniformLocation(this.shadowProg, 'vp') };
    this.hullU = this.getUniforms(this.hullProg, [
      'vp', 'shadow1', 'shadow2', 'eye', 'sun', 'tint', 'keyCol', 'fillCol', 'sphere',
      'plates', 'field', 'paintMask', 'terrain', 'spaceMap', 'depth1', 'depth2',
      'lamps', 'flare', 'lightCount', 'zone', 't',
    ]);
    this.skyU = this.getUniforms(this.skyProg, [
      'back', 'sun', 'planet', 'moon', 'tint', 'stars', 'base', 'cloud', 'night', 'luna', 'field', 'belt',
      'slip', 't', 'sector',
    ]);
    this.fxU = this.getUniforms(this.fxProg, ['vp', 'eye', 'camRight', 'camUp', 'field']);
    this.defU = { vp: gl.getUniformLocation(this.deflectorProg, 'vp') };
    this.optU = this.getUniforms(this.opticsProg, ['solar', 'zbuf', 'aspect']);
    this.glowU = this.getUniforms(this.glowProg, ['src', 'stepUV', 'threshold']);
    this.postU = this.getUniforms(this.postProg, [
      'src', 'b0', 'b1', 'b2', 'b3', 'b4', 'zbuf', 'scattering',
      'radiance', 'exposure', 'clock', 'zoom', 'impact', 'fade', 'film', 'shock', 'quality', 'pixel',
    ]);

    this.emptyVao = gl.createVertexArray()!;
    this.hullVao = gl.createVertexArray()!;
    this.shadowVao = gl.createVertexArray()!;
    this.fxAddVao = gl.createVertexArray()!;
    this.fxAlphaVao = gl.createVertexArray()!;
    this.deflectorVao = gl.createVertexArray()!;

    this.meshBuf = gl.createBuffer()!;
    this.instBuf = gl.createBuffer()!;
    this.fxAddBuf = gl.createBuffer()!;
    this.fxAlphaBuf = gl.createBuffer()!;
    this.deflectorVertBuf = gl.createBuffer()!;
    this.deflectorInstBuf = gl.createBuffer()!;

    this.setupHullVao();
    this.setupShadowVao();
    this.setupFxVao(this.fxAddVao, this.fxAddBuf);
    this.setupFxVao(this.fxAlphaVao, this.fxAlphaBuf);

    const sphereVerts = buildDeflectorSphereVertices();
    this.deflectorVertCount = sphereVerts.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.deflectorVertBuf);
    gl.bufferData(gl.ARRAY_BUFFER, sphereVerts, gl.STATIC_DRAW);
    this.setupDeflectorVao();

    this.initPlaceholderTextures();
    this.nearSh = this.createShadowTarget(this.shadowSize);
    this.farSh = this.createShadowTarget(this.shadowSize);

    // Bind static texture unit indices per program once
    gl.useProgram(this.hullProg);
    gl.uniform1i(this.hullU.plates, 0);
    gl.uniform1i(this.hullU.field, 1);
    gl.uniform1i(this.hullU.depth1, 2);
    gl.uniform1i(this.hullU.depth2, 3);
    gl.uniform1i(this.hullU.paintMask, 4);
    gl.uniform1i(this.hullU.terrain, 5);
    gl.uniform1i(this.hullU.spaceMap, 6);

    gl.useProgram(this.skyProg);
    gl.uniform1i(this.skyU.stars, 0);
    gl.uniform1i(this.skyU.base, 1);
    gl.uniform1i(this.skyU.cloud, 2);
    gl.uniform1i(this.skyU.night, 3);
    gl.uniform1i(this.skyU.luna, 4);
    gl.uniform1i(this.skyU.field, 5);
    gl.uniform1i(this.skyU.belt, 6);

    gl.useProgram(this.fxProg);
    gl.uniform1i(this.fxU.field, 0);

    gl.useProgram(this.opticsProg);
    gl.uniform1i(this.optU.zbuf, 0);

    gl.useProgram(this.glowProg);
    gl.uniform1i(this.glowU.src, 0);

    gl.useProgram(this.postProg);
    gl.uniform1i(this.postU.src, 0);
    gl.uniform1i(this.postU.b0, 1);
    gl.uniform1i(this.postU.b1, 2);
    gl.uniform1i(this.postU.b2, 3);
    gl.uniform1i(this.postU.b3, 4);
    gl.uniform1i(this.postU.b4, 5);
    gl.uniform1i(this.postU.zbuf, 6);
    gl.uniform1i(this.postU.scattering, 7);

    this.resize(1280, 720);

    this.streamer = new TextureStreamer((key, bitmap) => {
      if (this.disposed) return;
      this.uploadBitmapTexture(key, bitmap);
      this.onTextureUpdated?.();
    });
    this.streamer.requestCoreAndSector(0);
  }

  public static create(canvas: HTMLCanvasElement): WebGl2Renderer | null {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) return null;
    try {
      return new WebGl2Renderer(gl);
    } catch {
      return null;
    }
  }

  private getUniforms(prog: WebGLProgram, names: string[]): Record<string, WebGLUniformLocation | null> {
    const out: Record<string, WebGLUniformLocation | null> = {};
    for (const n of names) out[n] = this.gl.getUniformLocation(prog, n);
    return out;
  }

  private compileShader(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown';
      gl.deleteShader(sh);
      throw new Error(`WebGL2 shader error: ${log}`);
    }
    return sh;
  }

  private compileProgram(vsSrc: string, fsSrc: string): WebGLProgram {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p) || 'unknown';
      gl.deleteProgram(p);
      throw new Error(`WebGL2 link error: ${log}`);
    }
    return p;
  }

  private setupHullVao(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.hullVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    const vStride = 10 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, vStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, vStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, vStride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, vStride, 36);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    const iStride = INSTANCE_FLOATS * 4;
    for (let k = 0; k < 5; k++) {
      gl.enableVertexAttribArray(4 + k);
      gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, iStride, k * 16);
      gl.vertexAttribDivisor(4 + k, 1);
    }
    gl.bindVertexArray(null);
  }

  private setupShadowVao(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.shadowVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 10 * 4, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    const iStride = INSTANCE_FLOATS * 4;
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(4 + k);
      gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, iStride, k * 16);
      gl.vertexAttribDivisor(4 + k, 1);
    }
    gl.bindVertexArray(null);
  }

  private setupFxVao(vao: WebGLVertexArrayObject, buf: WebGLBuffer): void {
    const gl = this.gl;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = FX_FLOATS * 4;
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 4, gl.FLOAT, false, stride, k * 16);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.bindVertexArray(null);
  }

  private setupDeflectorVao(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.deflectorVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.deflectorVertBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.deflectorInstBuf);
    const stride = DEFLECTOR_FLOATS * 4;
    for (let k = 0; k < 7; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, stride, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.bindVertexArray(null);
  }

  private createSolidTexture(rgba: [number, number, number, number], clamp = false): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    const wrap = clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private initPlaceholderTextures(): void {
    this.textures.set('plates', this.createSolidTexture([128, 128, 220, 128]));
    this.textures.set('field', this.createSolidTexture([128, 128, 128, 128]));
    this.textures.set('stencils', this.createSolidTexture([0, 0, 0, 0], true));
    this.textures.set('stars', this.createSolidTexture([4, 6, 12, 255]));
    this.textures.set('moon', this.createSolidTexture([135, 135, 135, 255]));
    this.textures.set('earth_day', this.createSolidTexture([24, 66, 122, 255]));
    this.textures.set('earth_clouds', this.createSolidTexture([0, 0, 0, 255]));
    this.textures.set('earth_night', this.createSolidTexture([0, 0, 0, 255]));
    this.textures.set('mars', this.createSolidTexture([184, 96, 56, 255]));
    this.textures.set('jupiter', this.createSolidTexture([196, 158, 118, 255]));
    this.textures.set('saturn', this.createSolidTexture([208, 186, 144, 255]));
    this.textures.set('saturn_ring', this.createSolidTexture([190, 170, 140, 140], true));
  }

  private uploadBitmapTexture(key: TextureKey, bmp: ImageBitmap): void {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    const clamp = key === 'stencils' || key === 'saturn_ring';
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    const wrap = clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.anisoExt) {
      gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.maxAniso);
    }
    const old = this.textures.get(key);
    this.textures.set(key, tex);
    if (old) gl.deleteTexture(old);
  }

  private createShadowTarget(size: number): FboTarget {
    const gl = this.gl;
    const fbo = gl.createFramebuffer()!;
    const depth = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, color: null, depth, w: size, h: size };
  }

  private createColorTarget(w: number, h: number, withDepth: boolean): FboTarget {
    const gl = this.gl;
    const fbo = gl.createFramebuffer()!;
    const color = gl.createTexture()!;
    const internalFmt = this.supportsFloatRT ? gl.RGBA16F : gl.RGBA8;
    const dataType = this.supportsFloatRT ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, dataType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);

    let depth: WebGLTexture | null = null;
    if (withDepth) {
      depth = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, color, depth, w, h };
  }

  private destroyTarget(t: FboTarget | null): void {
    if (!t) return;
    const gl = this.gl;
    if (t.color) gl.deleteTexture(t.color);
    if (t.depth) gl.deleteTexture(t.depth);
    gl.deleteFramebuffer(t.fbo);
  }

  public uploadMeshes(vertices: Float32Array, ranges: ModelRange[]): void {
    this.ranges = ranges;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    if (w === this.width && h === this.height && this.mainTarget) return;
    this.width = w;
    this.height = h;

    const gl = this.gl;
    this.destroyTarget(this.mainTarget);
    this.destroyTarget(this.opticsTarget);
    for (const b of this.blurTargets) this.destroyTarget(b);
    this.blurTargets = [];
    if (this.msaaFbo) {
      gl.deleteFramebuffer(this.msaaFbo);
      this.msaaFbo = null;
    }
    if (this.msaaColorRb) {
      gl.deleteRenderbuffer(this.msaaColorRb);
      this.msaaColorRb = null;
    }
    if (this.msaaDepthRb) {
      gl.deleteRenderbuffer(this.msaaDepthRb);
      this.msaaDepthRb = null;
    }

    this.mainTarget = this.createColorTarget(w, h, true);
    this.opticsTarget = this.createColorTarget(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)), false);
    for (let i = 0; i < 5; i++) {
      this.blurTargets.push(this.createColorTarget(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)), false));
    }

    // 4x MSAA HDR renderbuffer on real hardware GPUs
    if (!this.isSoftwareGpu) {
      const maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      if (maxSamples >= 2) {
        const fbo = gl.createFramebuffer()!;
        const cRb = gl.createRenderbuffer()!;
        const dRb = gl.createRenderbuffer()!;
        const colorFmt = this.supportsFloatRT ? gl.RGBA16F : gl.RGBA8;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.bindRenderbuffer(gl.RENDERBUFFER, cRb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, maxSamples, colorFmt, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, cRb);
        gl.bindRenderbuffer(gl.RENDERBUFFER, dRb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, maxSamples, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dRb);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          this.msaaFbo = fbo;
          this.msaaColorRb = cRb;
          this.msaaDepthRb = dRb;
        } else {
          gl.deleteFramebuffer(fbo);
          gl.deleteRenderbuffer(cRb);
          gl.deleteRenderbuffer(dRb);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    }
  }

  private bindTex(unit: number, tex: WebGLTexture): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  private planetKeyForSector(sector: number): TextureKey {
    if (sector === 1) return 'mars';
    if (sector === 2) return 'jupiter';
    if (sector === 3) return 'saturn';
    return 'earth_day';
  }

  public render(
    uniforms: Float32Array,
    instances: Float32Array,
    drawCalls: Uint32Array,
    fxAdd: Float32Array,
    fxAlpha?: Float32Array,
    deflectors?: Float32Array,
  ): void {
    if (this.disposed || !this.mainTarget || !this.opticsTarget) return;
    const gl = this.gl;

    const sector = Math.max(0, Math.min(3, Math.round(uniforms[71] ?? 0)));
    if (sector !== this.lastSector) {
      this.streamer.requestSector(sector);
      this.lastSector = sector;
    }

    // Upload instance buffer once for both shadow passes & main hull pass
    if (instances.length > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STREAM_DRAW);
    }

    const drawAllHulls = () => {
      for (let i = 0; i < drawCalls.length; i += 3) {
        const range = this.ranges[drawCalls[i]];
        if (!range || range.vertexCount === 0) continue;
        // WebGL2 has no firstInstance in drawArraysInstanced, so offset instance attributes cleanly via vertexAttribPointer
        const firstInst = drawCalls[i + 1];
        const count = drawCalls[i + 2];
        const baseByte = firstInst * INSTANCE_FLOATS * 4;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
        const stride = INSTANCE_FLOATS * 4;
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, baseByte);
        gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, baseByte + 16);
        gl.vertexAttribPointer(6, 4, gl.FLOAT, false, stride, baseByte + 32);
        gl.vertexAttribPointer(7, 4, gl.FLOAT, false, stride, baseByte + 48);
        gl.vertexAttribPointer(8, 4, gl.FLOAT, false, stride, baseByte + 64);
        gl.drawArraysInstanced(gl.TRIANGLES, range.vertexStart, range.vertexCount, count);
      }
    };

    const drawShadowHulls = () => {
      for (let i = 0; i < drawCalls.length; i += 3) {
        const range = this.ranges[drawCalls[i]];
        if (!range || range.vertexCount === 0) continue;
        const firstInst = drawCalls[i + 1];
        const count = drawCalls[i + 2];
        const baseByte = firstInst * INSTANCE_FLOATS * 4;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
        const stride = INSTANCE_FLOATS * 4;
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, baseByte);
        gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, baseByte + 16);
        gl.vertexAttribPointer(6, 4, gl.FLOAT, false, stride, baseByte + 32);
        gl.vertexAttribPointer(7, 4, gl.FLOAT, false, stride, baseByte + 48);
        gl.drawArraysInstanced(gl.TRIANGLES, range.vertexStart, range.vertexCount, count);
      }
    };

    // PASS 1A & 1B: Dual Cascaded Shadow Maps
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.8, 2.0);
    gl.useProgram(this.shadowProg);
    gl.bindVertexArray(this.shadowVao);

    const shTargets = [this.nearSh, this.farSh];
    const shOffsets = [32, 48];
    for (let s = 0; s < 2; s++) {
      const tar = shTargets[s];
      gl.bindFramebuffer(gl.FRAMEBUFFER, tar.fbo);
      gl.viewport(0, 0, tar.w, tar.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (drawCalls.length > 0) {
        this.mat4Scratch.set(uniforms.subarray(shOffsets[s], shOffsets[s] + 16));
        gl.uniformMatrix4fv(this.shU.vp, false, this.mat4Scratch);
        drawShadowHulls();
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // PASS 2: HDR Scene (4x MSAA on hardware GPU, direct FBO on software GPU)
    const sceneFbo = this.msaaFbo ?? this.mainTarget.fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.002, 0.004, 0.01, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const pKey = this.planetKeyForSector(sector);

    // 2a. PBR Textured Hulls
    if (drawCalls.length > 0) {
      gl.useProgram(this.hullProg);
      this.mat4Scratch.set(uniforms.subarray(0, 16));
      gl.uniformMatrix4fv(this.hullU.vp, false, this.mat4Scratch);
      this.mat4Scratch.set(uniforms.subarray(32, 48));
      gl.uniformMatrix4fv(this.hullU.shadow1, false, this.mat4Scratch);
      this.mat4Scratch.set(uniforms.subarray(48, 64));
      gl.uniformMatrix4fv(this.hullU.shadow2, false, this.mat4Scratch);
      gl.uniform3f(this.hullU.eye, uniforms[64], uniforms[65], uniforms[66]);
      gl.uniform1f(this.hullU.t, uniforms[67]);
      gl.uniform3f(this.hullU.sun, uniforms[68], uniforms[69], uniforms[70]);
      gl.uniform1i(this.hullU.zone, sector);
      gl.uniform3f(this.hullU.sphere, uniforms[72], uniforms[73], uniforms[74]);
      gl.uniform3f(this.hullU.keyCol, uniforms[80], uniforms[81], uniforms[82]);
      gl.uniform3f(this.hullU.fillCol, uniforms[84], uniforms[85], uniforms[86]);
      gl.uniform3f(this.hullU.tint, uniforms[88], uniforms[89], uniforms[90]);
      const lc = Math.min(8, Math.max(0, Math.round(uniforms[103] ?? 0)));
      gl.uniform1i(this.hullU.lightCount, lc);
      if (lc > 0) {
        gl.uniform4fv(this.hullU.lamps, uniforms.subarray(108, 108 + lc * 4));
        gl.uniform4fv(this.hullU.flare, uniforms.subarray(140, 140 + lc * 4));
      }
      this.bindTex(0, this.textures.get('plates')!);
      this.bindTex(1, this.textures.get('field')!);
      this.bindTex(2, this.nearSh.depth!);
      this.bindTex(3, this.farSh.depth!);
      this.bindTex(4, this.textures.get('stencils')!);
      this.bindTex(5, this.textures.get(pKey)!);
      this.bindTex(6, this.textures.get('stars')!);

      gl.bindVertexArray(this.hullVao);
      drawAllHulls();
    }

    // 2b. 4K Photorealistic Sky, Planets, Clouds, Night Lights & Saturn Rings
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.skyProg);
    this.mat4Scratch.set(uniforms.subarray(16, 32));
    gl.uniformMatrix4fv(this.skyU.back, false, this.mat4Scratch);
    gl.uniform3f(this.skyU.sun, uniforms[68], uniforms[69], uniforms[70]);
    gl.uniform1i(this.skyU.sector, sector);
    gl.uniform3f(this.skyU.planet, uniforms[72], uniforms[73], uniforms[74]);
    gl.uniform1f(this.skyU.slip, uniforms[75]);
    gl.uniform3f(this.skyU.moon, uniforms[76], uniforms[77], uniforms[78]);
    gl.uniform3f(this.skyU.tint, uniforms[88], uniforms[89], uniforms[90]);
    gl.uniform1f(this.skyU.t, uniforms[67]);
    this.bindTex(0, this.textures.get('stars')!);
    this.bindTex(1, this.textures.get(pKey)!);
    this.bindTex(2, this.textures.get('earth_clouds')!);
    this.bindTex(3, this.textures.get('earth_night')!);
    this.bindTex(4, this.textures.get('moon')!);
    this.bindTex(5, this.textures.get('field')!);
    this.bindTex(6, this.textures.get('saturn_ring')!);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);

    // 2c & 2d. Volumetric FX (Alpha fire+soot first, Additive plumes/beams/flares second)
    const alphaCount = fxAlpha ? fxAlpha.length / FX_FLOATS : 0;
    const addCount = fxAdd.length / FX_FLOATS;
    if (alphaCount > 0 || addCount > 0) {
      gl.enable(gl.BLEND);
      gl.useProgram(this.fxProg);
      this.mat4Scratch.set(uniforms.subarray(0, 16));
      gl.uniformMatrix4fv(this.fxU.vp, false, this.mat4Scratch);
      gl.uniform3f(this.fxU.eye, uniforms[64], uniforms[65], uniforms[66]);
      gl.uniform3f(this.fxU.camRight, uniforms[92], uniforms[93], uniforms[94]);
      gl.uniform3f(this.fxU.camUp, uniforms[96], uniforms[97], uniforms[98]);
      this.bindTex(0, this.textures.get('field')!);

      if (alphaCount > 0 && fxAlpha) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.fxAlphaBuf);
        gl.bufferData(gl.ARRAY_BUFFER, fxAlpha, gl.STREAM_DRAW);
        gl.bindVertexArray(this.fxAlphaVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, alphaCount);
      }

      if (addCount > 0) {
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.fxAddBuf);
        gl.bufferData(gl.ARRAY_BUFFER, fxAdd, gl.STREAM_DRAW);
        gl.bindVertexArray(this.fxAddVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, addCount);
      }
    }

    // 2e. Hexagonal Plasma Deflector Shields
    const defCount = deflectors ? deflectors.length / DEFLECTOR_FLOATS : 0;
    if (defCount > 0 && deflectors) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.deflectorProg);
      this.mat4Scratch.set(uniforms.subarray(0, 16));
      gl.uniformMatrix4fv(this.defU.vp, false, this.mat4Scratch);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.deflectorInstBuf);
      gl.bufferData(gl.ARRAY_BUFFER, deflectors, gl.STREAM_DRAW);
      gl.bindVertexArray(this.deflectorVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.deflectorVertCount, defCount);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // PASS 3: Resolve 4x MSAA FBO -> mainTarget (color + depth)
    if (this.msaaFbo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.mainTarget.fbo);
      gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }

    gl.bindVertexArray(this.emptyVao);

    // PASS 4: Depth-masked Solar Volumetric God Rays & Anamorphic Lens Flare
    const sunVis = (uniforms[102] ?? 0) > 0.5;
    if (sunVis) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.opticsTarget.fbo);
      gl.viewport(0, 0, this.opticsTarget.w, this.opticsTarget.h);
      gl.useProgram(this.opticsProg);
      gl.uniform2f(this.optU.solar, uniforms[100] * 0.5 + 0.5, uniforms[101] * 0.5 + 0.5);
      gl.uniform1f(this.optU.aspect, uniforms[95]);
      this.bindTex(0, this.mainTarget.depth!);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // PASS 5: 5-Mip Progressive HDR Bloom Pyramid
    gl.useProgram(this.glowProg);
    for (let i = 0; i < 5; i++) {
      const dst = this.blurTargets[i];
      const srcTex = i === 0 ? this.mainTarget.color! : this.blurTargets[i - 1].color!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.w, dst.h);
      this.bindTex(0, srcTex);
      gl.uniform2f(this.glowU.stepUV, 0.63 / dst.w, 0.63 / dst.h);
      gl.uniform1f(this.glowU.threshold, i === 0 ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // PASS 6: Final Cinematic Post-Processing -> Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.postProg);
    this.bindTex(0, this.mainTarget.color!);
    this.bindTex(1, this.blurTargets[0].color!);
    this.bindTex(2, this.blurTargets[1].color!);
    this.bindTex(3, this.blurTargets[2].color!);
    this.bindTex(4, this.blurTargets[3].color!);
    this.bindTex(5, this.blurTargets[4].color!);
    this.bindTex(6, this.mainTarget.depth!);
    this.bindTex(7, this.opticsTarget.color!);
    gl.uniform1f(this.postU.radiance, sunVis ? 1.0 : 0.0);
    gl.uniform1f(this.postU.exposure, uniforms[79] || 1.0);
    gl.uniform1f(this.postU.clock, uniforms[67]);
    gl.uniform1f(this.postU.zoom, uniforms[87]);
    gl.uniform1f(this.postU.impact, uniforms[83]);
    gl.uniform1f(this.postU.shock, uniforms[91]);
    gl.uniform1f(this.postU.fade, uniforms[104] || 1.0);
    gl.uniform1f(this.postU.film, uniforms[105]);
    gl.uniform1f(this.postU.quality, this.isSoftwareGpu ? 1.0 : 2.0);
    gl.uniform2f(this.postU.pixel, 1.0 / this.width, 1.0 / this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }

  public dispose(): void {
    this.disposed = true;
    this.streamer.dispose();
    const gl = this.gl;
    this.destroyTarget(this.nearSh);
    this.destroyTarget(this.farSh);
    this.destroyTarget(this.mainTarget);
    this.destroyTarget(this.opticsTarget);
    for (const b of this.blurTargets) this.destroyTarget(b);
    if (this.msaaFbo) gl.deleteFramebuffer(this.msaaFbo);
    if (this.msaaColorRb) gl.deleteRenderbuffer(this.msaaColorRb);
    if (this.msaaDepthRb) gl.deleteRenderbuffer(this.msaaDepthRb);
    for (const t of this.textures.values()) gl.deleteTexture(t);
    this.textures.clear();
    gl.deleteBuffer(this.meshBuf);
    gl.deleteBuffer(this.instBuf);
    gl.deleteBuffer(this.fxAddBuf);
    gl.deleteBuffer(this.fxAlphaBuf);
    gl.deleteBuffer(this.deflectorVertBuf);
    gl.deleteBuffer(this.deflectorInstBuf);
    gl.deleteVertexArray(this.emptyVao);
    gl.deleteVertexArray(this.hullVao);
    gl.deleteVertexArray(this.shadowVao);
    gl.deleteVertexArray(this.fxAddVao);
    gl.deleteVertexArray(this.fxAlphaVao);
    gl.deleteVertexArray(this.deflectorVao);
    gl.deleteProgram(this.shadowProg);
    gl.deleteProgram(this.hullProg);
    gl.deleteProgram(this.skyProg);
    gl.deleteProgram(this.fxProg);
    gl.deleteProgram(this.deflectorProg);
    gl.deleteProgram(this.opticsProg);
    gl.deleteProgram(this.glowProg);
    gl.deleteProgram(this.postProg);
  }
}
