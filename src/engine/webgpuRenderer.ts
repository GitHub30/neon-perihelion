import {
  DEFLECTOR_FLOATS,
  FX_FLOATS,
  INSTANCE_FLOATS,
  ModelRange,
  RendererBackend,
  UNIFORM_FLOATS,
} from './wasmBridge';
import {
  buildDeflectorSphereVertices,
  TextureKey,
  TextureStreamer,
} from './textureLoader';

const FRAME_UNIFORM_BYTES = UNIFORM_FLOATS * 4; // 704 bytes (44 x vec4)
const SHADOW_SLOT_STRIDE = 256; // WebGPU minUniformBufferOffsetAlignment
const GLOW_SLOT_STRIDE = 256;

const COMMON_UNIFORMS_WGSL = /* wgsl */ `
struct FrameUniforms {
  vp: mat4x4<f32>,
  inv_vp_rot: mat4x4<f32>,
  shadow1: mat4x4<f32>,
  shadow2: mat4x4<f32>,
  eye_time: vec4<f32>,
  sun_sector: vec4<f32>,
  planet_slip: vec4<f32>,
  moon_exposure: vec4<f32>,
  key_impact: vec4<f32>,
  fill_boost: vec4<f32>,
  tint_shock: vec4<f32>,
  cam_right_aspect: vec4<f32>,
  cam_up_near: vec4<f32>,
  optics_info: vec4<f32>,
  post_info: vec4<f32>,
  lamps: array<vec4<f32>, 8>,
  flare: array<vec4<f32>, 8>,
  extra: vec4<f32>,
};
`;

const MIP_WGSL = /* wgsl */ `
struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};
@vertex fn vs(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: VSOut;
  o.pos = vec4<f32>(p[vid], 0.0, 1.0);
  o.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return o;
}
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSamp: sampler;
@fragment fn fs(in: VSOut) -> @location(0) vec4<f32> {
  return textureSample(srcTex, srcSamp, in.uv);
}
`;

const SHADOW_WGSL = /* wgsl */ `
struct ShadowUniform {
  vp: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> sh: ShadowUniform;

struct VIn {
  @location(0) pos: vec3<f32>,
  @location(4) m0: vec4<f32>,
  @location(5) m1: vec4<f32>,
  @location(6) m2: vec4<f32>,
  @location(7) m3: vec4<f32>,
};

@vertex fn vs(v: VIn) -> @builtin(position) vec4<f32> {
  let model = mat4x4<f32>(v.m0, v.m1, v.m2, v.m3);
  return sh.vp * model * vec4<f32>(v.pos, 1.0);
}
`;

