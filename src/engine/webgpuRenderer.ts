import { FX_FLOATS, INSTANCE_FLOATS, ModelRange, RendererBackend } from './wasmBridge';

const SKY_WGSL = /* wgsl */ `
struct SceneUniforms {
  vp: mat4x4<f32>,
  invRot: mat4x4<f32>,
  eyeTime: vec4<f32>,
  sunSector: vec4<f32>,
  planetSlip: vec4<f32>,
  keyExp: vec4<f32>,
  fillImpact: vec4<f32>,
  tintBoost: vec4<f32>,
  camRightAspect: vec4<f32>,
  camUpFov: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: SceneUniforms;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out: VSOut;
  out.pos = vec4<f32>(p[vid], 0.9999, 1.0);
  out.ndc = p[vid];
  return out;
}

fn hash3(p: vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn gyroid(p: vec3<f32>) -> f32 {
  return dot(sin(p), cos(p.yzx));
}

fn fbm(p: vec3<f32>) -> f32 {
  let g1 = gyroid(p);
  let g2 = gyroid(p * 2.13 + vec3<f32>(g1 * 0.75, -g1 * 0.5, 1.7));
  let g3 = gyroid(p * 4.45 + vec3<f32>(-g2 * 0.45, 2.3, g1 * 0.6));
  return clamp(0.5 + 0.24 * g1 + 0.13 * g2 + 0.065 * g3, 0.0, 1.0);
}

fn aces(c: vec3<f32>) -> vec3<f32> {
  let x = max(vec3<f32>(0.0), c);
  let t = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(t, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
  let rd = normalize(
    u.invRot[0].xyz * in.ndc.x +
    u.invRot[1].xyz * in.ndc.y +
    u.invRot[2].xyz
  );
  let sun = normalize(u.sunSector.xyz);
  let sector = i32(round(u.sunSector.w));
  let planet = u.planetSlip.xyz;
  let slip = u.planetSlip.w;
  let t = u.eyeTime.w;
  let tint = u.tintBoost.xyz;

  // Deep space + Milky Way band + crisp stars
  let g = normalize(rd + vec3<f32>(0.28 * rd.y, -0.28 * rd.x, 0.0));
  let band = exp(-abs(g.y - 0.18) * 3.8);
  let nebN = fbm(g * 3.2);
  var col = vec3<f32>(0.0025, 0.004, 0.01) + mix(vec3<f32>(0.025, 0.06, 0.14), tint * 0.11, smoothstep(0.32, 0.72, nebN)) * band * (0.35 + nebN * 1.45);

  let sc = floor(rd * 260.0);
  let sh = hash3(sc);
  if (sh > 0.992) {
    let center = normalize(sc + 0.5);
    let d = length(rd - center) * 260.0;
    let br = exp(-d * d * 24.0) * (sh - 0.992) * 190.0;
    let starTint = mix(vec3<f32>(0.72, 0.86, 1.0), vec3<f32>(1.0, 0.85, 0.65), fract(sh * 91.7));
    col += starTint * br;
  }
  let sc2 = floor(rd * 130.0);
  let sh2 = hash3(sc2 + 19.3);
  if (sh2 > 0.995) {
    let center2 = normalize(sc2 + 0.5);
    let d2 = length(rd - center2) * 130.0;
    col += vec3<f32>(0.9, 0.95, 1.0) * exp(-d2 * d2 * 18.0) * (sh2 - 0.995) * 210.0;
  }

  // Procedural Planetary Orb (Earth / Mars / Jupiter / Saturn)
  let dt = dot(planet, rd);
  let orbitN = normalize(vec3<f32>(0.331, 0.877, 0.347));
  if (dt > 0.0) {
    let b = length(rd * dt - planet);
    let rimCol = select(
      select(
        select(vec3<f32>(0.16, 0.48, 0.92), vec3<f32>(0.95, 0.34, 0.12), sector == 1),
        vec3<f32>(0.98, 0.74, 0.45),
        sector == 2
      ),
      vec3<f32>(0.92, 0.82, 0.58),
      sector == 3
    );
    let limb = exp(-abs(b - 1.0) / 0.008);
    let dusk = clamp(dot(normalize(dt * rd - planet), sun) * 1.9 + 0.28, 0.03, 1.0);
    if (b > 1.0) {
      col += rimCol * (limb * 1.1 + pow(limb, 0.28) * 0.18) * dusk * smoothstep(0.0, 0.28, dt);
    } else {
      let h = sqrt(max(0.0, 1.0 - b * b));
      let n = normalize((dt - h) * rd - planet);
      let ndl = dot(n, sun);
      let light = vec3<f32>(1.14, 0.99, 0.88);
      var surf = vec3<f32>(0.2, 0.3, 0.5);

      if (sector == 0) {
        // Earth: continents, deep ocean, clouds, specular sun glint, night city lights
        let cont = fbm(n * 3.1 + vec3<f32>(1.2, 0.4, -0.8));
        let land = smoothstep(0.49, 0.56, cont);
        let ocean = mix(vec3<f32>(0.025, 0.09, 0.24), vec3<f32>(0.05, 0.18, 0.36), fbm(n * 6.0));
        let ground = mix(vec3<f32>(0.11, 0.24, 0.10), vec3<f32>(0.36, 0.31, 0.22), smoothstep(0.55, 0.78, cont));
        let polar = smoothstep(0.76, 0.88, abs(n.y) + (cont - 0.5) * 0.18);
        var albedo = mix(mix(ocean, ground, land), vec3<f32>(0.85, 0.91, 0.96), polar);
        let cl = smoothstep(0.45, 0.72, fbm(n * 5.2 + vec3<f32>(t * 0.003, 0.0, -t * 0.002)));
        let spec = pow(max(dot(reflect(rd, n), sun), 0.0), 64.0) * (1.0 - land) * (1.0 - cl) * 0.65;
        surf = albedo * light * (max(0.0, ndl) * 1.15 + 0.03) + vec3<f32>(spec) * light;
        surf = mix(surf, vec3<f32>(0.92, 0.96, 1.0) * (max(ndl, 0.0) * 0.82 + 0.03), cl * 0.82);
        let cityN = fbm(n * 18.0);
        let city = smoothstep(0.64, 0.78, cityN) * land * (1.0 - polar) * (1.0 - smoothstep(-0.22, 0.05, ndl)) * (1.0 - cl * 0.6);
        surf += vec3<f32>(1.8, 0.95, 0.36) * city * 0.9;
      } else if (sector == 1) {
        // Mars: rusted canyons, dust basins, polar ice cap
        let m1 = fbm(n * 4.2);
        let m2 = fbm(n * 11.0 + vec3<f32>(m1 * 1.4));
        var albedo = mix(vec3<f32>(0.38, 0.13, 0.06), vec3<f32>(0.74, 0.34, 0.16), smoothstep(0.32, 0.74, m1 * 0.7 + m2 * 0.3));
        albedo = mix(albedo, vec3<f32>(0.85, 0.82, 0.78), smoothstep(0.84, 0.94, abs(n.y)));
        surf = albedo * light * (max(0.0, ndl) * 1.2 + 0.035);
      } else if (sector == 2) {
        // Jupiter: turbulent zonal bands + crimson storm eye
        let turb = fbm(n * 6.5) * 0.24;
        let lat = n.y * 11.0 + turb * 4.2;
        let band1 = 0.5 + 0.5 * sin(lat);
        let band2 = 0.5 + 0.5 * cos(lat * 2.1 + fbm(n * 9.0) * 2.0);
        var albedo = mix(vec3<f32>(0.76, 0.64, 0.50), vec3<f32>(0.54, 0.32, 0.21), band1);
        albedo = mix(albedo, vec3<f32>(0.86, 0.78, 0.66), band2 * 0.38);
        let storm = exp(-dot(n - normalize(vec3<f32>(0.25, -0.32, 0.91)), n - normalize(vec3<f32>(0.25, -0.32, 0.91))) * 32.0);
        albedo = mix(albedo, vec3<f32>(0.82, 0.27, 0.16), storm * 0.85);
        surf = albedo * light * (max(0.0, ndl) * 1.18 + 0.03);
      } else {
        // Saturn: silky golden-ochre bands + ring shadow on sphere
        let lat = dot(n, orbitN) * 14.0 + fbm(n * 5.0) * 0.7;
        let b1 = 0.5 + 0.5 * sin(lat);
        let albedo = mix(vec3<f32>(0.78, 0.68, 0.48), vec3<f32>(0.55, 0.46, 0.31), b1 * 0.65);
        var ringSh = 1.0;
        let uRay = -dot(n, orbitN) / max(abs(dot(sun, orbitN)), 0.001) * sign(dot(sun, orbitN));
        if (uRay > 0.0) {
          let rdist = (length(n + sun * uRay) - 1.16) / 1.18;
          if (rdist > 0.0 && rdist < 1.0) {
            let cassini = smoothstep(0.56, 0.59, rdist) * (1.0 - smoothstep(0.62, 0.66, rdist));
            ringSh = 1.0 - 0.72 * (1.0 - cassini);
          }
        }
        surf = albedo * light * (max(0.0, ndl) * 1.15 * ringSh + 0.03);
      }

      let haze = pow(1.0 - h, 3.0);
      let dawn = mix(rimCol, vec3<f32>(1.0, 0.36, 0.14), 0.62 * exp(-abs(ndl) * 12.0));
      surf = mix(surf, dawn * (0.42 * dusk + 0.04), haze * 0.74);
      surf += dawn * limb * (1.12 * dusk + 0.02);
      col = surf;
    }
  }

  // Saturn planetary rings
  if (sector == 3) {
    let denom = dot(rd, orbitN);
    let safeD = select(max(0.0001, denom), min(-0.0001, denom), denom < 0.0);
    let at = dot(planet, orbitN) / safeD;
    let p = rd * at - planet;
    let rb = (length(p) - 1.16) / 1.18;
    let pDt = dot(planet, rd);
    let pH = 1.0 - dot(planet, planet) + pDt * pDt;
    let cover = pDt - sqrt(max(0.0, pH));
    if (at > 0.0 && rb > 0.0 && rb < 1.0 && (pH < 0.0 || cover <= 0.0 || at < cover)) {
      let off = dot(sun, -p);
      let shadow = select(1.0, smoothstep(0.97, 1.04, length(p + sun * off)), off > 0.0);
      let fine = 0.55 + 0.45 * sin(rb * 95.0) * cos(rb * 37.0);
      let cassini = 1.0 - smoothstep(0.56, 0.585, rb) * (1.0 - smoothstep(0.625, 0.65, rb)) * 0.92;
      let edgeFade = smoothstep(0.0, 0.08, rb) * (1.0 - smoothstep(0.90, 1.0, rb));
      let ringAlpha = clamp((0.42 + 0.45 * fine) * cassini * edgeFade, 0.0, 0.92);
      let ringCol = mix(vec3<f32>(0.62, 0.54, 0.42), vec3<f32>(0.92, 0.84, 0.70), fine) * (0.06 + 0.94 * shadow);
      col = mix(col, ringCol, ringAlpha);
    }
  }

  // Sun disc & corona glare
  let sDist = length(rd - sun);
  col += vec3<f32>(1.0, 0.82, 0.58) * (0.00052 / (sDist * sDist + 0.00035) + 0.055 * exp(-sDist * 4.2) + 8.0 * exp(-sDist * 80.0));

  // Hyperspace slipstream vortex
  if (slip > 0.01) {
    let sp = vec2<f32>(in.ndc.x * u.camRightAspect.w, in.ndc.y);
    let rad = max(0.02, length(sp));
    let az = atan2(sp.y, sp.x);
    let streak = 0.5 + 0.5 * sin(az * 14.0 + 0.25 / rad - t * 18.0);
    let vortex = mix(vec3<f32>(0.02, 0.14, 0.42), vec3<f32>(0.18, 0.88, 1.0), streak) * (0.35 + 0.65 / (rad * 3.0 + 0.2));
    col = mix(col, vortex, slip);
  }

  // Vignette & damage red pulse
  let vr = dot(in.ndc * 0.5, in.ndc * 0.5);
  col *= 1.0 - 0.48 * vr;
  col += u.fillImpact.w * vr * vec3<f32>(1.1, 0.08, 0.03);
  return vec4<f32>(aces(col * u.keyExp.w * 1.08), 1.0);
}
`;

