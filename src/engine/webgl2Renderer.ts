import { FX_FLOATS, INSTANCE_FLOATS, ModelRange, RendererBackend } from './wasmBridge';

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 p[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  vNdc = p[gl_VertexID];
  gl_Position = vec4(vNdc, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 fragColor;

uniform mat4 uInvRot;
uniform vec4 uEyeTime;
uniform vec4 uSunSector;
uniform vec4 uPlanetSlip;
uniform vec4 uKeyExp;
uniform vec4 uFillImpact;
uniform vec4 uTintBoost;
uniform vec4 uCamRightAspect;

float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float gyroid(vec3 p) {
  return dot(sin(p), cos(p.yzx));
}

float fbm(vec3 p) {
  float g1 = gyroid(p);
  float g2 = gyroid(p * 2.13 + vec3(g1 * 0.75, -g1 * 0.5, 1.7));
  float g3 = gyroid(p * 4.45 + vec3(-g2 * 0.45, 2.3, g1 * 0.6));
  return clamp(0.5 + 0.24 * g1 + 0.13 * g2 + 0.065 * g3, 0.0, 1.0);
}

vec3 aces(vec3 c) {
  c = max(vec3(0.0), c);
  vec3 t = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(t, 0.0, 1.0), vec3(0.45455));
}

void main() {
  vec3 rd = normalize(uInvRot[0].xyz * vNdc.x + uInvRot[1].xyz * vNdc.y + uInvRot[2].xyz);
  vec3 sun = normalize(uSunSector.xyz);
  int sector = int(floor(uSunSector.w + 0.5));
  vec3 planet = uPlanetSlip.xyz;
  float slip = uPlanetSlip.w;
  float t = uEyeTime.w;
  vec3 tint = uTintBoost.xyz;

  vec3 g = normalize(rd + vec3(0.28 * rd.y, -0.28 * rd.x, 0.0));
  float band = exp(-abs(g.y - 0.18) * 3.8);
  float nebN = fbm(g * 3.2);
  vec3 col = vec3(0.0025, 0.004, 0.01) + mix(vec3(0.025, 0.06, 0.14), tint * 0.11, smoothstep(0.32, 0.72, nebN)) * band * (0.35 + nebN * 1.45);

  vec3 sc = floor(rd * 260.0);
  float sh = hash3(sc);
  if (sh > 0.992) {
    vec3 center = normalize(sc + 0.5);
    float d = length(rd - center) * 260.0;
    float br = exp(-d * d * 24.0) * (sh - 0.992) * 190.0;
    col += mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.85, 0.65), fract(sh * 91.7)) * br;
  }
  vec3 sc2 = floor(rd * 130.0);
  float sh2 = hash3(sc2 + 19.3);
  if (sh2 > 0.995) {
    vec3 center2 = normalize(sc2 + 0.5);
    float d2 = length(rd - center2) * 130.0;
    col += vec3(0.9, 0.95, 1.0) * exp(-d2 * d2 * 18.0) * (sh2 - 0.995) * 210.0;
  }

  float dt = dot(planet, rd);
  vec3 orbitN = normalize(vec3(0.331, 0.877, 0.347));
  if (dt > 0.0) {
    float b = length(rd * dt - planet);
    vec3 rimCol = sector == 0 ? vec3(0.16, 0.48, 0.92) : sector == 1 ? vec3(0.95, 0.34, 0.12) : sector == 2 ? vec3(0.98, 0.74, 0.45) : vec3(0.92, 0.82, 0.58);
    float limb = exp(-abs(b - 1.0) / 0.008);
    float dusk = clamp(dot(normalize(dt * rd - planet), sun) * 1.9 + 0.28, 0.03, 1.0);
    if (b > 1.0) {
      col += rimCol * (limb * 1.1 + pow(limb, 0.28) * 0.18) * dusk * smoothstep(0.0, 0.28, dt);
    } else {
      float h = sqrt(max(0.0, 1.0 - b * b));
      vec3 n = normalize((dt - h) * rd - planet);
      float ndl = dot(n, sun);
      vec3 light = vec3(1.14, 0.99, 0.88);
      vec3 surf;
      if (sector == 0) {
        float cont = fbm(n * 3.1 + vec3(1.2, 0.4, -0.8));
        float land = smoothstep(0.49, 0.56, cont);
        vec3 ocean = mix(vec3(0.025, 0.09, 0.24), vec3(0.05, 0.18, 0.36), fbm(n * 6.0));
        vec3 ground = mix(vec3(0.11, 0.24, 0.10), vec3(0.36, 0.31, 0.22), smoothstep(0.55, 0.78, cont));
        float polar = smoothstep(0.76, 0.88, abs(n.y) + (cont - 0.5) * 0.18);
        vec3 albedo = mix(mix(ocean, ground, land), vec3(0.85, 0.91, 0.96), polar);
        float cl = smoothstep(0.45, 0.72, fbm(n * 5.2 + vec3(t * 0.003, 0.0, -t * 0.002)));
        float spec = pow(max(dot(reflect(rd, n), sun), 0.0), 64.0) * (1.0 - land) * (1.0 - cl) * 0.65;
        surf = albedo * light * (max(0.0, ndl) * 1.15 + 0.03) + vec3(spec) * light;
        surf = mix(surf, vec3(0.92, 0.96, 1.0) * (max(ndl, 0.0) * 0.82 + 0.03), cl * 0.82);
        float cityN = fbm(n * 18.0);
        float city = smoothstep(0.64, 0.78, cityN) * land * (1.0 - polar) * (1.0 - smoothstep(-0.22, 0.05, ndl)) * (1.0 - cl * 0.6);
        surf += vec3(1.8, 0.95, 0.36) * city * 0.9;
      } else if (sector == 1) {
        float m1 = fbm(n * 4.2);
        float m2 = fbm(n * 11.0 + vec3(m1 * 1.4));
        vec3 albedo = mix(vec3(0.38, 0.13, 0.06), vec3(0.74, 0.34, 0.16), smoothstep(0.32, 0.74, m1 * 0.7 + m2 * 0.3));
        albedo = mix(albedo, vec3(0.85, 0.82, 0.78), smoothstep(0.84, 0.94, abs(n.y)));
        surf = albedo * light * (max(0.0, ndl) * 1.2 + 0.035);
      } else if (sector == 2) {
        float turb = fbm(n * 6.5) * 0.24;
        float lat = n.y * 11.0 + turb * 4.2;
        float band1 = 0.5 + 0.5 * sin(lat);
        float band2 = 0.5 + 0.5 * cos(lat * 2.1 + fbm(n * 9.0) * 2.0);
        vec3 albedo = mix(vec3(0.76, 0.64, 0.50), vec3(0.54, 0.32, 0.21), band1);
        albedo = mix(albedo, vec3(0.86, 0.78, 0.66), band2 * 0.38);
        vec3 sp = n - normalize(vec3(0.25, -0.32, 0.91));
        albedo = mix(albedo, vec3(0.82, 0.27, 0.16), exp(-dot(sp, sp) * 32.0) * 0.85);
        surf = albedo * light * (max(0.0, ndl) * 1.18 + 0.03);
      } else {
        float lat = dot(n, orbitN) * 14.0 + fbm(n * 5.0) * 0.7;
        vec3 albedo = mix(vec3(0.78, 0.68, 0.48), vec3(0.55, 0.46, 0.31), (0.5 + 0.5 * sin(lat)) * 0.65);
        float ringSh = 1.0;
        float denomS = dot(sun, orbitN);
        float uRay = -dot(n, orbitN) / (denomS < 0.0 ? min(-0.001, denomS) : max(0.001, denomS));
        if (uRay > 0.0) {
          float rdist = (length(n + sun * uRay) - 1.16) / 1.18;
          if (rdist > 0.0 && rdist < 1.0) {
            float cassini = smoothstep(0.56, 0.59, rdist) * (1.0 - smoothstep(0.62, 0.66, rdist));
            ringSh = 1.0 - 0.72 * (1.0 - cassini);
          }
        }
        surf = albedo * light * (max(0.0, ndl) * 1.15 * ringSh + 0.03);
      }
      float haze = pow(1.0 - h, 3.0);
      vec3 dawn = mix(rimCol, vec3(1.0, 0.36, 0.14), 0.62 * exp(-abs(ndl) * 12.0));
      surf = mix(surf, dawn * (0.42 * dusk + 0.04), haze * 0.74);
      surf += dawn * limb * (1.12 * dusk + 0.02);
      col = surf;
    }
  }

  if (sector == 3) {
    float denom = dot(rd, orbitN);
    float safeD = denom < 0.0 ? min(-0.0001, denom) : max(0.0001, denom);
    float at = dot(planet, orbitN) / safeD;
    vec3 p = rd * at - planet;
    float rb = (length(p) - 1.16) / 1.18;
    float pDt = dot(planet, rd);
    float pH = 1.0 - dot(planet, planet) + pDt * pDt;
    float cover = pDt - sqrt(max(0.0, pH));
    if (at > 0.0 && rb > 0.0 && rb < 1.0 && (pH < 0.0 || cover <= 0.0 || at < cover)) {
      float off = dot(sun, -p);
      float shadow = off > 0.0 ? smoothstep(0.97, 1.04, length(p + sun * off)) : 1.0;
      float fine = 0.55 + 0.45 * sin(rb * 95.0) * cos(rb * 37.0);
      float cassini = 1.0 - smoothstep(0.56, 0.585, rb) * (1.0 - smoothstep(0.625, 0.65, rb)) * 0.92;
      float edgeFade = smoothstep(0.0, 0.08, rb) * (1.0 - smoothstep(0.90, 1.0, rb));
      float ringAlpha = clamp((0.42 + 0.45 * fine) * cassini * edgeFade, 0.0, 0.92);
      vec3 ringCol = mix(vec3(0.62, 0.54, 0.42), vec3(0.92, 0.84, 0.70), fine) * (0.06 + 0.94 * shadow);
      col = mix(col, ringCol, ringAlpha);
    }
  }

  float sDist = length(rd - sun);
  col += vec3(1.0, 0.82, 0.58) * (0.00052 / (sDist * sDist + 0.00035) + 0.055 * exp(-sDist * 4.2) + 8.0 * exp(-sDist * 80.0));

  if (slip > 0.01) {
    vec2 sp = vec2(vNdc.x * uCamRightAspect.w, vNdc.y);
    float rad = max(0.02, length(sp));
    float az = atan(sp.y, sp.x);
    float streak = 0.5 + 0.5 * sin(az * 14.0 + 0.25 / rad - t * 18.0);
    vec3 vortex = mix(vec3(0.02, 0.14, 0.42), vec3(0.18, 0.88, 1.0), streak) * (0.35 + 0.65 / (rad * 3.0 + 0.2));
    col = mix(col, vortex, slip);
  }

  float vr = dot(vNdc * 0.5, vNdc * 0.5);
  col *= 1.0 - 0.48 * vr;
  col += uFillImpact.w * vr * vec3(1.1, 0.08, 0.03);
  fragColor = vec4(aces(col * uKeyExp.w * 1.08), 1.0);
}`;

const HULL_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
layout(location=3) in float aSurf;
layout(location=4) in vec4 aM0;
layout(location=5) in vec4 aM1;
layout(location=6) in vec4 aM2;
layout(location=7) in vec4 aM3;
layout(location=8) in vec4 aMark;

uniform mat4 uVP;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec3 vLocalPos;
out vec3 vBaseCol;
out float vSurf;
out vec4 vMark;

void main() {
  mat4 model = mat4(aM0, aM1, aM2, aM3);
  vec4 wp = model * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNorm = normalize(mat3(aM0.xyz, aM1.xyz, aM2.xyz) * aNorm);
  vLocalPos = aPos;
  vBaseCol = aCol;
  vSurf = aSurf;
  vMark = aMark;
  gl_Position = uVP * wp;
}`;