const HULL_WGSL = /* wgsl */ `
${COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> u: FrameUniforms;
@group(1) @binding(0) var sampRepeat: sampler;
@group(1) @binding(1) var sampClamp: sampler;
@group(1) @binding(2) var sampShadow: sampler_comparison;
@group(1) @binding(3) var platesTex: texture_2d<f32>;
@group(1) @binding(4) var fieldTex: texture_2d<f32>;
@group(1) @binding(5) var stencilsTex: texture_2d<f32>;
@group(1) @binding(6) var terrainTex: texture_2d<f32>;
@group(1) @binding(7) var spaceMapTex: texture_2d<f32>;
@group(1) @binding(8) var depth1Tex: texture_depth_2d;
@group(1) @binding(9) var depth2Tex: texture_depth_2d;

struct VIn {
  @location(0) p: vec3<f32>,
  @location(1) n: vec3<f32>,
  @location(2) c: vec3<f32>,
  @location(3) surface: f32,
  @location(4) m0: vec4<f32>,
  @location(5) m1: vec4<f32>,
  @location(6) m2: vec4<f32>,
  @location(7) m3: vec4<f32>,
  @location(8) mark: vec4<f32>,
};

struct VOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) pos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) base: vec3<f32>,
  @location(3) objectPt: vec4<f32>,
  @location(4) objectN: vec3<f32>,
  @location(5) tile: vec2<f32>,
  @location(6) @interpolate(flat) kind: f32,
  @location(7) @interpolate(flat) flags: vec4<f32>,
};

@vertex fn vs(v: VIn) -> VOut {
  let model = mat4x4<f32>(v.m0, v.m1, v.m2, v.m3);
  let wp = (model * vec4<f32>(v.p, 1.0)).xyz;
  let nmat = mat3x3<f32>(v.m0.xyz, v.m1.xyz, v.m2.xyz);
  let wn = normalize(nmat * v.n);
  let a = abs(v.n);
  var uv_proj = v.p.xy;
  if (a.y >= a.x && a.y >= a.z) {
    uv_proj = v.p.xz;
  } else if (a.x > a.z) {
    uv_proj = v.p.zy;
  }
  var scale = v.mark.y;
  if (v.mark.y >= 16.0) {
    scale = 0.0063;
  } else if (v.mark.y >= 10.0) {
    scale = 0.048;
  }

  var o: VOut;
  o.pos = wp;
  o.normal = wn;
  o.base = v.c;
  o.objectPt = vec4<f32>(v.p, v.n.y);
  o.objectN = v.n;
  o.tile = uv_proj * scale;
  o.kind = v.surface;
  o.flags = v.mark;
  o.clip_pos = u.vp * vec4<f32>(wp, 1.0);
  return o;
}

fn pano(v: vec3<f32>) -> vec2<f32> {
  return vec2<f32>(atan2(v.z, v.x) / 6.2831853 + 0.5, acos(clamp(v.y, -1.0, 1.0)) / 3.14159265);
}

fn reflectSky(ray: vec3<f32>, dir: vec3<f32>) -> vec3<f32> {
  let stars = textureSampleLevel(spaceMapTex, sampRepeat, pano(ray), 1.8).rgb;
  let sphere = u.planet_slip.xyz;
  let plane = dot(ray, sphere);
  let tang = plane * ray - sphere;
  let disc = length(tang);
  let h = sqrt(max(0.0, 1.0 - disc * disc));
  let n = normalize(tang - ray * h);
  let ground = textureSampleLevel(terrainTex, sampRepeat, pano(n) + vec2<f32>(0.35, 0.0), 3.45).rgb;
  let s = max(0.0, dot(n, dir));
  let planet = ground * ground * (0.114 + 0.94 * s) + vec3<f32>(0.023, 0.057, 0.126);
  let sky = vec3<f32>(0.004, 0.009, 0.022) + stars * stars * 0.96;
  let visibility = smoothstep(0.0, 0.23, plane);
  var col = mix(sky, planet, visibility * (1.0 - smoothstep(0.977, 1.021, disc)));
  col += visibility * exp(-abs(disc - 1.0) * 49.0) * vec3<f32>(0.34, 0.58, 0.91) * (0.36 + s);
  let glint = max(dot(ray, dir), 0.0);
  col += vec3<f32>(1.42, 1.11, 0.8) * (pow(glint, 13.0) * 0.5 + pow(glint, 152.0) * 4.0 + pow(glint, 773.0) * 26.0);
  return col;
}

fn shadowOcclusion(p: vec3<f32>, n: vec3<f32>) -> f32 {
  let c1 = u.shadow1 * vec4<f32>(p + n * 0.045, 1.0);
  let uv1 = vec2<f32>(c1.x * 0.5 + 0.5, 0.5 - c1.y * 0.5);
  let z1 = c1.z;
  let in1 = min(uv1.x, uv1.y) > 0.003 && max(uv1.x, uv1.y) < 0.997 && z1 > 0.0 && z1 < 1.0;

  let ref1 = clamp(z1 - 0.00045, 0.0, 1.0);
  let pcf1 = (
    textureSampleCompareLevel(depth1Tex, sampShadow, uv1 + vec2<f32>(0.00039, 0.00026), ref1) +
    textureSampleCompareLevel(depth1Tex, sampShadow, uv1 + vec2<f32>(-0.00026, 0.00039), ref1) +
    textureSampleCompareLevel(depth1Tex, sampShadow, uv1 + vec2<f32>(0.00026, -0.00039), ref1) +
    textureSampleCompareLevel(depth1Tex, sampShadow, uv1 + vec2<f32>(-0.00039, -0.00026), ref1)
  ) * 0.25;

  let c2 = u.shadow2 * vec4<f32>(p + n * 0.65, 1.0);
  let uv2 = vec2<f32>(c2.x * 0.5 + 0.5, 0.5 - c2.y * 0.5);
  let z2 = c2.z;
  let in2 = min(uv2.x, uv2.y) > 0.001 && max(uv2.x, uv2.y) < 0.999 && z2 > 0.0 && z2 < 1.0;
  let pcf2 = textureSampleCompareLevel(depth2Tex, sampShadow, uv2, clamp(z2 - 0.00085, 0.0, 1.0));

  if (in1) { return pcf1; }
  if (in2) { return pcf2; }
  return 1.0;
}

@fragment fn fs(in: VOut) -> @location(0) vec4<f32> {
  // Compute ALL screen-space derivatives & texture samples in uniform control flow first
  let dx = dpdx(in.pos);
  let dy = dpdy(in.pos);
  let ux = dpdx(in.tile);
  let uy = dpdy(in.tile);
  let obj_fw = length(fwidth(in.objectPt.xyz));

  let tex = textureSample(platesTex, sampRepeat, in.tile);
  let macro_tex = textureSample(platesTex, sampRepeat, in.tile * 0.173 + vec2<f32>(0.31, 0.17));
  var grit = textureSample(fieldTex, sampRepeat, in.tile * 2.58);
  let dirt_field = textureSample(fieldTex, sampRepeat, in.tile * 0.78).b;

  // Triplanar rock texture (evaluated unconditionally via sampleLevel for WGSL uniformity)
  let rp = in.objectPt.xyz * 0.96;
  var na = abs(in.objectN);
  na = na * na; na = na * na;
  na = na / max(dot(na, vec3<f32>(1.0)), 0.0001);
  let rx = textureSampleLevel(fieldTex, sampRepeat, rp.zy, 0.5);
  let ry = textureSampleLevel(fieldTex, sampRepeat, rp.xz, 0.5);
  let rz = textureSampleLevel(fieldTex, sampRepeat, rp.xy, 0.5);
  var rock_grit = rx * na.x + ry * na.y + rz * na.z;
  let rock_fine = textureSampleLevel(fieldTex, sampRepeat, rp.xy * 4.3 + vec2<f32>(rp.z), 0.5).rg;
  rock_grit = vec4<f32>(mix(rock_grit.rg, rock_fine, 0.38), rock_grit.b, rock_grit.a);

  let eye = u.eye_time.xyz;
  let t = u.eye_time.w;
  let sun = u.sun_sector.xyz;
  let zone = i32(round(u.sun_sector.w));
  let keyCol = u.key_impact.xyz;
  let fillCol = u.fill_boost.xyz;
  let tint = u.tint_shock.xyz;

  var v = eye - in.pos;
  let dist = length(v);
  v = v / max(0.001, dist);
  var n = normalize(in.normal);
  if (dot(n, v) < 0.0) { n = -n; }

  let T = dx * uy.y - dy * ux.y;
  let B = dy * ux.x - dx * uy.x;
  let det = ux.x * uy.y - ux.y * uy.x;
  let signD = select(-1.0, 1.0, det >= 0.0);

  let model = i32(floor(in.flags.y)) - 10;
  let craft = in.flags.y >= 10.0 && in.flags.y < 16.0;
  let rock = in.kind < -2.5;
  let window = in.kind < -0.5 && in.kind > -1.5;

  // Stencils atlas sample (unconditional via clamp sampler)
  let m_clamped = clamp(model, 0, 2);
  let atlas_uv = in.objectPt.xz * 0.025 + vec2<f32>(0.25) + vec2<f32>(f32(m_clamped % 2), f32(m_clamped / 2)) * 0.5;
  var art = textureSample(stencilsTex, sampClamp, atlas_uv);

  var col = vec3<f32>(0.0);
  if (in.kind > 0.0) {
    let fire = select(1.0, 0.96 + 0.11 * sin(43.0 * t + in.pos.z), in.kind > 8.0);
    col = in.base * in.kind * fire * in.flags.z;
  } else {
    if (rock) {
      grit = rock_grit;
    }
    let norm2 = select((tex.rg - 0.5) * select(0.92, 0.66, craft), (grit.xy - 0.5) * 1.94, rock);
    if (!window) {
      let tb_len = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-18));
      n = normalize(n + (T * norm2.x + B * norm2.y) * signD * tb_len);
    }
    let r = reflect(-v, n);
    let nv = max(dot(n, v), 0.0);
    let nl = max(dot(n, sun), 0.0);
    var rough = select(select(clamp(0.39 + (tex.a - 0.5) * 0.6, 0.2, 0.77), 0.11, window), 0.81, rock);
    let fres = pow(1.0 - nv, 4.0);
    let oc_raw = shadowOcclusion(in.pos, n);
    let oc = select(0.0, oc_raw, nl > 0.001);
    var ao = select(select(clamp(tex.b * 1.57 + 0.11, 0.12, 1.14), 1.0, window), 0.355 + 0.99 * grit.b, rock);
    let dirt = smoothstep(0.32, 0.91, grit.r * 0.71 + dirt_field * 0.54);
    if (!window && !rock) {
      ao *= 1.0 - dirt * 0.31;
    }
    var pigment = in.base;
    if (rock) {
      pigment *= mix(vec3<f32>(0.72, 0.74, 0.78), vec3<f32>(1.16, 1.12, 1.09), smoothstep(0.16, 0.83, grit.a));
    }
    if (model >= 6 && model < 15 && !window) {
      let panel = smoothstep(0.32, 0.73, macro_tex.b);
      let patina = smoothstep(0.15, 0.71, grit.a);
      let accent = fract(in.flags.y);
      ao = mix(1.0, ao, 0.54) * (0.71 + 0.41 * panel);
      rough = clamp(0.38 + 0.39 * (tex.a - 0.5) + 0.27 * (macro_tex.a - 0.5) - 0.044 * patina, 0.29, 0.71);
      let ally_cap = model == 6 || model == 9 || model == 10;
      let solid = select(vec3<f32>(0.795, 0.735, 0.823), vec3<f32>(0.84, 0.9, 0.97), ally_cap);
      pigment *= mix(vec3<f32>(0.76, 0.78, 0.84), solid * 1.14, 0.32 + 0.52 * panel + 0.26 * patina);
      pigment = mix(pigment, pigment.bgr, accent * 0.14);
      let livery = step(0.262, accent);
      if (ally_cap) {
        if (in.base.r > 1.81 * in.base.g && in.base.r > 0.57) {
          pigment = mix(pigment, vec3<f32>(0.153, 0.517, 0.662), livery * 0.86);
        }
        if (model == 9 && in.base.r > 0.66 && in.base.g > 0.46 && in.base.b < 0.29) {
          pigment = mix(pigment, vec3<f32>(0.882, 0.346, 0.16), livery);
        }
      } else if (model == 7 || model == 11) {
        if (in.base.r > in.base.g * 1.89) {
          pigment = mix(pigment, vec3<f32>(0.827, 0.352, 0.125), livery * 0.66);
        }
      }
    }
    if (rock && zone == 3) {
      let inclusion = smoothstep(0.18, 0.81, grit.a * 0.6 + grit.g * 0.43);
      pigment = mix(vec3<f32>(0.175, 0.263, 0.364), vec3<f32>(0.851, 0.927, 0.956), inclusion);
      rough = mix(0.23, 0.62, grit.b);
    }
    if (craft && !window) {
      ao = mix(1.0, ao, 0.61);
      let variant = fract(in.flags.y);
      if (variant > 0.46 && model < 3) {
        let q = in.objectPt.xyz;
        let x = abs(q.x);
        let value = dot(in.base, vec3<f32>(0.31, 0.56, 0.13));
        let trim = select(
          select(in.base.r > in.base.b * 1.8 && in.base.g > 0.42, in.base.g > in.base.r * 2.33, model == 1),
          in.base.r > in.base.g * 1.95,
          model == 0
        );
        let body = value > 0.521 || (model == 2 && in.base.g > in.base.r && in.base.g > in.base.b * 1.12 && in.base.g > 0.323);
        if (body || trim) {
          let shade = select(clamp(0.55 + 0.58 * value, 0.55, 1.09), 0.98, trim);
          let w = clamp(obj_fw * 0.68, 0.008, 0.134);
          let diagonal = x * 0.91 + q.z * 0.31 + q.y * 0.13;
          if (variant < 0.57) {
            let wedge = abs(q.z - x * 0.57 + 3.61 - f32(model) * 0.68);
            let slash = 1.0 - smoothstep(0.147 - w, 0.147 + w, abs(diagonal - 6.12));
            let twin = 1.0 - smoothstep(0.068 - w, 0.068 + w, abs(diagonal - 5.62));
            var shell = mix(vec3<f32>(0.09, 0.159, 0.254), vec3<f32>(0.243, 0.352, 0.46), smoothstep(2.44, 2.48, wedge));
            shell = mix(shell, vec3<f32>(0.367, 0.658, 0.866), 1.0 - smoothstep(0.097, 0.134, abs(wedge - 2.47)));
            shell = mix(shell, vec3<f32>(0.139, 0.823, 1.0), max(slash, twin));
            pigment = select(shell, vec3<f32>(0.258, 0.557, 0.82), trim) * shade;
            rough *= 0.71;
          } else if (variant < 0.69) {
            let lane = abs(diagonal - 4.84 - 0.18 * f32(model));
            let chk_sum = floor((q.z + 0.17) * 2.1) + floor(x * 2.1);
            let flag = chk_sum - 2.0 * floor(chk_sum * 0.5);
            let check = smoothstep(6.28 - w, 6.28 + w, x) * mix(flag, 0.5, smoothstep(0.059, 0.18, w));
            var shell = mix(vec3<f32>(0.854, 0.117, 0.067), vec3<f32>(0.343, 0.033, 0.073), smoothstep(2.46, 2.54, x + 0.31 * q.z));
            shell = mix(shell, vec3<f32>(0.95, 0.91, 0.783), 1.0 - smoothstep(0.49 - w, 0.49 + w, lane));
            shell = mix(shell, vec3<f32>(0.06, 0.092, 0.123), check);
            pigment = select(shell, vec3<f32>(0.929, 0.683, 0.233), trim) * shade;
            rough *= 0.83;
          } else {
            let grid = floor(q * vec3<f32>(1.81, 1.65, 1.32));
            let cell = fract(dot(grid, vec3<f32>(0.731, 0.461, 0.622)) + floor(grid.x * 0.48) * 0.311 + floor(grid.z * 0.333) * 0.83);
            let panelMask = smoothstep(0.11, 0.58, q.y + 0.46 * q.x * 0.21 - 0.24 * q.z);
            var shell = mix(vec3<f32>(0.937, 0.984, 1.0), vec3<f32>(0.486, 0.636, 0.718), step(0.63, cell) * panelMask);
            shell = mix(shell, vec3<f32>(0.246, 0.388, 0.55), step(0.858, cell) * panelMask);
            shell = mix(shell, vec3<f32>(0.13, 0.246, 0.602), 1.0 - smoothstep(0.153 - w, 0.153 + w, abs(diagonal - 7.14)));
            pigment = select(shell, vec3<f32>(0.089, 0.188, 0.375), trim) * shade;
          }
        }
      } else if (variant > 0.06) {
        if (model == 0 && in.base.r > in.base.g * 2.1) {
          pigment = select(select(vec3<f32>(0.85, 0.21, 0.11), vec3<f32>(0.94, 0.69, 0.19), variant < 0.31), vec3<f32>(0.133, 0.46, 0.71), variant < 0.19);
        }
        if (model == 1 && in.base.g > in.base.r * 2.6) {
          pigment = select(select(vec3<f32>(0.22, 0.77, 0.72), vec3<f32>(0.66, 0.89, 0.84), variant < 0.31), vec3<f32>(0.27, 0.51, 0.93), variant < 0.19);
        }
        if (model == 2 && in.base.r > 0.64 && in.base.b > 0.36) {
          pigment *= select(vec3<f32>(0.91, 1.0, 1.16), vec3<f32>(0.79, 0.87, 1.25), variant < 0.19);
        }
        if (model >= 3) {
          pigment *= vec3<f32>(0.79 + variant * 1.16, 0.72 + variant, 1.0);
        }
      }
      let edge = smoothstep(0.083, 0.29, length(tex.rg - 0.5));
      let wear = edge * smoothstep(0.51, 0.76, grit.g) * 0.72;
      pigment = mix(pigment, vec3<f32>(0.67, 0.66, 0.64), wear);
      if (model >= 0 && model <= 2 && in.objectPt.y > -0.935) {
        var art_rgb = art.rgb;
        if (variant > 0.46 && variant < 0.69 && dot(art_rgb, vec3<f32>(0.333)) < 0.4) {
          art_rgb = mix(art_rgb, vec3<f32>(0.776, 0.862, 0.922), 0.83);
        }
        pigment = mix(pigment, art_rgb, art.a * smoothstep(0.38, 0.86, in.objectPt.w) * (0.991 - 0.63 * wear));
      }
    }

    let albedo = pow(max(pigment, vec3<f32>(0.0)), vec3<f32>(2.08)) * ao;
    let fill = mix(fillCol, vec3<f32>(0.066, 0.089, 0.145), 0.5 + 0.5 * n.y);
    var env = mix(fillCol, vec3<f32>(0.018, 0.032, 0.085), smoothstep(-0.35, 0.14, r.y));
    env += keyCol * (pow(max(dot(r, sun), 0.0), 8.0) * 0.89 + 0.42 * exp(-abs(r.y + 0.17) * 10.0));
    let power = 1.55 / pow(rough, 3.35);
    let spec = select(select(vec3<f32>(0.056) + albedo * 0.12, vec3<f32>(0.39), window), vec3<f32>(0.018), rock);
    let f = mix(spec, vec3<f32>(0.87), fres);
    let highlight = pow(max(dot(normalize(v + sun), n), 0.0), power) * (0.25 + power * 0.041);
    col = albedo * (fill + keyCol * nl * oc) * ao + f * (env * (1.2 - rough * 0.51) + keyCol * highlight * nl * oc) * ao;
    col += vec3<f32>(0.025, 0.047, 0.096) * pow(max(dot(n, normalize(vec3<f32>(-0.52, 0.65, 0.45))), 0.0), 3.0) * (0.55 + albedo) * ao;

    // 8 dynamic HDR point lights (hero nozzles & explosions)
    let lightCount = i32(u.optics_info.w);
    for (var i = 0; i < 8; i++) {
      if (i >= lightCount) { break; }
      let lp = u.lamps[i];
      var l = lp.xyz - in.pos;
      let d2 = max(dot(l, l), 0.0001);
      if (d2 * lp.w * lp.w >= 1.0) { continue; }
      let lum = max(0.0, 1.0 - sqrt(d2) * lp.w);
      l *= inverseSqrt(d2);
      let shine = pow(max(dot(r, l), 0.0), mix(54.0, 8.0, rough));
      col += u.flare[i].rgb * lum * lum * (albedo * (0.13 + max(dot(n, l), 0.0)) + f * (0.18 + shine * 4.0));
    }

    if (window) {
      let mirror = reflectSky(r, sun);
      let film = pow(1.0 - clamp(nv, 0.0, 1.0), 2.53);
      let coat = mix(vec3<f32>(0.25, 0.68, 0.98), vec3<f32>(1.12, 0.719, 0.43), film);
      let inside = vec3<f32>(0.004, 0.011, 0.022) + vec3<f32>(0.032, 0.119, 0.16) * pow(grit.g, 2.2) * (0.25 + 0.74 * nl);
      let z_off = select(select(2.48, 3.12, model == 2), 2.84, model == 1);
      let frame = exp(-pow(abs(in.objectPt.z + z_off) * 4.0, 2.0));
      col = inside * (1.0 - 0.68 * frame) + mirror * coat * (0.54 + film * 0.8) * (0.57 + 0.43 * oc);
      col += vec3<f32>(0.12, 0.28, 0.51) * film + vec3<f32>(0.159, 0.096, 0.035) * pow(film, 6.0);
      col += vec3<f32>(0.159, 0.551, 0.827) * 0.082 * exp(-abs(in.objectPt.x) * 6.0) * smoothstep(0.5, 0.82, grit.g);
    }

    if (in.kind < -1.5 && !rock) {
      let deck_c = select(vec3<f32>(0.86, 0.29, 0.056), vec3<f32>(0.098, 0.37, 0.89), zone == 2);
      col += deck_c * (1.5 * pow(max(0.0, cos(in.pos.x * 0.484)), 35.0) + 0.06) * (0.11 + pow(1.0 - nv, 2.0)) * ao;
    }

    col += in.flags.x * vec3<f32>(0.93, 0.095, 0.009) * (0.28 + grit.x * grit.x);
    col += in.flags.w * vec3<f32>(0.88, 0.47, 0.153);
  }

  let haze = 1.0 - exp(-dist * 0.000054);
  col = mix(col, vec3<f32>(0.052, 0.089, 0.148) * 0.72 + tint * 0.03, haze);
  return vec4<f32>(max(col, vec3<f32>(0.0)), 1.0);
}
`;