const HULL_WGSL = /* wgsl */ `
struct SceneUniforms {
  vp: mat4x4<f32>,
  invRot: mat4x4<f32>,
  eyeTime: vec4<f32>,
  sunSector: vec4<f32>,
  planetSlip: vec4<f32>,
  keyExp: vec4<f32>,
  fillImpact: vec4<f32>,
  tintBoost: vec4<f32>,
  camRightAspect: vec4<f32>,
  camUpFov: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: SceneUniforms;

struct VSIn {
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) surf: f32,
  @location(4) m0: vec4<f32>,
  @location(5) m1: vec4<f32>,
  @location(6) m2: vec4<f32>,
  @location(7) m3: vec4<f32>,
  @location(8) mark: vec4<f32>,
};

struct VSOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNorm: vec3<f32>,
  @location(2) localPos: vec3<f32>,
  @location(3) baseCol: vec3<f32>,
  @location(4) surf: f32,
  @location(5) mark: vec4<f32>,
};

@vertex
fn vs_main(in: VSIn) -> VSOut {
  let model = mat4x4<f32>(in.m0, in.m1, in.m2, in.m3);
  let wp = (model * vec4<f32>(in.pos, 1.0)).xyz;
  let nMat = mat3x3<f32>(in.m0.xyz, in.m1.xyz, in.m2.xyz);
  var out: VSOut;
  out.clip = u.vp * vec4<f32>(wp, 1.0);
  out.worldPos = wp;
  out.worldNorm = normalize(nMat * in.norm);
  out.localPos = in.pos;
  out.baseCol = in.color;
  out.surf = in.surf;
  out.mark = in.mark;
  return out;
}

fn aces(c: vec3<f32>) -> vec3<f32> {
  let x = max(vec3<f32>(0.0), c);
  let t = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(t, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
  let eye = u.eyeTime.xyz;
  let t = u.eyeTime.w;
  let sun = normalize(u.sunSector.xyz);
  let sector = i32(round(u.sunSector.w));
  let keyCol = u.keyExp.xyz;
  let fillCol = u.fillImpact.xyz;
  let tint = u.tintBoost.xyz;

  let toEye = eye - in.worldPos;
  let dist = length(toEye);
  let v = toEye / max(dist, 0.001);
  var n = normalize(in.worldNorm);
  if (dot(n, v) < 0.0) {
    n = -n;
  }

  var col = vec3<f32>(0.0);
  if (in.surf > 0.0) {
    let pulse = select(1.0, 0.94 + 0.12 * sin(42.0 * t + in.worldPos.z), in.surf > 6.0);
    col = in.baseCol * in.surf * pulse * in.mark.z;
  } else {
    let isGlass = in.surf < -0.5 && in.surf > -1.5;
    let isRock = in.surf < -2.5;
    var pigment = in.baseCol;
    let variant = fract(in.mark.y);
    let modelId = i32(floor(in.mark.y));

    // Hero spacecraft 4-livery procedural paint system
    if (modelId < 3 && !isGlass && variant > 0.45) {
      let q = in.localPos;
      let ax = abs(q.x);
      let luma = dot(pigment, vec3<f32>(0.31, 0.56, 0.13));
      let isTrim = pigment.r > pigment.g * 1.7 || pigment.g > pigment.r * 1.9;
      if (luma > 0.38 || isTrim) {
        let diag = ax * 0.9 + q.z * 0.31;
        if (variant < 0.58) {
          // NOCTURNE: deep cobalt & electric cyan chevrons
          let stripe = 1.0 - smoothstep(0.18, 0.32, abs(diag - 5.2));
          let shell = mix(vec3<f32>(0.09, 0.17, 0.28), vec3<f32>(0.18, 0.82, 1.0), stripe);
          pigment = select(shell, vec3<f32>(0.24, 0.62, 0.92), isTrim);
        } else if (variant < 0.70) {
          // VERMILION: racing crimson & cream rally band
          let band = 1.0 - smoothstep(0.42, 0.56, abs(diag - 4.7));
          let shell = mix(vec3<f32>(0.84, 0.13, 0.08), vec3<f32>(0.96, 0.92, 0.80), band);
          pigment = select(shell, vec3<f32>(0.94, 0.68, 0.22), isTrim);
        } else {
          // WHITEOUT: arctic titanium camo + cobalt band
          let cell = fract(sin(dot(floor(q * 1.5), vec3<f32>(12.9898, 78.233, 37.719))) * 43758.5453);
          var shell = mix(vec3<f32>(0.94, 0.98, 1.0), vec3<f32>(0.48, 0.64, 0.74), step(0.62, cell));
          shell = mix(shell, vec3<f32>(0.14, 0.28, 0.64), 1.0 - smoothstep(0.22, 0.34, abs(diag - 6.2)));
          pigment = select(shell, vec3<f32>(0.11, 0.22, 0.44), isTrim);
        }
      }
    }

    if (isRock && sector == 3) {
      let iceMix = smoothstep(-0.3, 0.5, sin(in.localPos.x * 4.5 + in.localPos.y * 3.1));
      pigment = mix(vec3<f32>(0.22, 0.32, 0.44), vec3<f32>(0.82, 0.91, 0.96), iceMix);
    }

    // Subtle procedural armor panel variation
    let panel = 0.92 + 0.08 * sin(in.localPos.x * 1.9) * cos(in.localPos.z * 1.7);
    let albedo = pow(max(pigment * panel, vec3<f32>(0.0)), vec3<f32>(2.0));
    let nv = max(dot(n, v), 0.0);
    let nl = max(dot(n, sun), 0.0);
    let r = reflect(-v, n);
    let fres = pow(1.0 - nv, 4.0);
    let rough = select(select(0.38, 0.82, isRock), 0.12, isGlass);
    let specPow = mix(48.0, 10.0, rough);
    let hVec = normalize(v + sun);
    let spec = pow(max(dot(n, hVec), 0.0), specPow) * (0.3 + specPow * 0.03);
    let fill = mix(fillCol, vec3<f32>(0.08, 0.11, 0.18), 0.5 + 0.5 * n.y);
    let env = mix(fillCol, vec3<f32>(0.03, 0.05, 0.11), smoothstep(-0.3, 0.2, r.y))
      + keyCol * pow(max(dot(r, sun), 0.0), 8.0) * 0.65;
    let f0 = select(select(vec3<f32>(0.07) + albedo * 0.16, vec3<f32>(0.02), isRock), vec3<f32>(0.42), isGlass);
    let fresCol = mix(f0, vec3<f32>(0.9), fres);

    col = albedo * (fill + keyCol * nl) + fresCol * (env * (1.15 - rough * 0.5) + keyCol * spec * nl);
    if (isGlass) {
      let film = pow(1.0 - nv, 2.4);
      col += mix(vec3<f32>(0.18, 0.58, 0.92), vec3<f32>(1.05, 0.68, 0.35), film) * (0.28 + film * 0.72);
    }
    col += in.mark.x * vec3<f32>(1.25, 0.18, 0.03);
    col += in.mark.w * vec3<f32>(0.95, 0.55, 0.22);
  }

  let haze = 1.0 - exp(-dist * 0.000048);
  col = mix(col, vec3<f32>(0.04, 0.07, 0.12) + tint * 0.035, haze);
  return vec4<f32>(aces(col * u.keyExp.w * 1.1), 1.0);
}
`;