const HULL_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec3 vLocalPos;
in vec3 vBaseCol;
in float vSurf;
in vec4 vMark;
out vec4 fragColor;

uniform vec4 uEyeTime;
uniform vec4 uSunSector;
uniform vec4 uKeyExp;
uniform vec4 uFillImpact;
uniform vec4 uTintBoost;

vec3 aces(vec3 c) {
  c = max(vec3(0.0), c);
  vec3 t = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(t, 0.0, 1.0), vec3(0.45455));
}

void main() {
  vec3 eye = uEyeTime.xyz;
  float t = uEyeTime.w;
  vec3 sun = normalize(uSunSector.xyz);
  int sector = int(floor(uSunSector.w + 0.5));
  vec3 keyCol = uKeyExp.xyz;
  vec3 fillCol = uFillImpact.xyz;
  vec3 tint = uTintBoost.xyz;

  vec3 toEye = eye - vWorldPos;
  float dist = length(toEye);
  vec3 v = toEye / max(dist, 0.001);
  vec3 n = normalize(vWorldNorm);
  if (dot(n, v) < 0.0) n = -n;

  vec3 col;
  if (vSurf > 0.0) {
    float pulse = vSurf > 6.0 ? (0.94 + 0.12 * sin(42.0 * t + vWorldPos.z)) : 1.0;
    col = vBaseCol * vSurf * pulse * vMark.z;
  } else {
    bool isGlass = vSurf < -0.5 && vSurf > -1.5;
    bool isRock = vSurf < -2.5;
    vec3 pigment = vBaseCol;
    float variant = fract(vMark.y);
    int modelId = int(floor(vMark.y));

    if (modelId < 3 && !isGlass && variant > 0.45) {
      vec3 q = vLocalPos;
      float ax = abs(q.x);
      float luma = dot(pigment, vec3(0.31, 0.56, 0.13));
      bool isTrim = pigment.r > pigment.g * 1.7 || pigment.g > pigment.r * 1.9;
      if (luma > 0.38 || isTrim) {
        float diag = ax * 0.9 + q.z * 0.31;
        if (variant < 0.58) {
          float stripe = 1.0 - smoothstep(0.18, 0.32, abs(diag - 5.2));
          vec3 shell = mix(vec3(0.09, 0.17, 0.28), vec3(0.18, 0.82, 1.0), stripe);
          pigment = isTrim ? vec3(0.24, 0.62, 0.92) : shell;
        } else if (variant < 0.70) {
          float band = 1.0 - smoothstep(0.42, 0.56, abs(diag - 4.7));
          vec3 shell = mix(vec3(0.84, 0.13, 0.08), vec3(0.96, 0.92, 0.80), band);
          pigment = isTrim ? vec3(0.94, 0.68, 0.22) : shell;
        } else {
          float cell = fract(sin(dot(floor(q * 1.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 shell = mix(vec3(0.94, 0.98, 1.0), vec3(0.48, 0.64, 0.74), step(0.62, cell));
          shell = mix(shell, vec3(0.14, 0.28, 0.64), 1.0 - smoothstep(0.22, 0.34, abs(diag - 6.2)));
          pigment = isTrim ? vec3(0.11, 0.22, 0.44) : shell;
        }
      }
    }

    if (isRock && sector == 3) {
      float iceMix = smoothstep(-0.3, 0.5, sin(vLocalPos.x * 4.5 + vLocalPos.y * 3.1));
      pigment = mix(vec3(0.22, 0.32, 0.44), vec3(0.82, 0.91, 0.96), iceMix);
    }

    float panel = 0.92 + 0.08 * sin(vLocalPos.x * 1.9) * cos(vLocalPos.z * 1.7);
    vec3 albedo = pow(max(pigment * panel, vec3(0.0)), vec3(2.0));
    float nv = max(dot(n, v), 0.0);
    float nl = max(dot(n, sun), 0.0);
    vec3 r = reflect(-v, n);
    float fres = pow(1.0 - nv, 4.0);
    float rough = isGlass ? 0.12 : isRock ? 0.82 : 0.38;
    float specPow = mix(48.0, 10.0, rough);
    float spec = pow(max(dot(n, normalize(v + sun)), 0.0), specPow) * (0.3 + specPow * 0.03);
    vec3 fill = mix(fillCol, vec3(0.08, 0.11, 0.18), 0.5 + 0.5 * n.y);
    vec3 env = mix(fillCol, vec3(0.03, 0.05, 0.11), smoothstep(-0.3, 0.2, r.y))
      + keyCol * pow(max(dot(r, sun), 0.0), 8.0) * 0.65;
    vec3 f0 = isGlass ? vec3(0.42) : isRock ? vec3(0.02) : vec3(0.07) + albedo * 0.16;
    vec3 fresCol = mix(f0, vec3(0.9), fres);
    col = albedo * (fill + keyCol * nl) + fresCol * (env * (1.15 - rough * 0.5) + keyCol * spec * nl);
    if (isGlass) {
      float film = pow(1.0 - nv, 2.4);
      col += mix(vec3(0.18, 0.58, 0.92), vec3(1.05, 0.68, 0.35), film) * (0.28 + film * 0.72);
    }
    col += vMark.x * vec3(1.25, 0.18, 0.03);
    col += vMark.w * vec3(0.95, 0.55, 0.22);
  }

  float haze = 1.0 - exp(-dist * 0.000048);
  col = mix(col, vec3(0.04, 0.07, 0.12) + tint * 0.035, haze);
  fragColor = vec4(aces(col * uKeyExp.w * 1.1), 1.0);
}`;

const FX_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP0W;
layout(location=1) in vec4 aP1K;
layout(location=2) in vec4 aCol;

uniform mat4 uVP;
uniform vec4 uEyeTime;
uniform vec4 uCamRightAspect;
uniform vec4 uCamUpFov;

out vec2 vUv;
out vec4 vCol;
out float vKind;

void main() {
  vec2 quad[6] = vec2[6](
    vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
    vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0)
  );
  vec2 q = quad[gl_VertexID];
  vec3 p0 = aP0W.xyz;
  float w = aP0W.w;
  vec3 p1 = aP1K.xyz;
  float kind = aP1K.w;
  vec3 camR = uCamRightAspect.xyz;
  vec3 camU = uCamUpFov.xyz;

  vec3 wp;
  if (abs(kind - 1.0) < 0.25) {
    vec3 seg = p1 - p0;
    vec3 viewDir = uEyeTime.xyz - (p0 + p1) * 0.5;
    vec3 side = normalize(cross(seg, viewDir) + camU * 0.0001);
    vec3 along = q.x > 0.0 ? p1 : p0;
    wp = along + side * (q.y * w);
  } else if (abs(kind - 5.0) < 0.25) {
    wp = p0 + camR * (q.x * w) + camU * (q.y * w * 0.065);
  } else {
    wp = p0 + camR * (q.x * w) + camU * (q.y * w);
  }

  vUv = q;
  vCol = aCol;
  vKind = kind;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const FX_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vCol;
in float vKind;
out vec4 fragColor;

void main() {
  float l = length(vUv);
  int k = int(floor(vKind + 0.5));
  vec3 c = vec3(0.0);
  float a = 0.0;

  if (k == 0) {
    float g = exp(-l * l * 6.5) * 0.52 + exp(-l * l * 34.0) * 0.85;
    c = vCol.rgb * g;
    a = g * vCol.a;
  } else if (k == 1) {
    float r = abs(vUv.y);
    float g = exp(-r * r * 7.0) * 0.35 + exp(-r * r * 52.0) * 0.95;
    float endFade = 1.0 - smoothstep(0.72, 1.0, abs(vUv.x));
    c = vCol.rgb * g * endFade;
    a = g * endFade * vCol.a;
  } else if (k == 2 || k == 4) {
    float ring = exp(-abs(l - 0.82) * 34.0) + 0.22 * exp(-abs(l - 0.82) * 9.0);
    float core = k == 4 ? 0.14 * (1.0 - smoothstep(0.0, 0.85, l)) : 0.0;
    c = vCol.rgb * (ring + core);
    a = (ring + core) * vCol.a;
  } else if (k == 3) {
    if (l > 1.0) discard;
    float edge = 1.0 - smoothstep(0.2, 1.0, l);
    float hot = exp(-l * l * 5.0);
    c = vCol.rgb * (edge * 0.85 + hot * 1.4);
    a = edge * vCol.a;
  } else {
    float flare = exp(-abs(vUv.y) * 9.0) * pow(clamp(1.0 - abs(vUv.x), 0.0, 1.0), 2.0);
    c = vCol.rgb * flare;
    a = flare * vCol.a;
  }

  vec3 mapped = c / (vec3(1.0) + c * 0.32);
  fragColor = vec4(mapped, clamp(a, 0.0, 1.0));
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL2 createShader failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown';
    gl.deleteShader(sh);
    throw new Error(`Shader error: ${log}`);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram();
  if (!p) throw new Error('WebGL2 createProgram failed');
  const v = compileShader(gl, gl.VERTEX_SHADER, vs);
  const f = compileShader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) || 'unknown';
    gl.deleteProgram(p);
    throw new Error(`Program link error: ${log}`);
  }
  return p;
}

export class WebGL2Renderer implements RendererBackend {
  public readonly backendName = 'WebGL2' as const;
  public readonly useWgpuProjection = false;
  public readonly isSoftwareGpu: boolean;

  private gl: WebGL2RenderingContext;
  private skyProg: WebGLProgram;
  private hullProg: WebGLProgram;
  private fxProg: WebGLProgram;
  private skyVao: WebGLVertexArrayObject;
  private hullVao: WebGLVertexArrayObject;
  private fxVao: WebGLVertexArrayObject;
  private vertBuf: WebGLBuffer;
  private instBuf: WebGLBuffer;
  private fxBuf: WebGLBuffer;
  private ranges: ModelRange[] = [];

  private skyLoc: Record<string, WebGLUniformLocation | null> = {};
  private hullLoc: Record<string, WebGLUniformLocation | null> = {};
  private fxLoc: Record<string, WebGLUniformLocation | null> = {};

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    let rendererStr = String(gl.getParameter(gl.RENDERER) || '');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererStr += ' ' + String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    }
    this.isSoftwareGpu = /swiftshader|llvmpipe|software|mesa offscreen|basic render/i.test(rendererStr);
    this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
    this.hullProg = createProgram(gl, HULL_VS, HULL_FS);
    this.fxProg = createProgram(gl, FX_VS, FX_FS);

    for (const k of ['uInvRot', 'uEyeTime', 'uSunSector', 'uPlanetSlip', 'uKeyExp', 'uFillImpact', 'uTintBoost', 'uCamRightAspect']) {
      this.skyLoc[k] = gl.getUniformLocation(this.skyProg, k);
    }
    for (const k of ['uVP', 'uEyeTime', 'uSunSector', 'uKeyExp', 'uFillImpact', 'uTintBoost']) {
      this.hullLoc[k] = gl.getUniformLocation(this.hullProg, k);
    }
    for (const k of ['uVP', 'uEyeTime', 'uCamRightAspect', 'uCamUpFov']) {
      this.fxLoc[k] = gl.getUniformLocation(this.fxProg, k);
    }

    this.skyVao = gl.createVertexArray()!;
    this.hullVao = gl.createVertexArray()!;
    this.fxVao = gl.createVertexArray()!;
    this.vertBuf = gl.createBuffer()!;
    this.instBuf = gl.createBuffer()!;
    this.fxBuf = gl.createBuffer()!;

    // Setup Hull VAO
    gl.bindVertexArray(this.hullVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    for (let j = 0; j < 5; j++) {
      gl.enableVertexAttribArray(4 + j);
      gl.vertexAttribPointer(4 + j, 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, j * 16);
      gl.vertexAttribDivisor(4 + j, 1);
    }

    // Setup FX VAO
    gl.bindVertexArray(this.fxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxBuf);
    for (let j = 0; j < 3; j++) {
      gl.enableVertexAttribArray(j);
      gl.vertexAttribPointer(j, 4, gl.FLOAT, false, FX_FLOATS * 4, j * 16);
      gl.vertexAttribDivisor(j, 1);
    }
    gl.bindVertexArray(null);
  }

  public static tryCreate(canvas: HTMLCanvasElement): WebGL2Renderer | null {
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      if (!gl) return null;
      return new WebGL2Renderer(gl);
    } catch {
      return null;
    }
  }

  public uploadMeshes(vertices: Float32Array, ranges: ModelRange[]): void {
    this.ranges = ranges;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertBuf);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  }

  public resize(width: number, height: number): void {
    this.gl.viewport(0, 0, Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
  }

  public render(uniforms: Float32Array, instances: Float32Array, drawCalls: Uint32Array, fx: Float32Array): void {
    const gl = this.gl;
    const vp = uniforms.subarray(0, 16);
    const invRot = uniforms.subarray(16, 32);

    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clearDepth(1.0);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // 1. Sky
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(this.skyLoc.uInvRot, false, invRot);
    gl.uniform4f(this.skyLoc.uEyeTime, uniforms[32], uniforms[33], uniforms[34], uniforms[35]);
    gl.uniform4f(this.skyLoc.uSunSector, uniforms[36], uniforms[37], uniforms[38], uniforms[39]);
    gl.uniform4f(this.skyLoc.uPlanetSlip, uniforms[40], uniforms[41], uniforms[42], uniforms[43]);
    gl.uniform4f(this.skyLoc.uKeyExp, uniforms[44], uniforms[45], uniforms[46], uniforms[47]);
    gl.uniform4f(this.skyLoc.uFillImpact, uniforms[48], uniforms[49], uniforms[50], uniforms[51]);
    gl.uniform4f(this.skyLoc.uTintBoost, uniforms[52], uniforms[53], uniforms[54], uniforms[55]);
    gl.uniform4f(this.skyLoc.uCamRightAspect, uniforms[56], uniforms[57], uniforms[58], uniforms[59]);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Instanced Hulls
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    if (drawCalls.length > 0 && instances.length > 0) {
      gl.useProgram(this.hullProg);
      gl.uniformMatrix4fv(this.hullLoc.uVP, false, vp);
      gl.uniform4f(this.hullLoc.uEyeTime, uniforms[32], uniforms[33], uniforms[34], uniforms[35]);
      gl.uniform4f(this.hullLoc.uSunSector, uniforms[36], uniforms[37], uniforms[38], uniforms[39]);
      gl.uniform4f(this.hullLoc.uKeyExp, uniforms[44], uniforms[45], uniforms[46], uniforms[47]);
      gl.uniform4f(this.hullLoc.uFillImpact, uniforms[48], uniforms[49], uniforms[50], uniforms[51]);
      gl.uniform4f(this.hullLoc.uTintBoost, uniforms[52], uniforms[53], uniforms[54], uniforms[55]);
      gl.bindVertexArray(this.hullVao);

      for (let i = 0; i + 2 < drawCalls.length; i += 3) {
        const model = drawCalls[i];
        const firstInst = drawCalls[i + 1];
        const instCount = drawCalls[i + 2];
        const range = this.ranges[model];
        if (range && range.vertexCount > 0 && instCount > 0) {
          const slice = instances.subarray(firstInst * INSTANCE_FLOATS, (firstInst + instCount) * INSTANCE_FLOATS);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
          gl.bufferData(gl.ARRAY_BUFFER, slice, gl.STREAM_DRAW);
          gl.drawArraysInstanced(gl.TRIANGLES, range.vertexStart, range.vertexCount, instCount);
        }
      }
    }

    // 3. Instanced Additive FX
    const fxCount = Math.floor(fx.length / FX_FLOATS);
    if (fxCount > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(this.fxProg);
      gl.uniformMatrix4fv(this.fxLoc.uVP, false, vp);
      gl.uniform4f(this.fxLoc.uEyeTime, uniforms[32], uniforms[33], uniforms[34], uniforms[35]);
      gl.uniform4f(this.fxLoc.uCamRightAspect, uniforms[56], uniforms[57], uniforms[58], uniforms[59]);
      gl.uniform4f(this.fxLoc.uCamUpFov, uniforms[60], uniforms[61], uniforms[62], uniforms[63]);
      gl.bindVertexArray(this.fxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxBuf);
      gl.bufferData(gl.ARRAY_BUFFER, fx, gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, fxCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.bindVertexArray(null);
  }

  public dispose(): void {
    const gl = this.gl;
    gl.deleteBuffer(this.vertBuf);
    gl.deleteBuffer(this.instBuf);
    gl.deleteBuffer(this.fxBuf);
    gl.deleteVertexArray(this.skyVao);
    gl.deleteVertexArray(this.hullVao);
    gl.deleteVertexArray(this.fxVao);
    gl.deleteProgram(this.skyProg);
    gl.deleteProgram(this.hullProg);
    gl.deleteProgram(this.fxProg);
  }
}