const SKY_WGSL = /* wgsl */ `
${COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> u: FrameUniforms;
@group(1) @binding(0) var sampRepeat: sampler;
@group(1) @binding(1) var sampClamp: sampler;
@group(1) @binding(2) var starsTex: texture_2d<f32>;
@group(1) @binding(3) var baseTex: texture_2d<f32>;
@group(1) @binding(4) var cloudTex: texture_2d<f32>;
@group(1) @binding(5) var nightTex: texture_2d<f32>;
@group(1) @binding(6) var lunaTex: texture_2d<f32>;
@group(1) @binding(7) var fieldTex: texture_2d<f32>;
@group(1) @binding(8) var beltTex: texture_2d<f32>;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
  @location(1) uv: vec2<f32>,
};

@vertex fn vs(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: VSOut;
  o.pos = vec4<f32>(p[vid], 1.0, 1.0);
  o.ndc = p[vid];
  o.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return o;
}

const PI: f32 = 3.14159265;
const ORBIT_NORMAL: vec3<f32> = vec3<f32>(0.331042, 0.877458, 0.346642);

fn polar(v: vec3<f32>) -> vec2<f32> {
  return vec2<f32>(atan2(v.z, v.x) / (2.0 * PI) + 0.5, acos(clamp(v.y, -1.0, 1.0)) / PI);
}

fn orb(rd: vec3<f32>, center: vec3<f32>, radius: f32, bg: vec3<f32>, small: bool, sector: i32, sun: vec3<f32>, t: f32) -> vec3<f32> {
  let dt = dot(center, rd);
  if (dt <= 0.0) { return bg; }
  let b = length(rd * dt - center) / radius;
  let at = select(0.0062, 0.002, small);
  let limb = exp(-abs(b - 1.0) / at);
  var rim = vec3<f32>(0.99, 0.72, 0.43);
  if (small) {
    rim = vec3<f32>(0.15, 0.19, 0.26);
  } else if (sector == 0) {
    rim = vec3<f32>(0.14, 0.42, 0.84);
  } else if (sector == 1) {
    rim = vec3<f32>(0.94, 0.32, 0.108);
  }
  let light = vec3<f32>(1.12, 0.976, 0.86);
  let dusk = clamp(dot(normalize(dt * rd - center), sun) * 1.9 + 0.26, 0.026, 1.0);
  if (b > 1.0) {
    return bg + rim * (limb * 1.08 + pow(limb, 0.26) * 0.178) * dusk * smoothstep(0.0, 0.29, dt);
  }
  let h = sqrt(max(0.0, 1.0 - b * b));
  let n = normalize((dt - radius * h) * rd - center);
  let ndl = dot(n, sun);
  var st = polar(normalize(vec3<f32>(n.y + 0.25 * n.x, n.z * 0.76 - n.x * 0.65, n.x * 0.76 + n.z * 0.65)));
  if (small) {
    st.x += 0.68;
  } else if (sector == 0) {
    st.x += 0.32;
  } else if (sector == 1) {
    st.x += 0.4;
  } else {
    st.x += 0.29;
  }
  if (sector == 3 && !small) {
    let axis = normalize(ORBIT_NORMAL);
    let equator = normalize(cross(axis, vec3<f32>(0.0, 0.0, 1.0)));
    st = polar(vec3<f32>(dot(n, equator), dot(n, axis), dot(n, cross(equator, axis))));
  }
  if (sector == 2 && !small) {
    st = polar(normalize(n + vec3<f32>(-n.y * 0.32, n.x * 0.32, 0.0))) + vec2<f32>(0.65, 0.0);
  }

  let albedo = select(
    textureSampleLevel(baseTex, sampRepeat, st, 0.0).rgb,
    textureSampleLevel(lunaTex, sampRepeat, st, 0.0).rrr,
    small
  );
  var col = pow(albedo, vec3<f32>(2.1)) * light * (max(0.0, ndl) * 1.16 + 0.025);
  if (small) {
    return col * 0.63 + vec3<f32>(0.008, 0.01, 0.019);
  }
  if (sector == 0) {
    let cq = st + vec2<f32>(t * 0.000044, 0.005);
    let uv2 = vec2<f32>(cq.x * 6.0 + 0.123, 0.50 + 0.30 * sin(cq.y * 21.71 + 1.66));
    let breakup = textureSampleLevel(cloudTex, sampRepeat, uv2, 0.0).r;
    var cl = textureSampleLevel(cloudTex, sampRepeat, cq, 0.0).r * 0.66 + breakup * 0.63;
    let sh = textureSampleLevel(cloudTex, sampRepeat, cq + vec2<f32>(0.00027, -0.00053), 0.0).r * 0.83
           + textureSampleLevel(cloudTex, sampRepeat, uv2 + vec2<f32>(0.0021, -0.0033), 0.0).r * 0.54;
    let micro = textureSampleLevel(fieldTex, sampRepeat, cq * vec2<f32>(32.0, 16.0), 0.0).r;
    cl = clamp(cl * (0.7 + micro * 0.54), 0.0, 1.0);
    let spec = pow(max(dot(reflect(rd, n), sun), 0.0), 83.0) * (0.34 + 0.46 * smoothstep(0.02, 0.2, albedo.b - albedo.r));
    let city = textureSampleLevel(nightTex, sampRepeat, st, 0.0).rgb;
    col *= vec3<f32>(0.39, 0.46, 0.66);
    col += vec3<f32>(0.008, 0.028, 0.069) * (ndl * 0.55 + 0.57) + spec * light * 0.4;
    col *= 1.0 - sh * 0.67;
    col = mix(col, vec3<f32>(0.9, 0.957, 1.0) * (max(ndl, 0.0) * 0.66 + 0.022) * (0.77 + 0.23 * cl), cl);
    col += city * city * vec3<f32>(2.17, 1.06, 0.41) * (1.0 - smoothstep(-0.24, 0.06, ndl)) * (1.0 - cl * 0.66);
    col += vec3<f32>(0.0018, 0.003, 0.007);
  } else {
    let detail = textureSampleLevel(fieldTex, sampRepeat, st * vec2<f32>(27.0, 13.0), 0.0).rgb;
    col *= 0.66 + 0.42 * detail.g;
    col += vec3<f32>(0.012, 0.009, 0.009);
  }
  if (sector == 3) {
    let axis = normalize(ORBIT_NORMAL);
    let ru = -dot(n, axis) / dot(sun, axis);
    let shade = (length(n + sun * ru) - 1.115) / 1.211;
    if (ru > 0.0 && shade > 0.0 && shade < 1.0) {
      col *= 1.0 - 0.86 * textureSampleLevel(beltTex, sampClamp, vec2<f32>(shade, 0.5), 2.0).a;
    }
    col += vec3<f32>(0.002, 0.011, 0.025) * (1.0 - max(ndl, 0.0));
  }
  let haze = pow(1.0 - h, 3.0);
  let dawn = mix(rim, vec3<f32>(1.0, 0.32, 0.115), 0.64 * exp(-abs(ndl) * 13.0));
  col = mix(col, dawn * (0.41 * dusk + 0.036), haze * 0.76);
  col += dawn * limb * (1.16 * dusk + 0.014);
  return col;
}

@fragment fn fs(in: VSOut) -> @location(0) vec4<f32> {
  let rd = normalize((u.inv_vp_rot * vec4<f32>(in.ndc, 1.0, 1.0)).xyz);
  let sun = u.sun_sector.xyz;
  let sector = i32(round(u.sun_sector.w));
  let planet = u.planet_slip.xyz;
  let slip = u.planet_slip.w;
  let moon = u.moon_exposure.xyz;
  let tint = u.tint_shock.xyz;
  let t = u.eye_time.w;

  // Saturn ring derivative computed in uniform control flow
  let axis = normalize(ORBIT_NORMAL);
  let denom = dot(rd, axis);
  let safe_denom = select(max(0.00001, denom), min(-0.00001, denom), denom < 0.0);
  let ring_at = dot(planet, axis) / safe_denom;
  let ring_p = rd * ring_at - planet;
  let ring_b = (length(ring_p) - 1.115) / 1.211;
  let ring_lod = clamp(log2(max(0.1, fwidth(ring_b) * 4096.0)), 0.29, 5.6);

  let pp = polar(rd);
  let star = textureSample(starsTex, sampRepeat, pp).rgb;
  let g = normalize(rd + vec3<f32>(0.28 * rd.y, -0.28 * rd.x, 0.0));
  let nu = polar(g) * vec2<f32>(4.0, 2.0);
  let a = textureSample(fieldTex, sampRepeat, nu * 0.5);
  let m = textureSample(fieldTex, sampRepeat, nu + vec2<f32>(a.g, a.a) * 0.23);
  let neb = mix(vec3<f32>(0.026, 0.061, 0.132), tint * 0.103, smoothstep(0.32, 0.72, a.b));
  let stripe = exp(-abs(g.y - 0.23 + a.a * 0.36 - 0.18) * 3.6);
  var col = vec3<f32>(0.0014, 0.0022, 0.0054) + neb * (0.11 + pow(a.r * m.r, 1.5) * 3.3) * stripe;
  col += star * star * (1.3 + star.g * 2.0);

  col = orb(rd, moon, 1.0, col, true, sector, sun, t);
  col = orb(rd, planet, 1.0, col, false, sector, sun, t);

  if (sector == 3) {
    let dt = dot(planet, rd);
    let h = 1.0 - dot(planet, planet) + dt * dt;
    let cover = dt - sqrt(max(0.0, h));
    if (ring_at > 0.0 && ring_b > 0.0 && ring_b < 1.0 && (h < 0.0 || cover <= 0.0 || ring_at < cover)) {
      let off = dot(sun, -ring_p);
      let shadow = select(1.0, smoothstep(0.978, 1.035, length(ring_p + sun * off)), off > 0.0);
      let ring = textureSampleLevel(beltTex, sampClamp, vec2<f32>(ring_b, 0.499), ring_lod);
      let rm = 1.0 - pow(max(0.0, 1.0 - ring.a), clamp(0.84 / abs(denom), 0.4, 3.1));
      let sheen = 0.57 + 0.38 * smoothstep(1.0, 2.9, ring_at);
      var bands = (ring.rgb * vec3<f32>(1.221, 1.056, 0.886) * sheen + 0.034) * (0.037 + 0.96 * shadow);
      bands += vec3<f32>(0.012, 0.028, 0.053) * (1.0 - shadow);
      col = mix(col, bands, rm);
    }
  }

  let s = length(rd - sun);
  col += vec3<f32>(1.0, 0.79, 0.56) * (0.00048 / (s * s + 0.0003) + 0.049 * exp(-s * 4.0) + 12.0 * exp(-s * 90.0) + 35.0 * (1.0 - smoothstep(0.008, 0.011, s)));

  if (slip > 0.0) {
    let screen = vec2<f32>((in.uv.x - 0.5) * 1.77778, 0.5 - in.uv.y);
    let radial = max(0.013, length(screen));
    let azimuth = atan2(screen.y, screen.x) / PI;
    let cur = vec2<f32>(azimuth, 0.067 / radial + t * 0.806);
    let dust = textureSampleLevel(fieldTex, sampRepeat, cur * vec2<f32>(2.5, 0.359), 0.0);
    let vortex = textureSampleLevel(fieldTex, sampRepeat, cur * vec2<f32>(1.5, 0.18) + 0.173 * dust.ra, 0.0);
    let cloud_c = mix(vec3<f32>(0.019, 0.107, 0.352), vec3<f32>(0.027, 0.863, 0.917), pow(vortex.b, 2.6));
    let ripple = 0.9 + 0.35 * sin(0.9 / radial + 11.0 * t + dust.a * 2.7);
    var slip_sky = cloud_c * (0.135 + pow(vortex.r * dust.a, 2.0) * 7.6) * ripple;
    slip_sky += vec3<f32>(0.9, 1.3, 1.6) * 0.00043 / (radial * radial + 0.00012);
    col = mix(col, slip_sky, slip);
  }

  return vec4<f32>(max(col, vec3<f32>(0.0)), 1.0);
}
`;