const FX_WGSL = /* wgsl */ `
struct SceneUniforms {
  vp: mat4x4<f32>,
  invRot: mat4x4<f32>,
  eyeTime: vec4<f32>,
  sunSector: vec4<f32>,
  planetSlip: vec4<f32>,
  keyExp: vec4<f32>,
  fillImpact: vec4<f32>,
  tintBoost: vec4<f32>,
  camRightAspect: vec4<f32>,
  camUpFov: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: SceneUniforms;

struct FXIn {
  @builtin(vertex_index) vid: u32,
  @location(0) p0w: vec4<f32>,
  @location(1) p1k: vec4<f32>,
  @location(2) col: vec4<f32>,
};

struct FXOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) col: vec4<f32>,
  @location(2) kind: f32,
};

@vertex
fn vs_main(in: FXIn) -> FXOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, 1.0)
  );
  let q = quad[in.vid];
  let p0 = in.p0w.xyz;
  let w = in.p0w.w;
  let p1 = in.p1k.xyz;
  let kind = in.p1k.w;
  let eye = u.eyeTime.xyz;
  let camR = u.camRightAspect.xyz;
  let camU = u.camUpFov.xyz;

  var wp = p0;
  if (abs(kind - 1.0) < 0.25) {
    // Oriented line/beam/trail from p0 to p1
    let seg = p1 - p0;
    let viewDir = eye - (p0 + p1) * 0.5;
    let side = normalize(cross(seg, viewDir) + camU * 0.0001);
    let along = select(p0, p1, q.x > 0.0);
    wp = along + side * (q.y * w);
  } else if (abs(kind - 5.0) < 0.25) {
    // Anamorphic horizontal lens flare
    wp = p0 + camR * (q.x * w) + camU * (q.y * w * 0.065);
  } else {
    // Camera-facing sprite (glow, ring, fireball, EMP)
    wp = p0 + camR * (q.x * w) + camU * (q.y * w);
  }

  var out: FXOut;
  out.clip = u.vp * vec4<f32>(wp, 1.0);
  out.uv = q;
  out.col = in.col;
  out.kind = kind;
  return out;
}

@fragment
fn fs_main(in: FXOut) -> @location(0) vec4<f32> {
  let uv = in.uv;
  let l = length(uv);
  let k = i32(round(in.kind));
  var c = vec3<f32>(0.0);
  var a = 0.0;

  if (k == 0) {
    let g = exp(-l * l * 6.5) * 0.52 + exp(-l * l * 34.0) * 0.85;
    c = in.col.rgb * g;
    a = g * in.col.a;
  } else if (k == 1) {
    let r = abs(uv.y);
    let g = exp(-r * r * 7.0) * 0.35 + exp(-r * r * 52.0) * 0.95;
    let endFade = 1.0 - smoothstep(0.72, 1.0, abs(uv.x));
    c = in.col.rgb * g * endFade;
    a = g * endFade * in.col.a;
  } else if (k == 2 || k == 4) {
    let ring = exp(-abs(l - 0.82) * 34.0) + 0.22 * exp(-abs(l - 0.82) * 9.0);
    let core = select(0.0, 0.14 * (1.0 - smoothstep(0.0, 0.85, l)), k == 4);
    c = in.col.rgb * (ring + core);
    a = (ring + core) * in.col.a;
  } else if (k == 3) {
    if (l > 1.0) { discard; }
    let edge = 1.0 - smoothstep(0.2, 1.0, l);
    let hot = exp(-l * l * 5.0);
    c = in.col.rgb * (edge * 0.85 + hot * 1.4);
    a = edge * in.col.a;
  } else {
    let flare = exp(-abs(uv.y) * 9.0) * pow(clamp(1.0 - abs(uv.x), 0.0, 1.0), 2.0);
    c = in.col.rgb * flare;
    a = flare * in.col.a;
  }

  // Soft tone-compression so additive FX stay vivid without clipping harshly
  let mapped = c / (vec3<f32>(1.0) + c * 0.32);
  return vec4<f32>(mapped, clamp(a, 0.0, 1.0));
}
`;

export class WebGPURenderer implements RendererBackend {
  public readonly backendName = 'WebGPU' as const;
  public readonly useWgpuProjection = true;

  private device: GPUDevice;
  private ctx: GPUCanvasContext;
  private format: GPUTextureFormat;
  private uniformBuf: GPUBuffer;
  private uniformBindGroup: GPUBindGroup;
  private skyPipe: GPURenderPipeline;
  private hullPipe: GPURenderPipeline;
  private fxPipe: GPURenderPipeline;

  private vertexBuf: GPUBuffer | null = null;
  private instanceBuf: GPUBuffer;
  private fxBuf: GPUBuffer;
  private depthTex: GPUTexture | null = null;
  private ranges: ModelRange[] = [];
  private width = 1;
  private height = 1;
  private maxInstFloats = 1200 * INSTANCE_FLOATS;
  private maxFxFloats = 4000 * FX_FLOATS;

  private constructor(device: GPUDevice, ctx: GPUCanvasContext, format: GPUTextureFormat) {
    this.device = device;
    this.ctx = ctx;
    this.format = format;

    this.uniformBuf = device.createBuffer({
      size: 64 * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.instanceBuf = device.createBuffer({
      size: this.maxInstFloats * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.fxBuf = device.createBuffer({
      size: this.maxFxFloats * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });

    const bgl = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
    });
    this.uniformBindGroup = device.createBindGroup({
      layout: bgl,
      entries: [{ binding: 0, resource: { buffer: this.uniformBuf } }],
    });
    const pipeLayout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });

    const skyMod = device.createShaderModule({ code: SKY_WGSL });
    this.skyPipe = device.createRenderPipeline({
      layout: pipeLayout,
      vertex: { module: skyMod, entryPoint: 'vs_main' },
      fragment: { module: skyMod, entryPoint: 'fs_main', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
    });

    const hullMod = device.createShaderModule({ code: HULL_WGSL });
    this.hullPipe = device.createRenderPipeline({
      layout: pipeLayout,
      vertex: {
        module: hullMod,
        entryPoint: 'vs_main',
        buffers: [
          {
            arrayStride: 40,
            stepMode: 'vertex',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
              { shaderLocation: 2, offset: 24, format: 'float32x3' },
              { shaderLocation: 3, offset: 36, format: 'float32' },
            ],
          },
          {
            arrayStride: INSTANCE_FLOATS * 4,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 4, offset: 0, format: 'float32x4' },
              { shaderLocation: 5, offset: 16, format: 'float32x4' },
              { shaderLocation: 6, offset: 32, format: 'float32x4' },
              { shaderLocation: 7, offset: 48, format: 'float32x4' },
              { shaderLocation: 8, offset: 64, format: 'float32x4' },
            ],
          },
        ],
      },
      fragment: { module: hullMod, entryPoint: 'fs_main', targets: [{ format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    const fxMod = device.createShaderModule({ code: FX_WGSL });
    this.fxPipe = device.createRenderPipeline({
      layout: pipeLayout,
      vertex: {
        module: fxMod,
        entryPoint: 'vs_main',
        buffers: [
          {
            arrayStride: FX_FLOATS * 4,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x4' },
              { shaderLocation: 1, offset: 16, format: 'float32x4' },
              { shaderLocation: 2, offset: 32, format: 'float32x4' },
            ],
          },
        ],
      },
      fragment: {
        module: fxMod,
        entryPoint: 'fs_main',
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    });
  }

  public static async tryCreate(canvas: HTMLCanvasElement): Promise<WebGPURenderer | null> {
    if (typeof navigator === 'undefined' || !('gpu' in navigator) || !navigator.gpu) {
      return null;
    }
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      const ctx = canvas.getContext('webgpu');
      if (!ctx) return null;
      const format = navigator.gpu.getPreferredCanvasFormat();
      ctx.configure({ device, format, alphaMode: 'opaque' });
      return new WebGPURenderer(device, ctx, format);
    } catch {
      return null;
    }
  }

  public uploadMeshes(vertices: Float32Array, ranges: ModelRange[]): void {
    this.ranges = ranges;
    this.vertexBuf?.destroy();
    const byteLen = Math.max(40, vertices.byteLength);
    this.vertexBuf = this.device.createBuffer({
      size: byteLen,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.vertexBuf, 0, vertices.buffer, vertices.byteOffset, vertices.byteLength);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height && this.depthTex) return;
    this.width = w;
    this.height = h;
    this.depthTex?.destroy();
    this.depthTex = this.device.createTexture({
      size: [w, h],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }

  public render(uniforms: Float32Array, instances: Float32Array, drawCalls: Uint32Array, fx: Float32Array): void {
    if (!this.depthTex || !this.vertexBuf) return;

    this.device.queue.writeBuffer(this.uniformBuf, 0, uniforms.buffer, uniforms.byteOffset, 64 * 4);

    if (instances.length > 0) {
      if (instances.length > this.maxInstFloats) {
        this.maxInstFloats = Math.ceil(instances.length * 1.5);
        this.instanceBuf.destroy();
        this.instanceBuf = this.device.createBuffer({
          size: this.maxInstFloats * 4,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      this.device.queue.writeBuffer(this.instanceBuf, 0, instances.buffer, instances.byteOffset, instances.byteLength);
    }

    const fxCount = Math.floor(fx.length / FX_FLOATS);
    if (fxCount > 0) {
      if (fx.length > this.maxFxFloats) {
        this.maxFxFloats = Math.ceil(fx.length * 1.5);
        this.fxBuf.destroy();
        this.fxBuf = this.device.createBuffer({
          size: this.maxFxFloats * 4,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      this.device.queue.writeBuffer(this.fxBuf, 0, fx.buffer, fx.byteOffset, fx.byteLength);
    }

    let view: GPUTextureView;
    try {
      view = this.ctx.getCurrentTexture().createView();
    } catch {
      this.ctx.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });
      view = this.ctx.getCurrentTexture().createView();
    }

    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0.01, g: 0.02, b: 0.04, a: 1 },
        },
      ],
      depthStencilAttachment: {
        view: this.depthTex.createView(),
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    });

    // 1. Procedural Planetary & Milky Way Sky
    pass.setPipeline(this.skyPipe);
    pass.setBindGroup(0, this.uniformBindGroup);
    pass.draw(3, 1, 0, 0);

    // 2. Instanced PBR Spacecraft & Capital Hulls
    if (drawCalls.length > 0 && instances.length > 0) {
      pass.setPipeline(this.hullPipe);
      pass.setBindGroup(0, this.uniformBindGroup);
      pass.setVertexBuffer(0, this.vertexBuf);
      pass.setVertexBuffer(1, this.instanceBuf);
      for (let i = 0; i + 2 < drawCalls.length; i += 3) {
        const model = drawCalls[i];
        const firstInst = drawCalls[i + 1];
        const instCount = drawCalls[i + 2];
        const range = this.ranges[model];
        if (range && range.vertexCount > 0 && instCount > 0) {
          pass.draw(range.vertexCount, instCount, range.vertexStart, firstInst);
        }
      }
    }

    // 3. Single-Draw-Call Instanced Additive FX
    if (fxCount > 0) {
      pass.setPipeline(this.fxPipe);
      pass.setBindGroup(0, this.uniformBindGroup);
      pass.setVertexBuffer(0, this.fxBuf);
      pass.draw(6, fxCount, 0, 0);
    }

    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  public dispose(): void {
    this.vertexBuf?.destroy();
    this.instanceBuf.destroy();
    this.fxBuf.destroy();
    this.uniformBuf.destroy();
    this.depthTex?.destroy();
  }
}