const FX_WGSL = /* wgsl */ `
${COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> u: FrameUniforms;
@group(1) @binding(0) var sampRepeat: sampler;
@group(1) @binding(1) var fieldTex: texture_2d<f32>;

struct FxIn {
  @location(0) p0_w: vec4<f32>,
  @location(1) p1_k: vec4<f32>,
  @location(2) col: vec4<f32>,
  @location(3) extra: vec4<f32>,
};

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) col: vec4<f32>,
  @location(2) @interpolate(flat) cfg: vec3<f32>,
};

@vertex fn vs(@builtin(vertex_index) vid: u32, inst: FxIn) -> VOut {
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0)
  );
  let c = corners[vid];
  let p0 = inst.p0_w.xyz;
  let w = inst.p0_w.w;
  let p1 = inst.p1_k.xyz;
  let kind = inst.p1_k.w;
  let ratio = max(0.01, inst.extra.z);
  let is_line = (abs(kind - 1.0) < 0.25) || (abs(kind - 2.0) < 0.25) || (abs(kind - 9.0) < 0.25);

  var wp: vec3<f32>;
  if (is_line) {
    let dir = p1 - p0;
    let view = u.eye_time.xyz - p0;
    var side = cross(dir, view);
    let sl = length(side);
    if (sl < 1e-5) {
      side = u.cam_up_near.xyz;
    } else {
      side = side / sl;
    }
    let anchor = select(p0, p1, c.x > 0.0);
    wp = anchor + side * (c.y * w);
  } else {
    wp = p0 + u.cam_right_aspect.xyz * (c.x * w) + u.cam_up_near.xyz * (c.y * w * ratio);
  }

  var o: VOut;
  o.pos = u.vp * vec4<f32>(wp, 1.0);
  o.uv = c;
  o.col = inst.col;
  o.cfg = vec3<f32>(kind, inst.extra.x, inst.extra.y);
  return o;
}

@fragment fn fs(in: VOut) -> @location(0) vec4<f32> {
  let l = length(in.uv);
  let s = in.cfg.y;
  let seed = in.cfg.z;
  let k = i32(round(in.cfg.x));

  if (k == 0) {
    let g = exp(-l * l * 6.0) * 0.42 + exp(-l * l * 37.0) * 0.7;
    return in.col * g;
  }
  if (k == 9) {
    let y = in.uv.y * in.uv.y;
    return in.col * (0.81 * exp(-y * 5.7) + 0.255 * exp(-y * 24.0));
  }
  if (k == 1) {
    let r = abs(in.uv.y);
    let g = exp(-r * r * 7.0) * 0.25 + exp(-r * r * 64.0) * 0.86;
    return vec4<f32>(in.col.rgb * g, in.col.a) * (1.0 - smoothstep(0.67, 1.0, abs(in.uv.x)));
  }
  if (k == 2) {
    // Supersonic Mach-diamond afterburner plume
    let v = clamp(0.5 - 0.5 * in.uv.x, 0.0, 1.0);
    var y = in.uv.y / (0.16 + 0.84 * pow(v, 0.78));
    let m = textureSampleLevel(fieldTex, sampRepeat, in.uv * vec2<f32>(0.19, 0.37) + vec2<f32>(seed - s, 0.1), 0.0).r;
    y += 0.21 * (m - 0.5);
    let diamond = 0.93 + 0.14 * cos(27.0 * v);
    y *= diamond;
    return in.col * (exp(-y * y * 5.0) * 0.82 + exp(-y * y * 32.0) * 1.65) * pow(v, 1.27) * (0.44 + m * 0.91);
  }
  if (k == 3 || k == 4) {
    // Turbulent billowing fire + backlit soot smoke (alpha blended)
    if (l > 1.0) { discard; }
    let q = in.uv * (0.32 - 0.09 * s) + vec2<f32>(seed);
    let a = textureSampleLevel(fieldTex, sampRepeat, q + vec2<f32>(0.0, s * 0.13), 0.0);
    let b = textureSampleLevel(fieldTex, sampRepeat, q * 2.4 + 0.29 * a.gr + vec2<f32>(0.37 * s, -s * 0.3), 0.0);
    let den = (1.0 - l) * 1.32 + 0.58 * (a.r - 0.5) + 0.78 * (b.b - 0.5) + 0.26 * (b.g - 0.5);
    var alpha = smoothstep(0.03, 0.49, den) * (1.0 - smoothstep(0.76, 1.0, l)) * (1.0 - smoothstep(0.46, 1.0, s));
    var heat = clamp(den * 1.16 + 0.62 * b.r - s * 1.83 + 0.056, 0.0, 1.0);
    let plume = textureSampleLevel(fieldTex, sampRepeat, q * 5.62 + b.gb * 0.57 + vec2<f32>(s * 0.43, s * 0.18), 0.0);
    let grit = plume.g * 0.83 + plume.a * 0.17;
    heat = clamp(heat + (grit - 0.52) * 0.48, 0.0, 1.0);
    let flameEdge = pow(clamp((1.0 - s) * (1.0 - l * 0.45) + 0.36 * (plume.r - 0.51), 0.0, 1.0), 1.6);
    let flame = vec3<f32>(3.92, 0.784, 0.049) * pow(heat, 3.0)
              + vec3<f32>(3.7, 2.6, 0.911) * pow(heat, 13.0) * flameEdge
              + vec3<f32>(0.61, 0.067, 0.002) * heat;
    var soot = mix(vec3<f32>(0.026, 0.024, 0.033), vec3<f32>(0.081, 0.071, 0.072), smoothstep(0.29, 0.74, grit + in.uv.y * 0.21)) * (0.33 + a.g * b.r * 2.3);
    soot += exp(-abs(den - 0.24) * 7.0) * vec3<f32>(0.118, 0.081, 0.058) * grit;
    alpha *= 0.79 + 0.21 * smoothstep(0.08, 0.32, den + plume.g - 0.53);
    let rgb = (soot + select(vec3<f32>(0.0), flame, k == 3)) * in.col.rgb;
    return vec4<f32>(rgb, alpha * in.col.a);
  }
  if (k == 5) {
    let g = exp(-abs(l - 0.79) * 52.0) + 0.15 * exp(-abs(l - 0.79) * 13.0);
    return in.col * g;
  }
  // k == 6 horizontal anamorphic flare
  let g = exp(-abs(in.uv.y) * 11.0) * pow(clamp(1.0 - abs(in.uv.x), 0.0, 1.0), 2.0);
  return in.col * g;
}
`;

const DEFLECTOR_WGSL = /* wgsl */ `
${COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> u: FrameUniforms;

struct VIn {
  @location(0) p: vec3<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) color_age: vec4<f32>,
  @location(6) contact_kind: vec4<f32>,
  @location(7) observer_pad: vec4<f32>,
};

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uvw: vec3<f32>,
  @location(1) @interpolate(flat) color_age: vec4<f32>,
  @location(2) @interpolate(flat) contact_kind: vec4<f32>,
  @location(3) @interpolate(flat) observer: vec3<f32>,
};

@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4<f32>(v.m0, v.m1, v.m2, v.m3);
  var o: VOut;
  o.uvw = v.p;
  o.pos = u.vp * m * vec4<f32>(v.p, 1.0);
  o.color_age = v.color_age;
  o.contact_kind = v.contact_kind;
  o.observer = v.observer_pad.xyz;
  return o;
}

fn hexDist(p: vec2<f32>) -> f32 {
  let g = vec2<f32>(1.0, 1.73205);
  let a = p - g * floor(p / g) - g * 0.5;
  let pg = p + g * 0.5;
  let b = pg - g * floor(pg / g) - g * 0.5;
  let d = abs(select(b, a, dot(a, a) < dot(b, b)));
  return 0.5 - max(d.x, dot(d, vec2<f32>(0.5, 0.866025)));
}

@fragment fn fs(in: VOut) -> @location(0) vec4<f32> {
  let n = normalize(in.uvw);
  let kind = i32(round(in.contact_kind.w));
  let k = in.color_age.w;
  let contact = in.contact_kind.xyz;
  let energy = in.color_age.rgb;
  let v = normalize(in.observer - in.uvw);
  let nv = dot(n, v);
  let rim = pow(max(0.0, 1.0 - abs(nv)), 2.83);
  let dist_c = length(n - contact);
  var front = select(1.0, 0.45, nv < 0.0);

  var w = n * n;
  w = w * w;
  w = w / max(0.01, dot(w, vec3<f32>(1.0)));
  let scale = select(select(6.4, 19.0, kind == 2), 11.0, kind == 3);
  let p = n * scale;
  let hatch = vec3<f32>(hexDist(p.yz), hexDist(p.xz), hexDist(p.xy));
  let aa = clamp(length(fwidth(p)) * 0.48, 0.012, 0.24);
  let layer = vec3<f32>(1.0) - smoothstep(vec3<f32>(0.0), vec3<f32>(0.036 + aa), hatch);
  let grid = dot(layer, w) * (0.035 / (0.035 + aa));

  var value = 0.0;
  if (kind == 2) {
    let q = abs(n.y + 0.025 * sin(n.x * 23.0 + k * 5.0) + 0.018 * sin(36.0 * n.z - 4.0 * k));
    let s = 0.5 + 0.44 * cos(49.0 * q - 13.0 * k);
    let c = exp(-q * 31.0) * 0.58 + 0.14 * exp(-abs(q - 0.076) * 97.0);
    value = (rim * (0.59 + 1.36 * grid) + 0.075 * grid + c * s) * pow(max(0.0, 1.0 - k), 1.45);
    front = select(1.0, 0.71, nv < 0.0);
  } else if (kind == 3) {
    let sweep = exp(-abs(n.y - sin(k * 0.83)) * 17.0);
    let seam = pow(abs(sin(4.0 * n.x + 8.0 * n.y - 2.0 * k)), 21.0);
    value = (0.042 * grid + 0.051 * seam + 0.34 * rim + 0.091 * sweep) * (0.81 + 0.12 * sin(2.0 * k) + 0.71 * grid);
  } else {
    let peak = exp(-dist_c * dist_c * 3.4);
    let crest = exp(-abs(dist_c - 1.94 * k) * 14.0);
    let echo = exp(-abs(dist_c - 1.49 * k + 0.27) * 19.0);
    value = ((0.16 + grid * 2.1) * peak + (0.19 + 0.52 * grid) * crest + 0.156 * echo + rim * (0.35 + 0.78 * grid) + 0.056 * grid) * (1.0 - k) * (1.0 - k);
  }
  return vec4<f32>(energy * front * value, 1.0);
}
`;

const DEPTH_RESOLVE_WGSL = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4<f32> {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  return vec4<f32>(p[vid], 0.0, 1.0);
}
@group(0) @binding(0) var msaaDepth: texture_depth_multisampled_2d;
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let c = vec2<i32>(pos.xy);
  let d = textureLoad(msaaDepth, c, 0);
  return vec4<f32>(d, 0.0, 0.0, 1.0);
}
`;

const OPTICS_WGSL = /* wgsl */ `
${COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> u: FrameUniforms;
@group(0) @binding(1) var depthTex: texture_2d<f32>;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex fn vs(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: VSOut;
  o.pos = vec4<f32>(p[vid], 0.0, 1.0);
  o.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return o;
}

fn clearDisk(p: vec2<f32>, dims: vec2<f32>) -> f32 {
  let c = vec2<i32>(clamp(p * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
  let d = textureLoad(depthTex, c, 0).x;
  let z_eye = (0.35 * 85000.0) / max(85000.0 - d * (85000.0 - 0.35), 1e-4);
  return smoothstep(30000.0, 68000.0, z_eye);
}

@fragment fn fs(in: VSOut) -> @location(0) vec4<f32> {
  if (u.optics_info.z < 0.5) {
    return vec4<f32>(0.0, 0.0, 0.0, 1.0);
  }
  let dims = vec2<f32>(textureDimensions(depthTex, 0));
  let aspect = u.cam_right_aspect.w;
  // Convert sun NDC to WebGPU top-down UV
  let solar = vec2<f32>(u.optics_info.x * 0.5 + 0.5, 0.5 - u.optics_info.y * 0.5);
  let shape = vec2<f32>(aspect, 1.0);
  let warm = vec3<f32>(1.0, 0.672, 0.34);

  var occ = 0.0;
  for (var i = 0; i < 12; i++) {
    let k = f32(i);
    let a = 2.4 * k;
    occ += clearDisk(solar + 0.011 * sqrt(k / 12.0) * vec2<f32>(cos(a), sin(a)) / shape, dims);
  }
  occ /= 12.0;

  let q = (in.uv - solar) * shape;
  let d = length(q);
  let axis = (solar - vec2<f32>(0.5)) * shape;
  var col = vec3<f32>(0.0);

  if (d < 0.58) {
    var radiance = 0.0;
    let shift = fract(79.16 * fract(dot(in.pos.xy, vec2<f32>(0.0741, 0.01533))));
    for (var i = 0; i < 18; i++) {
      let r = (f32(i) + shift) / 18.0;
      radiance += clearDisk(mix(solar, in.uv, r * r), dims) * (1.0 - r * 0.66);
    }
    radiance /= 12.0;
    let angle = atan2(q.y, q.x);
    let blades = 0.087 * pow(max(cos(angle * 8.0), 0.0), 17.0) + 0.049 * pow(max(cos(angle * 16.0), 0.0), 6.0);
    col += warm * (radiance * (0.132 * exp(-d * 6.0) + 0.35 * exp(-d * 16.0)) + (blades * occ) * exp(-d * 13.0)) * (1.0 - smoothstep(0.38, 0.58, d));
  }

  let v = (in.uv - vec2<f32>(0.5)) * shape;
  var streak = vec3<f32>(1.0, 0.731, 0.51) * exp(-abs(q.y) * 247.0 - abs(q.x) * 3.91) * 0.34;
  streak += vec3<f32>(0.23, 0.47, 0.86) * exp(-abs(q.y) * 987.0 - abs(q.x) * 2.43) * 0.42;
  let a = length(v + axis * 0.786);
  var ghosts = vec3<f32>(0.042, 0.067, 0.092) * (1.0 - smoothstep(0.048, 0.062, a));
  ghosts += vec3<f32>(0.034, 0.056, 0.048) * exp(-abs(a - 0.075) * 228.0);
  ghosts += vec3<f32>(0.087, 0.041, 0.025) * (1.0 - smoothstep(0.082, 0.103, length(v + axis * 0.613)));
  ghosts += vec3<f32>(0.059, 0.077, 0.107) * exp(-length(v + axis * 0.176) * 88.0);
  ghosts += vec3<f32>(0.079, 0.052, 0.029) * exp(-abs(length(v + axis * 1.13) - 0.182) * 92.0);
  ghosts += vec3<f32>(0.094, 0.126, 0.176) * exp(-abs(length(v - axis * 0.592) - 0.016) * 203.0);
  col += (streak + ghosts * smoothstep(0.11, 0.51, length(axis)) * 0.69) * occ;
  let rim = 1.0 - smoothstep(0.448, 0.501, max(abs(solar.x - 0.5), abs(solar.y - 0.5)));
  return vec4<f32>(col * rim, 1.0);
}
`;

const GLOW_WGSL = /* wgsl */ `
struct GlowUniform {
  step_thresh: vec4<f32>, // xy = stepUV, z = threshold
};
@group(0) @binding(0) var<uniform> g: GlowUniform;
@group(0) @binding(1) var sampClamp: sampler;
@group(0) @binding(2) var srcTex: texture_2d<f32>;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex fn vs(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: VSOut;
  o.pos = vec4<f32>(p[vid], 0.0, 1.0);
  o.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return o;
}

@fragment fn fs(in: VSOut) -> @location(0) vec4<f32> {
  let d = g.step_thresh.xy;
  let threshold = g.step_thresh.z;
  var c = textureSample(srcTex, sampClamp, in.uv).rgb * 4.0;
  c += (
    textureSample(srcTex, sampClamp, in.uv + vec2<f32>(0.0, d.y)).rgb +
    textureSample(srcTex, sampClamp, in.uv - vec2<f32>(0.0, d.y)).rgb +
    textureSample(srcTex, sampClamp, in.uv + vec2<f32>(d.x, 0.0)).rgb +
    textureSample(srcTex, sampClamp, in.uv - vec2<f32>(d.x, 0.0)).rgb
  ) * 2.0;
  c += textureSample(srcTex, sampClamp, in.uv + d).rgb
     + textureSample(srcTex, sampClamp, in.uv - d).rgb
     + textureSample(srcTex, sampClamp, in.uv + vec2<f32>(d.x, -d.y)).rgb
     + textureSample(srcTex, sampClamp, in.uv + vec2<f32>(-d.x, d.y)).rgb;
  c *= 0.0625;
  let l = max(c.r, max(c.g, c.b));
  return vec4<f32>(min(vec3<f32>(22.0), c * (1.0 - threshold + threshold * smoothstep(0.2, 1.48, l))), 1.0);
}
`;

const POST_WGSL = /* wgsl */ `
${COMMON_UNIFORMS_WGSL}

@group(0) @binding(0) var<uniform> u: FrameUniforms;
@group(0) @binding(1) var sampClamp: sampler;
@group(0) @binding(2) var srcTex: texture_2d<f32>;
@group(0) @binding(3) var b0Tex: texture_2d<f32>;
@group(0) @binding(4) var b1Tex: texture_2d<f32>;
@group(0) @binding(5) var b2Tex: texture_2d<f32>;
@group(0) @binding(6) var b3Tex: texture_2d<f32>;
@group(0) @binding(7) var b4Tex: texture_2d<f32>;
@group(0) @binding(8) var depthTex: texture_2d<f32>;
@group(0) @binding(9) var opticsTex: texture_2d<f32>;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex fn vs(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: VSOut;
  o.pos = vec4<f32>(p[vid], 0.0, 1.0);
  o.uv = vec2<f32>(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return o;
}

fn luma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.25, 0.60, 0.15));
}

fn depthAt(st: vec2<f32>, dims: vec2<f32>) -> f32 {
  let c = vec2<i32>(clamp(st * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
  let d = textureLoad(depthTex, c, 0).x;
  return (0.35 * 85000.0) / max(85000.0 - d * (85000.0 - 0.35), 1e-4);
}

fn cavity(uv: vec2<f32>, pixel: vec2<f32>, dims: vec2<f32>) -> f32 {
  let z = depthAt(uv, dims);
  if (z > 4300.0) { return 1.0; }
  let radius = clamp(184.0 / z + 7.0, 6.0, 20.0);
  var total = 0.0;
  for (var i = 0; i < 6; i++) {
    let fi = f32(i);
    let a = fi * 2.39996;
    let d = vec2<f32>(cos(a), sin(a)) * pixel * radius * (0.15 + 0.16 * fi);
    let delta = (z - depthAt(uv + d, dims)) / z;
    let opposite = (z - depthAt(uv - d, dims)) / z;
    let edge = max(abs(delta), abs(opposite));
    let ao = smoothstep(0.0004, 0.031, delta + opposite) * (1.0 - smoothstep(0.042, 0.16, edge));
    total += ao;
  }
  return 1.0 - total * 0.087;
}

fn acesCurve(c_in: vec3<f32>) -> vec3<f32> {
  let c = max(vec3<f32>(0.0), c_in - vec3<f32>(0.002));
  let t = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(t, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(0.45455));
}

@fragment fn fs(in: VSOut) -> @location(0) vec4<f32> {
  let dims = vec2<f32>(textureDimensions(srcTex, 0));
  let pixel = 1.0 / max(dims, vec2<f32>(1.0));
  let d = in.uv - vec2<f32>(0.5);
  let r = dot(d, d);
  var c = textureSampleLevel(srcTex, sampClamp, in.uv, 0.0).rgb;

  // FXAA edge refinement
  let la = luma(textureSampleLevel(srcTex, sampClamp, in.uv + pixel * vec2<f32>(-0.66, -0.66), 0.0).rgb);
  let lb = luma(textureSampleLevel(srcTex, sampClamp, in.uv + pixel * vec2<f32>(0.66, -0.66), 0.0).rgb);
  let lg = luma(textureSampleLevel(srcTex, sampClamp, in.uv + pixel * vec2<f32>(-0.66, 0.66), 0.0).rgb);
  let lh = luma(textureSampleLevel(srcTex, sampClamp, in.uv + pixel * 0.66, 0.0).rgb);
  let mx = max(max(la, lb), max(lg, lh));
  let mn = min(min(la, lb), min(lg, lh));
  if (mx - mn > 0.18 * mx + 0.014) {
    let edge = vec2<f32>(lg + lh - la - lb, la + lg - lb - lh);
    let e = clamp(edge / (min(abs(edge.x), abs(edge.y)) + 0.0625 * (la + lb + lg + lh) + 0.006), vec2<f32>(-4.0), vec2<f32>(4.0)) * pixel;
    c = 0.4 * c + 0.3 * (textureSampleLevel(srcTex, sampClamp, in.uv - e * 0.27, 0.0).rgb + textureSampleLevel(srcTex, sampClamp, in.uv + e * 0.27, 0.0).rgb);
  }

  // Depth Cavity SSAO
  c *= cavity(in.uv, pixel, dims);

  // Boost radial motion blur
  let zoom = u.fill_boost.w;
  if (zoom > 0.03) {
    let delta = d * r * 0.021 * zoom;
    for (var k = 1; k <= 5; k++) {
      c += textureSampleLevel(srcTex, sampClamp, in.uv - delta * f32(k), 0.0).rgb;
    }
    c /= 6.0;
  }

  // 5-mip HDR Bloom + horizontal anamorphic bloom streak
  var b = textureSampleLevel(b0Tex, sampClamp, in.uv, 0.0).rgb * 0.19
        + textureSampleLevel(b1Tex, sampClamp, in.uv, 0.0).rgb * 0.24
        + textureSampleLevel(b2Tex, sampClamp, in.uv, 0.0).rgb * 0.21
        + textureSampleLevel(b3Tex, sampClamp, in.uv, 0.0).rgb * 0.18
        + textureSampleLevel(b4Tex, sampClamp, in.uv, 0.0).rgb * 0.25;
  b += 0.061 * (
    textureSampleLevel(b3Tex, sampClamp, in.uv + vec2<f32>(0.037, 0.0), 0.0).rgb +
    textureSampleLevel(b3Tex, sampClamp, in.uv - vec2<f32>(0.037, 0.0), 0.0).rgb
  );
  c += b * 0.267;

  // Depth-masked solar volumetric god rays & lens optics
  if (u.optics_info.z > 0.5) {
    c += textureSampleLevel(opticsTex, sampClamp, in.uv, 0.0).rgb;
  }

  // Vignette + impact crimson edge flash
  c *= 1.0 - 0.94 * r;
  c += u.key_impact.w * r * vec3<f32>(0.98, 0.042, 0.012);

  // ACES Filmic Tone Mapping + vibrance + space shadow grade + micro cinema grain
  let exposure = u.moon_exposure.w;
  c = acesCurve(c * (1.12 * exposure));
  c = mix(vec3<f32>(luma(c)), c, 1.055);
  c += vec3<f32>(-0.001, 0.002, 0.009) * (vec3<f32>(1.0) - c);
  let clock = u.eye_time.w;
  let film = u.post_info.y;
  let grain = fract(52.982 * fract(dot(in.pos.xy + vec2<f32>(clock), vec2<f32>(0.06711, 0.00584))));
  c += (grain - 0.5) * (0.012 + 0.014 * film);

  let shock = u.tint_shock.w;
  let fade = u.post_info.x;
  return vec4<f32>(mix(c, vec3<f32>(0.772, 0.936, 1.0), shock) * fade, 1.0);
}
`;

export class WebGpuRenderer implements RendererBackend {
  public readonly backendName = 'WebGPU' as const;
  public readonly useWgpuProjection = true;
  public readonly isSoftwareGpu = false;
  public onTextureUpdated?: () => void;

  private device: GPUDevice;
  private ctx: GPUCanvasContext;

  // Pipelines
  private mipPipeline: GPURenderPipeline;
  private shadowPipeline: GPURenderPipeline;
  private hullPipeline: GPURenderPipeline;
  private skyPipeline: GPURenderPipeline;
  private fxAlphaPipeline: GPURenderPipeline;
  private fxAddPipeline: GPURenderPipeline;
  private deflectorPipeline: GPURenderPipeline;
  private depthResolvePipeline: GPURenderPipeline;
  private opticsPipeline: GPURenderPipeline;
  private glowPipeline: GPURenderPipeline;
  private postPipeline: GPURenderPipeline;

  // Samplers
  private repeatAniso: GPUSampler;
  private clampLinear: GPUSampler;
  private shadowCmp: GPUSampler;

  // Core uniform & geometry buffers
  private frameUniformBuf: GPUBuffer;
  private shadowUniformBuf: GPUBuffer;
  private glowUniformBuf: GPUBuffer;
  private frameBindGroup: GPUBindGroup;
  private shadowBindGroups: [GPUBindGroup, GPUBindGroup];

  private meshBuf: GPUBuffer | null = null;
  private instBuf: GPUBuffer;
  private fxAddBuf: GPUBuffer;
  private fxAlphaBuf: GPUBuffer;
  private deflectorVertBuf: GPUBuffer;
  private deflectorVertCount: number;
  private deflectorInstBuf: GPUBuffer;

  private instCapacity = 1024;
  private fxAddCapacity = 4096;
  private fxAlphaCapacity = 1024;
  private deflectorCapacity = 48;
  private ranges: ModelRange[] = [];

  // Render Targets
  private width = 1;
  private height = 1;
  private shadowSize = 2048;
  private nearShTex!: GPUTexture;
  private farShTex!: GPUTexture;
  private msaaColorTex!: GPUTexture;
  private msaaDepthTex!: GPUTexture;
  private sceneColorTex!: GPUTexture;
  private resolvedDepthTex!: GPUTexture;
  private opticsTex!: GPUTexture;
  private blurTex: GPUTexture[] = [];

  // Target-dependent bind groups
  private depthResolveBG!: GPUBindGroup;
  private opticsBG!: GPUBindGroup;
  private glowBGs: GPUBindGroup[] = [];
  private postBG!: GPUBindGroup;

  // Texture assets + streamer
  private textures = new Map<TextureKey, GPUTexture>();
  private streamer: TextureStreamer;
  private hullTexBG: GPUBindGroup | null = null;
  private skyTexBG: GPUBindGroup | null = null;
  private fxTexBG: GPUBindGroup | null = null;
  private texturesDirty = true;
  private lastSector = -1;
  private disposed = false;

  private constructor(device: GPUDevice, ctx: GPUCanvasContext, format: GPUTextureFormat) {
    this.device = device;
    this.ctx = ctx;

    this.repeatAniso = device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 8,
    });
    this.clampLinear = device.createSampler({
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    this.shadowCmp = device.createSampler({
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      magFilter: 'linear',
      minFilter: 'linear',
      compare: 'less',
    });

    // Uniform buffers
    this.frameUniformBuf = device.createBuffer({
      size: FRAME_UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.shadowUniformBuf = device.createBuffer({
      size: SHADOW_SLOT_STRIDE * 2,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.glowUniformBuf = device.createBuffer({
      size: GLOW_SLOT_STRIDE * 5,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Dynamic instance/FX buffers
    this.instBuf = device.createBuffer({
      size: this.instCapacity * INSTANCE_FLOATS * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.fxAddBuf = device.createBuffer({
      size: this.fxAddCapacity * FX_FLOATS * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.fxAlphaBuf = device.createBuffer({
      size: this.fxAlphaCapacity * FX_FLOATS * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.deflectorInstBuf = device.createBuffer({
      size: this.deflectorCapacity * DEFLECTOR_FLOATS * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });

    const sphereVerts = buildDeflectorSphereVertices();
    this.deflectorVertCount = sphereVerts.length / 3;
    this.deflectorVertBuf = device.createBuffer({
      size: sphereVerts.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.deflectorVertBuf, 0, sphereVerts.buffer, sphereVerts.byteOffset, sphereVerts.byteLength);

    // Compile shader modules
    const mipMod = device.createShaderModule({ code: MIP_WGSL });
    const shadowMod = device.createShaderModule({ code: SHADOW_WGSL });
    const hullMod = device.createShaderModule({ code: HULL_WGSL });
    const skyMod = device.createShaderModule({ code: SKY_WGSL });
    const fxMod = device.createShaderModule({ code: FX_WGSL });
    const defMod = device.createShaderModule({ code: DEFLECTOR_WGSL });
    const depthResMod = device.createShaderModule({ code: DEPTH_RESOLVE_WGSL });
    const opticsMod = device.createShaderModule({ code: OPTICS_WGSL });
    const glowMod = device.createShaderModule({ code: GLOW_WGSL });
    const postMod = device.createShaderModule({ code: POST_WGSL });

    // Shared group 0 layout for FrameUniforms
    const frameBGL = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
    });
    this.frameBindGroup = device.createBindGroup({
      layout: frameBGL,
      entries: [{ binding: 0, resource: { buffer: this.frameUniformBuf } }],
    });

    // 1. Mipmap generator pipeline
    this.mipPipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mipMod, entryPoint: 'vs' },
      fragment: { module: mipMod, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list' },
    });

    // 2. Shadow map pipeline (instanced depth-only with polygon offset bias)
    const shadowBGL = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
    });
    this.shadowPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [shadowBGL] }),
      vertex: {
        module: shadowMod,
        entryPoint: 'vs',
        buffers: [
          {
            arrayStride: 10 * 4,
            stepMode: 'vertex',
            attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }],
          },
          {
            arrayStride: INSTANCE_FLOATS * 4,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 4, offset: 0, format: 'float32x4' },
              { shaderLocation: 5, offset: 16, format: 'float32x4' },
              { shaderLocation: 6, offset: 32, format: 'float32x4' },
              { shaderLocation: 7, offset: 48, format: 'float32x4' },
            ],
          },
        ],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
        depthBias: 2,
        depthBiasSlopeScale: 1.8,
      },
    });
    this.shadowBindGroups = [
      device.createBindGroup({
        layout: shadowBGL,
        entries: [{ binding: 0, resource: { buffer: this.shadowUniformBuf, offset: 0, size: 64 } }],
      }),
      device.createBindGroup({
        layout: shadowBGL,
        entries: [{ binding: 0, resource: { buffer: this.shadowUniformBuf, offset: SHADOW_SLOT_STRIDE, size: 64 } }],
      }),
    ];

    // 3. PBR Hull Pipeline (4x MSAA rgba16float HDR)
    const hullTexBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 9, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      ],
    });
    this.hullPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL, hullTexBGL] }),
      vertex: {
        module: hullMod,
        entryPoint: 'vs',
        buffers: [
          {
            arrayStride: 10 * 4,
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
      fragment: { module: hullMod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: 4 },
    });

    // 4. 4K Planet & Milky Way Sky Pipeline (4x MSAA rgba16float)
    const skyTexBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    this.skyPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL, skyTexBGL] }),
      vertex: { module: skyMod, entryPoint: 'vs' },
      fragment: { module: skyMod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' },
      multisample: { count: 4 },
    });

    // 5. FX Alpha & FX Additive Pipelines (4x MSAA rgba16float)
    const fxTexBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    const fxLayout = device.createPipelineLayout({ bindGroupLayouts: [frameBGL, fxTexBGL] });
    const fxBuffers: GPUVertexBufferLayout[] = [
      {
        arrayStride: FX_FLOATS * 4,
        stepMode: 'instance',
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x4' },
          { shaderLocation: 1, offset: 16, format: 'float32x4' },
          { shaderLocation: 2, offset: 32, format: 'float32x4' },
          { shaderLocation: 3, offset: 48, format: 'float32x4' },
        ],
      },
    ];
    this.fxAlphaPipeline = device.createRenderPipeline({
      layout: fxLayout,
      vertex: { module: fxMod, entryPoint: 'vs', buffers: fxBuffers },
      fragment: {
        module: fxMod,
        entryPoint: 'fs',
        targets: [
          {
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
      multisample: { count: 4 },
    });
    this.fxAddPipeline = device.createRenderPipeline({
      layout: fxLayout,
      vertex: { module: fxMod, entryPoint: 'vs', buffers: fxBuffers },
      fragment: {
        module: fxMod,
        entryPoint: 'fs',
        targets: [
          {
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
      multisample: { count: 4 },
    });

    // 6. Hexagonal Deflector Shield Pipeline (4x MSAA rgba16float, additive)
    this.deflectorPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL] }),
      vertex: {
        module: defMod,
        entryPoint: 'vs',
        buffers: [
          {
            arrayStride: 12,
            stepMode: 'vertex',
            attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }],
          },
          {
            arrayStride: DEFLECTOR_FLOATS * 4,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 1, offset: 0, format: 'float32x4' },
              { shaderLocation: 2, offset: 16, format: 'float32x4' },
              { shaderLocation: 3, offset: 32, format: 'float32x4' },
              { shaderLocation: 4, offset: 48, format: 'float32x4' },
              { shaderLocation: 5, offset: 64, format: 'float32x4' },
              { shaderLocation: 6, offset: 80, format: 'float32x4' },
              { shaderLocation: 7, offset: 96, format: 'float32x4' },
            ],
          },
        ],
      },
      fragment: {
        module: defMod,
        entryPoint: 'fs',
        targets: [
          {
            format: 'rgba16float',
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' },
      multisample: { count: 4 },
    });

    // 7. MSAA Depth Resolve Pipeline -> r32float
    this.depthResolvePipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: depthResMod, entryPoint: 'vs' },
      fragment: { module: depthResMod, entryPoint: 'fs', targets: [{ format: 'r32float' }] },
      primitive: { topology: 'triangle-list' },
    });

    // 8. Solar Volumetric God Rays & Lens Optics Pipeline (rgba16float)
    const opticsBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
      ],
    });
    this.opticsPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [opticsBGL] }),
      vertex: { module: opticsMod, entryPoint: 'vs' },
      fragment: { module: opticsMod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
    });

    // 9. 5-Mip HDR Bloom Pyramid Pipeline (rgba16float)
    this.glowPipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: glowMod, entryPoint: 'vs' },
      fragment: { module: glowMod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
    });

    // 10. Final Cinematic Post-Processing Pipeline (swapchain)
    const postBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 9, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    this.postPipeline = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [postBGL] }),
      vertex: { module: postMod, entryPoint: 'vs' },
      fragment: { module: postMod, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
    });

    // Create 1x1 placeholder textures immediately so frame 1 renders cleanly with zero stall
    this.initPlaceholderTextures();

    // Create shadow targets (fixed 2048x2048)
    this.nearShTex = device.createTexture({
      size: [this.shadowSize, this.shadowSize],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.farShTex = device.createTexture({
      size: [this.shadowSize, this.shadowSize],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });

    this.resize(1280, 720);

    // Stream 4K/2K textures asynchronously after engine boot
    this.streamer = new TextureStreamer((key, bitmap) => {
      if (this.disposed) return;
      this.uploadBitmapTexture(key, bitmap);
      this.texturesDirty = true;
      this.onTextureUpdated?.();
    });
    this.streamer.requestCoreAndSector(0);
  }

  public static async create(canvas: HTMLCanvasElement): Promise<WebGpuRenderer | null> {
    if (!('gpu' in navigator) || !navigator.gpu) return null;
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const info = (adapter as unknown as { info?: { vendor?: string; architecture?: string; description?: string }; isFallbackAdapter?: boolean });
      const infoStr = `${info.info?.vendor ?? ''} ${info.info?.architecture ?? ''} ${info.info?.description ?? ''}`;
      if (info.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(infoStr)) {
        return null;
      }
      const device = await adapter.requestDevice();
      const ctx = canvas.getContext('webgpu');
      if (!ctx) return null;
      const format = navigator.gpu.getPreferredCanvasFormat();
      ctx.configure({ device, format, alphaMode: 'opaque' });
      return new WebGpuRenderer(device, ctx, format);
    } catch {
      return null;
    }
  }

  private createSolidTexture(rgba: [number, number, number, number]): GPUTexture {
    const tex = this.device.createTexture({
      size: [1, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture({ texture: tex }, new Uint8Array(rgba), { bytesPerRow: 4 }, [1, 1]);
    return tex;
  }

  private initPlaceholderTextures(): void {
    this.textures.set('plates', this.createSolidTexture([128, 128, 220, 128]));
    this.textures.set('field', this.createSolidTexture([128, 128, 128, 128]));
    this.textures.set('stencils', this.createSolidTexture([0, 0, 0, 0]));
    this.textures.set('stars', this.createSolidTexture([4, 6, 12, 255]));
    this.textures.set('moon', this.createSolidTexture([135, 135, 135, 255]));
    this.textures.set('earth_day', this.createSolidTexture([24, 66, 122, 255]));
    this.textures.set('earth_clouds', this.createSolidTexture([0, 0, 0, 255]));
    this.textures.set('earth_night', this.createSolidTexture([0, 0, 0, 255]));
    this.textures.set('mars', this.createSolidTexture([184, 96, 56, 255]));
    this.textures.set('jupiter', this.createSolidTexture([196, 158, 118, 255]));
    this.textures.set('saturn', this.createSolidTexture([208, 186, 144, 255]));
    this.textures.set('saturn_ring', this.createSolidTexture([190, 170, 140, 140]));
  }

  private uploadBitmapTexture(key: TextureKey, bmp: ImageBitmap): void {
    const w = bmp.width;
    const h = bmp.height;
    const mipCount = Math.floor(Math.log2(Math.max(w, h))) + 1;
    const tex = this.device.createTexture({
      size: [w, h],
      mipLevelCount: mipCount,
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex, mipLevel: 0 }, [w, h]);

    if (mipCount > 1) {
      const enc = this.device.createCommandEncoder();
      for (let level = 1; level < mipCount; level++) {
        const bg = this.device.createBindGroup({
          layout: this.mipPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: tex.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }) },
            { binding: 1, resource: this.clampLinear },
          ],
        });
        const pass = enc.beginRenderPass({
          colorAttachments: [
            {
              view: tex.createView({ baseMipLevel: level, mipLevelCount: 1 }),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: { r: 0, g: 0, b: 0, a: 1 },
            },
          ],
        });
        pass.setPipeline(this.mipPipeline);
        pass.setBindGroup(0, bg);
        pass.draw(3);
        pass.end();
      }
      this.device.queue.submit([enc.finish()]);
    }

    const old = this.textures.get(key);
    this.textures.set(key, tex);
    old?.destroy();
  }

  private planetKeyForSector(sector: number): TextureKey {
    if (sector === 1) return 'mars';
    if (sector === 2) return 'jupiter';
    if (sector === 3) return 'saturn';
    return 'earth_day';
  }

  private rebuildAssetBindGroups(sector: number): void {
    const pKey = this.planetKeyForSector(sector);
    const get = (k: TextureKey) => this.textures.get(k)!.createView();

    this.hullTexBG = this.device.createBindGroup({
      layout: this.hullPipeline.getBindGroupLayout(1),
      entries: [
        { binding: 0, resource: this.repeatAniso },
        { binding: 1, resource: this.clampLinear },
        { binding: 2, resource: this.shadowCmp },
        { binding: 3, resource: get('plates') },
        { binding: 4, resource: get('field') },
        { binding: 5, resource: get('stencils') },
        { binding: 6, resource: get(pKey) },
        { binding: 7, resource: get('stars') },
        { binding: 8, resource: this.nearShTex.createView() },
        { binding: 9, resource: this.farShTex.createView() },
      ],
    });

    this.skyTexBG = this.device.createBindGroup({
      layout: this.skyPipeline.getBindGroupLayout(1),
      entries: [
        { binding: 0, resource: this.repeatAniso },
        { binding: 1, resource: this.clampLinear },
        { binding: 2, resource: get('stars') },
        { binding: 3, resource: get(pKey) },
        { binding: 4, resource: get('earth_clouds') },
        { binding: 5, resource: get('earth_night') },
        { binding: 6, resource: get('moon') },
        { binding: 7, resource: get('field') },
        { binding: 8, resource: get('saturn_ring') },
      ],
    });

    this.fxTexBG = this.device.createBindGroup({
      layout: this.fxAddPipeline.getBindGroupLayout(1),
      entries: [
        { binding: 0, resource: this.repeatAniso },
        { binding: 1, resource: get('field') },
      ],
    });

    this.lastSector = sector;
    this.texturesDirty = false;
  }

  public uploadMeshes(vertices: Float32Array, ranges: ModelRange[]): void {
    this.ranges = ranges;
    this.meshBuf?.destroy();
    this.meshBuf = this.device.createBuffer({
      size: vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.meshBuf, 0, vertices.buffer, vertices.byteOffset, vertices.byteLength);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    if (w === this.width && h === this.height && this.sceneColorTex) return;
    this.width = w;
    this.height = h;

    this.msaaColorTex?.destroy();
    this.msaaDepthTex?.destroy();
    this.sceneColorTex?.destroy();
    this.resolvedDepthTex?.destroy();
    this.opticsTex?.destroy();
    for (const t of this.blurTex) t.destroy();
    this.blurTex = [];

    this.msaaColorTex = this.device.createTexture({
      size: [w, h],
      sampleCount: 4,
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.msaaDepthTex = this.device.createTexture({
      size: [w, h],
      sampleCount: 4,
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.sceneColorTex = this.device.createTexture({
      size: [w, h],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.resolvedDepthTex = this.device.createTexture({
      size: [w, h],
      format: 'r32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });

    const ow = Math.max(1, Math.floor(w / 4));
    const oh = Math.max(1, Math.floor(h / 4));
    this.opticsTex = this.device.createTexture({
      size: [ow, oh],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });

    const glowParams = new Float32Array((GLOW_SLOT_STRIDE / 4) * 5);
    for (let i = 0; i < 5; i++) {
      const bw = Math.max(1, w >> (i + 1));
      const bh = Math.max(1, h >> (i + 1));
      const bt = this.device.createTexture({
        size: [bw, bh],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.blurTex.push(bt);
      const base = i * (GLOW_SLOT_STRIDE / 4);
      glowParams[base + 0] = 0.63 / bw;
      glowParams[base + 1] = 0.63 / bh;
      glowParams[base + 2] = i === 0 ? 1.0 : 0.0;
      glowParams[base + 3] = 0.0;
    }
    this.device.queue.writeBuffer(this.glowUniformBuf, 0, glowParams);

    this.depthResolveBG = this.device.createBindGroup({
      layout: this.depthResolvePipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: this.msaaDepthTex.createView() }],
    });

    this.opticsBG = this.device.createBindGroup({
      layout: this.opticsPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.frameUniformBuf } },
        { binding: 1, resource: this.resolvedDepthTex.createView() },
      ],
    });

    this.glowBGs = [];
    for (let i = 0; i < 5; i++) {
      const srcView = i === 0 ? this.sceneColorTex.createView() : this.blurTex[i - 1].createView();
      this.glowBGs.push(
        this.device.createBindGroup({
          layout: this.glowPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.glowUniformBuf, offset: i * GLOW_SLOT_STRIDE, size: 16 } },
            { binding: 1, resource: this.clampLinear },
            { binding: 2, resource: srcView },
          ],
        }),
      );
    }

    this.postBG = this.device.createBindGroup({
      layout: this.postPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.frameUniformBuf } },
        { binding: 1, resource: this.clampLinear },
        { binding: 2, resource: this.sceneColorTex.createView() },
        { binding: 3, resource: this.blurTex[0].createView() },
        { binding: 4, resource: this.blurTex[1].createView() },
        { binding: 5, resource: this.blurTex[2].createView() },
        { binding: 6, resource: this.blurTex[3].createView() },
        { binding: 7, resource: this.blurTex[4].createView() },
        { binding: 8, resource: this.resolvedDepthTex.createView() },
        { binding: 9, resource: this.opticsTex.createView() },
      ],
    });
  }

  public render(
    uniforms: Float32Array,
    instances: Float32Array,
    drawCalls: Uint32Array,
    fxAdd: Float32Array,
    fxAlpha?: Float32Array,
    deflectors?: Float32Array,
  ): void {
    if (!this.meshBuf || this.disposed) return;

    const sector = Math.max(0, Math.min(3, Math.round(uniforms[71] ?? 0)));
    if (sector !== this.lastSector) {
      this.streamer.requestSector(sector);
      this.texturesDirty = true;
    }
    if (this.texturesDirty || !this.hullTexBG || !this.skyTexBG || !this.fxTexBG) {
      this.rebuildAssetBindGroups(sector);
    }

    // Upload frame uniforms + shadow cascade matrices
    this.device.queue.writeBuffer(this.frameUniformBuf, 0, uniforms.buffer, uniforms.byteOffset, FRAME_UNIFORM_BYTES);
    this.device.queue.writeBuffer(this.shadowUniformBuf, 0, uniforms.buffer, uniforms.byteOffset + 32 * 4, 64);
    this.device.queue.writeBuffer(this.shadowUniformBuf, SHADOW_SLOT_STRIDE, uniforms.buffer, uniforms.byteOffset + 48 * 4, 64);

    // Upload dynamic buffers (grow on demand)
    if (instances.length > 0) {
      const needed = instances.length / INSTANCE_FLOATS;
      if (needed > this.instCapacity) {
        this.instCapacity = Math.ceil(needed * 1.5);
        this.instBuf.destroy();
        this.instBuf = this.device.createBuffer({
          size: this.instCapacity * INSTANCE_FLOATS * 4,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      this.device.queue.writeBuffer(this.instBuf, 0, instances.buffer, instances.byteOffset, instances.byteLength);
    }

    const addCount = fxAdd.length / FX_FLOATS;
    if (addCount > 0) {
      if (addCount > this.fxAddCapacity) {
        this.fxAddCapacity = Math.ceil(addCount * 1.5);
        this.fxAddBuf.destroy();
        this.fxAddBuf = this.device.createBuffer({
          size: this.fxAddCapacity * FX_FLOATS * 4,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      this.device.queue.writeBuffer(this.fxAddBuf, 0, fxAdd.buffer, fxAdd.byteOffset, fxAdd.byteLength);
    }

    const alphaCount = fxAlpha ? fxAlpha.length / FX_FLOATS : 0;
    if (alphaCount > 0 && fxAlpha) {
      if (alphaCount > this.fxAlphaCapacity) {
        this.fxAlphaCapacity = Math.ceil(alphaCount * 1.5);
        this.fxAlphaBuf.destroy();
        this.fxAlphaBuf = this.device.createBuffer({
          size: this.fxAlphaCapacity * FX_FLOATS * 4,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      this.device.queue.writeBuffer(this.fxAlphaBuf, 0, fxAlpha.buffer, fxAlpha.byteOffset, fxAlpha.byteLength);
    }

    const defCount = deflectors ? deflectors.length / DEFLECTOR_FLOATS : 0;
    if (defCount > 0 && deflectors) {
      if (defCount > this.deflectorCapacity) {
        this.deflectorCapacity = Math.ceil(defCount * 1.5);
        this.deflectorInstBuf.destroy();
        this.deflectorInstBuf = this.device.createBuffer({
          size: this.deflectorCapacity * DEFLECTOR_FLOATS * 4,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
      }
      this.device.queue.writeBuffer(this.deflectorInstBuf, 0, deflectors.buffer, deflectors.byteOffset, deflectors.byteLength);
    }

    const encoder = this.device.createCommandEncoder();

    // PASS 1A & 1B: Dual Cascaded Shadow Maps (2048x2048 near & far)
    const shViews = [this.nearShTex.createView(), this.farShTex.createView()];
    for (let s = 0; s < 2; s++) {
      const sp = encoder.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: shViews[s],
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      if (drawCalls.length > 0) {
        sp.setPipeline(this.shadowPipeline);
        sp.setBindGroup(0, this.shadowBindGroups[s]);
        sp.setVertexBuffer(0, this.meshBuf);
        sp.setVertexBuffer(1, this.instBuf);
        for (let i = 0; i < drawCalls.length; i += 3) {
          const range = this.ranges[drawCalls[i]];
          if (!range || range.vertexCount === 0) continue;
          sp.draw(range.vertexCount, drawCalls[i + 2], range.vertexStart, drawCalls[i + 1]);
        }
      }
      sp.end();
    }

    // PASS 2: 4x MSAA HDR Scene (Hulls -> 4K Sky/Planets -> Alpha Fire/Soot -> Additive Plumes/Beams -> Deflectors)
    const scenePass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.msaaColorTex.createView(),
          resolveTarget: this.sceneColorTex.createView(),
          clearValue: { r: 0.002, g: 0.004, b: 0.01, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: {
        view: this.msaaDepthTex.createView(),
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });

    // 2a. PBR Textured Hulls
    if (drawCalls.length > 0) {
      scenePass.setPipeline(this.hullPipeline);
      scenePass.setBindGroup(0, this.frameBindGroup);
      scenePass.setBindGroup(1, this.hullTexBG!);
      scenePass.setVertexBuffer(0, this.meshBuf);
      scenePass.setVertexBuffer(1, this.instBuf);
      for (let i = 0; i < drawCalls.length; i += 3) {
        const range = this.ranges[drawCalls[i]];
        if (!range || range.vertexCount === 0) continue;
        scenePass.draw(range.vertexCount, drawCalls[i + 2], range.vertexStart, drawCalls[i + 1]);
      }
    }

    // 2b. 4K Photorealistic Sky, Earth/Mars/Jupiter/Saturn, Rings & Sun Corona
    scenePass.setPipeline(this.skyPipeline);
    scenePass.setBindGroup(0, this.frameBindGroup);
    scenePass.setBindGroup(1, this.skyTexBG!);
    scenePass.draw(3);

    // 2c. Alpha-blended turbulent fire + soot explosions
    if (alphaCount > 0) {
      scenePass.setPipeline(this.fxAlphaPipeline);
      scenePass.setBindGroup(0, this.frameBindGroup);
      scenePass.setBindGroup(1, this.fxTexBG!);
      scenePass.setVertexBuffer(0, this.fxAlphaBuf);
      scenePass.draw(6, alphaCount);
    }

    // 2d. Additive plumes, laser bolts, Mach diamonds, ribbons, anamorphic flares
    if (addCount > 0) {
      scenePass.setPipeline(this.fxAddPipeline);
      scenePass.setBindGroup(0, this.frameBindGroup);
      scenePass.setBindGroup(1, this.fxTexBG!);
      scenePass.setVertexBuffer(0, this.fxAddBuf);
      scenePass.draw(6, addCount);
    }

    // 2e. Hexagonal plasma deflector shields
    if (defCount > 0) {
      scenePass.setPipeline(this.deflectorPipeline);
      scenePass.setBindGroup(0, this.frameBindGroup);
      scenePass.setVertexBuffer(0, this.deflectorVertBuf);
      scenePass.setVertexBuffer(1, this.deflectorInstBuf);
      scenePass.draw(this.deflectorVertCount, defCount);
    }

    scenePass.end();

    // PASS 3: Resolve 4x MSAA depth -> single-sample r32float depth texture
    const drPass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.resolvedDepthTex.createView(),
          clearValue: { r: 1.0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    drPass.setPipeline(this.depthResolvePipeline);
    drPass.setBindGroup(0, this.depthResolveBG);
    drPass.draw(3);
    drPass.end();

    // PASS 4: Depth-masked Solar Volumetric God Rays & Anamorphic Lens Flare
    if ((uniforms[102] ?? 0) > 0.5) {
      const optPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: this.opticsTex.createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      optPass.setPipeline(this.opticsPipeline);
      optPass.setBindGroup(0, this.opticsBG);
      optPass.draw(3);
      optPass.end();
    }

    // PASS 5: 5-Mip Progressive HDR Bloom Pyramid
    for (let i = 0; i < 5; i++) {
      const gp = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: this.blurTex[i].createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      gp.setPipeline(this.glowPipeline);
      gp.setBindGroup(0, this.glowBGs[i]);
      gp.draw(3);
      gp.end();
    }

    // PASS 6: Final Cinematic Post-Processing (FXAA + Cavity SSAO + Boost Blur + 5-Mip Bloom + Optics + ACES Filmic)
    const swapView = this.ctx.getCurrentTexture().createView();
    const postPass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: swapView,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    postPass.setPipeline(this.postPipeline);
    postPass.setBindGroup(0, this.postBG);
    postPass.draw(3);
    postPass.end();

    this.device.queue.submit([encoder.finish()]);
  }

  public dispose(): void {
    this.disposed = true;
    this.streamer.dispose();
    this.meshBuf?.destroy();
    this.instBuf.destroy();
    this.fxAddBuf.destroy();
    this.fxAlphaBuf.destroy();
    this.deflectorVertBuf.destroy();
    this.deflectorInstBuf.destroy();
    this.frameUniformBuf.destroy();
    this.shadowUniformBuf.destroy();
    this.glowUniformBuf.destroy();
    this.nearShTex?.destroy();
    this.farShTex?.destroy();
    this.msaaColorTex?.destroy();
    this.msaaDepthTex?.destroy();
    this.sceneColorTex?.destroy();
    this.resolvedDepthTex?.destroy();
    this.opticsTex?.destroy();
    for (const t of this.blurTex) t.destroy();
    for (const t of this.textures.values()) t.destroy();
    this.textures.clear();
  }
}
