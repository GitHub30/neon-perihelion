use crate::math::*;
use core::f32::consts::PI;

pub const MODEL_KESTREL: usize = 0;
pub const MODEL_NEEDLE: usize = 1;
pub const MODEL_HARRIER: usize = 2;
pub const MODEL_WRAITH: usize = 3;
pub const MODEL_SCYTHE: usize = 4;
pub const MODEL_GOLIATH: usize = 5;
pub const MODEL_ARK: usize = 6;
pub const MODEL_REAVER: usize = 7;
pub const MODEL_CROWN: usize = 8;
pub const MODEL_TENDER: usize = 9;
pub const MODEL_TRIDENT: usize = 10;
pub const MODEL_ECLIPSE: usize = 11;
pub const MODEL_BASTION: usize = 12;
pub const MODEL_ORACLE: usize = 13;
pub const MODEL_HALO: usize = 14;
pub const MODEL_CORE: usize = 15;
pub const MODEL_REGENT: usize = 16;
pub const MODEL_ROCK: usize = 17;
pub const MODEL_DEBRIS: usize = 18;
pub const MODEL_COUNT: usize = 19;

pub const BOSS_MODELS: [usize; 4] = [MODEL_CROWN, MODEL_BASTION, MODEL_ORACLE, MODEL_REGENT];

/// 10 floats per vertex: px, py, pz, nx, ny, nz, r, g, b, surface
/// surface: 0 = metallic hull, -1 = cockpit glass, -3 = rock/ice, > 0 = emissive intensity
pub const VERTEX_FLOATS: usize = 10;

#[derive(Copy, Clone)]
pub struct Paint {
    pub c: Vec3,
    pub s: f32,
}

impl Paint {
    pub fn new(hex: u32, surf: f32) -> Self {
        Self { c: Vec3::rgb(hex), s: surf }
    }
    pub fn scale(self, f: f32) -> Self {
        Self { c: self.c.mul(f), s: self.s }
    }
}

#[derive(Copy, Clone, Default)]
pub struct ModelRange {
    pub vertex_start: u32,
    pub vertex_count: u32,
    pub bound_radius: f32,
}

#[derive(Copy, Clone)]
pub struct Nozzle {
    pub pos: Vec3,
    pub r: f32,
}

pub struct MeshLibrary {
    pub vertices: Vec<f32>,
    pub ranges: [ModelRange; MODEL_COUNT],
    pub nozzles: [Vec<Nozzle>; MODEL_COUNT],
}

struct Sec {
    z: f32,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

struct Builder<'a> {
    verts: &'a mut Vec<f32>,
    nozzles: &'a mut Vec<Nozzle>,
    xf: Mat4,
    rng: Rng,
    bound: f32,
}

impl<'a> Builder<'a> {
    fn new(verts: &'a mut Vec<f32>, nozzles: &'a mut Vec<Nozzle>, seed: u32) -> Self {
        Self { verts, nozzles, xf: Mat4::IDENTITY, rng: Rng::new(seed), bound: 1.0 }
    }

    #[inline]
    fn t(&self, p: Vec3) -> Vec3 {
        self.xf.transform_point(p)
    }

    fn put_tri(&mut self, a: Vec3, b: Vec3, c: Vec3, p: Paint) {
        let n = b.sub(a).cross(c.sub(a));
        if n.len_sq() < 1e-12 {
            return;
        }
        let n = n.unit(Vec3::Y);
        for v in [a, b, c] {
            let l = v.len();
            if l > self.bound {
                self.bound = l;
            }
            self.verts.extend_from_slice(&[v.x, v.y, v.z, n.x, n.y, n.z, p.c.x, p.c.y, p.c.z, p.s]);
        }
    }

    fn tri(&mut self, a: Vec3, b: Vec3, c: Vec3, p: Paint) {
        self.put_tri(self.t(a), self.t(b), self.t(c), p);
    }

    fn quad(&mut self, a: Vec3, b: Vec3, c: Vec3, d: Vec3, p: Paint) {
        let a = self.t(a);
        let b = self.t(b);
        let c = self.t(c);
        let d = self.t(d);
        self.put_tri(a, b, c, p);
        self.put_tri(a, c, d, p);
    }

    fn sub<F: FnOnce(&mut Self)>(&mut self, m: Mat4, f: F) {
        let prev = self.xf;
        self.xf = prev.mul(m);
        f(self);
        self.xf = prev;
    }

    fn box3(&mut self, p: Vec3, size: Vec3, col: Paint) {
        let x = Vec3::X.mul(size.x * 0.5);
        let y = Vec3::Y.mul(size.y * 0.5);
        let z = Vec3::Z.mul(size.z * 0.5);
        self.quad(p.sub(x).add(y).add(z), p.add(x).add(y).add(z), p.add(x).add(y).sub(z), p.sub(x).add(y).sub(z), col);
        self.quad(p.sub(x).sub(y).sub(z), p.add(x).sub(y).sub(z), p.add(x).sub(y).add(z), p.sub(x).sub(y).add(z), col);
        self.quad(p.add(x).sub(y).add(z), p.add(x).sub(y).sub(z), p.add(x).add(y).sub(z), p.add(x).add(y).add(z), col);
        self.quad(p.sub(x).sub(y).sub(z), p.sub(x).sub(y).add(z), p.sub(x).add(y).add(z), p.sub(x).add(y).sub(z), col);
        self.quad(p.sub(x).sub(y).add(z), p.add(x).sub(y).add(z), p.add(x).add(y).add(z), p.sub(x).add(y).add(z), col);
        self.quad(p.add(x).sub(y).sub(z), p.sub(x).sub(y).sub(z), p.sub(x).add(y).sub(z), p.add(x).add(y).sub(z), col);
    }

    fn loft(&mut self, secs: &[Sec], col: Paint, cut: f32, caps: bool) {
        let c = 1.0 - cut;
        let pts = [
            (1.0, c), (c, 1.0), (-c, 1.0), (-1.0, c),
            (-1.0, -c), (-c, -1.0), (c, -1.0), (1.0, -c),
        ];
        let mut prev = [Vec3::ZERO; 8];
        let mut now = [Vec3::ZERO; 8];
        for (k, r) in secs.iter().enumerate() {
            let mid = Vec3::new(r.x, r.y, r.z);
            for i in 0..8 {
                now[i] = mid.add(Vec3::new(pts[i].0 * r.w, pts[i].1 * r.h, 0.0));
            }
            for i in 0..8 {
                let j = (i + 1) % 8;
                if k > 0 {
                    let shade = if i % 2 == 1 { 1.0 } else { 0.93 };
                    self.quad(prev[i], prev[j], now[j], now[i], col.scale(shade));
                }
                if k == 0 && caps {
                    self.tri(mid, now[j], now[i], col);
                }
                if k + 1 == secs.len() && caps {
                    self.tri(mid, now[i], now[j], col);
                }
            }
            prev = now;
        }
    }

    fn body(&mut self, p: Vec3, size: Vec3, col: Paint, cut: f32) {
        let a = p.z - size.z * 0.5;
        let b = p.z + size.z * 0.5;
        self.loft(
            &[
                Sec { z: a, x: p.x, y: p.y, w: size.x * 0.5, h: size.y * 0.5 },
                Sec { z: b, x: p.x, y: p.y, w: size.x * 0.5, h: size.y * 0.5 },
            ],
            col,
            cut,
            true,
        );
    }

    fn cyl(&mut self, a: Vec3, b: Vec3, r1: f32, r2: f32, col: Paint, n: usize, caps: bool) {
        let z = b.sub(a).unit(Vec3::Z);
        let hint = if z.y.abs() < 0.95 { Vec3::Y } else { Vec3::X };
        let x = hint.cross(z).unit(Vec3::X);
        let y = z.cross(x);
        let mut l = x;
        for i in 1..=n {
            let ang = TAU * (i as f32) / (n as f32);
            let m = x.mul(ang.cos()).add(y.mul(ang.sin()));
            self.quad(a.add(l.mul(r1)), a.add(m.mul(r1)), b.add(m.mul(r2)), b.add(l.mul(r2)), col);
            if caps {
                self.tri(a, a.add(m.mul(r1)), a.add(l.mul(r1)), col);
                self.tri(b, b.add(l.mul(r2)), b.add(m.mul(r2)), col);
            }
            l = m;
        }
    }

    fn band(&mut self, p: Vec3, r: f32, w: f32, h: f32, col: Paint, n: usize) {
        let q = Vec3::Y.mul(h * 0.5);
        for i in 0..n {
            let a = (i as f32) * TAU / (n as f32);
            let b = ((i + 1) as f32) * TAU / (n as f32);
            let i0 = Vec3::new(a.cos(), 0.0, a.sin());
            let i1 = Vec3::new(b.cos(), 0.0, b.sin());
            let pa = p.add(i0.mul(r));
            let pb = p.add(i1.mul(r));
            let pc = p.add(i1.mul(r - w));
            let pd = p.add(i0.mul(r - w));
            self.quad(pa.add(q), pd.add(q), pc.add(q), pb.add(q), col);
            self.quad(pa.sub(q), pb.sub(q), pc.sub(q), pd.sub(q), col);
            self.quad(pa.sub(q), pa.add(q), pb.add(q), pb.sub(q), col);
            self.quad(pc.sub(q), pc.add(q), pd.add(q), pd.sub(q), col);
        }
    }

    fn engine(&mut self, p: Vec3, r: f32, foe: bool) {
        let scale_len = self.xf.transform_dir(Vec3::X).len();
        self.nozzles.push(Nozzle { pos: self.t(p), r: r * scale_len });
        let dark = Paint::new(0x232a35, 0.0);
        let bronze = Paint::new(0xc58551, 0.0);
        let glow = if foe { Paint::new(0xff4723, 8.0) } else { Paint::new(0x42bcff, 8.5) };
        let inner = if foe { Paint::new(0xffb26b, 4.0) } else { Paint::new(0x80deff, 4.5) };
        self.sub(Mat4::translate(p).mul(Mat4::scale(Vec3::splat(r))), |b| {
            b.cyl(Vec3::new(0.0, 0.0, -2.2), Vec3::new(0.0, 0.0, -0.35), 1.05, 1.2, dark, 10, true);
            b.cyl(Vec3::new(0.0, 0.0, -0.45), Vec3::new(0.0, 0.0, 0.0), 1.1, 0.94, bronze, 10, true);
            b.cyl(Vec3::new(0.0, 0.0, 0.0), Vec3::new(0.0, 0.0, 0.06), 0.78, 0.72, glow, 10, true);
            b.cyl(Vec3::new(0.0, 0.0, 0.06), Vec3::new(0.0, 0.0, 0.1), 0.45, 0.42, inner, 8, true);
        });
    }

    fn foil(&mut self, side: f32, length: f32, z: f32, rise: f32, kick: f32, width: f32, shell: Paint, accent: Paint, foe: bool) {
        let dark = Paint::new(0x232a35, 0.0);
        let steel = Paint::new(0x586475, 0.0);
        let nav = if foe { Paint::new(0xff3120, 5.0) } else { Paint::new(0x80deff, 4.5) };
        let rot_m = Mat4::translate(Vec3::new(0.0, 0.0, z))
            .mul(Mat4::from_quat(Quat::from_axis_angle(Vec3::Y, side * PI * 0.5)));
        self.sub(rot_m, |b| {
            let q = |u: f32, h: f32, sz: f32, off: f32| Sec {
                z: u * length,
                x: -side * (kick * u + off),
                y: rise * u,
                w: width * sz,
                h,
            };
            b.loft(&[q(0.08, 0.48, 1.0, 0.0), q(0.46, 0.34, 0.85, 0.0), q(0.86, 0.18, 0.42, 0.0), q(1.0, 0.08, 0.18, 0.0)], shell, 0.31, true);
            b.loft(&[q(0.50, 0.37, 0.78, 0.0), q(0.62, 0.31, 0.68, 0.0)], accent, 0.32, true);
            b.loft(&[q(0.18, 0.52, 0.40, 0.42 * width), q(0.60, 0.32, 0.25, 0.34 * width)], dark, 0.32, true);
        });
        let tip = Vec3::new(length * side, rise, z + kick);
        self.body(tip, Vec3::new(0.28, 0.36, 2.2), dark, 0.27);
        self.cyl(tip.sub(Vec3::Z.mul(1.1)), tip.sub(Vec3::Z.mul(1.9)), 0.09, 0.07, steel, 6, true);
        self.box3(tip.add(Vec3::Z.mul(1.12)), Vec3::new(0.14, 0.14, 0.12), nav);
    }

    fn fighter(&mut self, model: usize) {
        let foe = model >= MODEL_WRAITH;
        let heavy = model == MODEL_HARRIER || model == MODEL_GOLIATH;
        let swift = model == MODEL_NEEDLE || model == MODEL_SCYTHE;

        let dark = Paint::new(0x232a35, 0.0);
        let titan = Paint::new(0x434956, 0.0);
        let steel = Paint::new(0x586475, 0.0);
        let white = Paint::new(0xd2dce0, 0.0);
        let navy = Paint::new(0x1b3754, 0.0);
        let olive = Paint::new(0x6a817e, 0.0);
        let orange = Paint::new(0xeb561a, 0.0);
        let gold = Paint::new(0xf2ae3f, 0.0);
        let teal = Paint::new(0x2ec4c2, 0.0);
        let red = Paint::new(0xb5202a, 0.0);
        let glass = Paint::new(0x112840, -1.0);
        let ice = Paint::new(0x80deff, 4.5);
        let ruby = Paint::new(0xff3120, 5.0);

        let coat = if foe {
            if model == MODEL_SCYTHE { red } else { titan }
        } else if heavy {
            olive
        } else if swift {
            navy
        } else {
            white
        };
        let stripe = if foe {
            if model == MODEL_SCYTHE { dark } else { red }
        } else if heavy {
            gold
        } else if swift {
            teal
        } else {
            orange
        };

        let spread = if heavy { 3.05 } else if swift { 1.65 } else { 2.26 };
        let er = if heavy { 1.05 } else if swift { 0.68 } else { 0.85 };
        let len = if swift { 9.2 } else if foe { 6.2 } else { 7.6 };

        // Lower & upper fuselage
        self.loft(
            &[
                Sec { z: -len, x: 0.0, y: -0.26, w: 0.16, h: 0.12 },
                Sec { z: -4.0, x: 0.0, y: -0.06, w: 0.78, h: 0.58 },
                Sec { z: -0.7, x: 0.0, y: 0.0, w: 1.42, h: 0.94 },
                Sec { z: 2.9, x: 0.0, y: 0.04, w: 1.66, h: 0.88 },
                Sec { z: 4.5, x: 0.0, y: 0.12, w: 0.96, h: 0.52 },
            ],
            dark,
            0.52,
            true,
        );
        self.loft(
            &[
                Sec { z: -len - 0.05, x: 0.0, y: -0.20, w: 0.15, h: 0.11 },
                Sec { z: -3.9, x: 0.0, y: 0.22, w: 0.80, h: 0.42 },
                Sec { z: -0.75, x: 0.0, y: 0.38, w: 1.50, h: 0.62 },
                Sec { z: 2.9, x: 0.0, y: 0.42, w: 1.58, h: 0.68 },
                Sec { z: 4.2, x: 0.0, y: 0.44, w: 0.98, h: 0.28 },
            ],
            coat,
            0.56,
            true,
        );
        // Canopy glass
        self.loft(
            &[
                Sec { z: -4.1, x: 0.0, y: 0.54, w: 0.36, h: 0.14 },
                Sec { z: -2.9, x: 0.0, y: 0.94, w: 0.70, h: 0.66 },
                Sec { z: -1.6, x: 0.0, y: 1.08, w: 0.76, h: 0.78 },
                Sec { z: -0.75, x: 0.0, y: 1.12, w: 0.70, h: 0.72 },
            ],
            glass,
            0.46,
            true,
        );
        // Dorsal spine + nose stripe
        self.loft(
            &[
                Sec { z: -0.8, x: 0.0, y: 1.15, w: 0.74, h: 0.68 },
                Sec { z: 1.4, x: 0.0, y: 1.06, w: 0.56, h: 0.44 },
                Sec { z: 3.7, x: 0.0, y: 0.76, w: 0.36, h: 0.18 },
            ],
            coat,
            0.52,
            true,
        );
        self.loft(
            &[
                Sec { z: -len, x: 0.0, y: -0.18, w: 0.09, h: 0.14 },
                Sec { z: -4.2, x: 0.0, y: 0.38, w: 0.24, h: 0.24 },
            ],
            stripe,
            0.35,
            true,
        );
        self.box3(Vec3::new(0.0, 0.52, 4.42), Vec3::new(1.06, 0.10, 0.10), if foe { ruby } else { ice });

        // Wings, engine nacelles, twin fins, weapon pods
        for s in [-1.0f32, 1.0f32] {
            if foe {
                self.foil(s, if swift { 7.9 } else { 8.6 }, 1.15, if heavy { 2.5 } else { -1.8 }, if swift { -7.2 } else { -4.2 }, 2.1, coat, stripe, true);
                if !swift {
                    self.foil(s, if heavy { 6.6 } else { 5.4 }, 1.6, if heavy { -1.8 } else { 2.5 }, -2.6, 1.35, coat, stripe, true);
                }
            } else {
                let wlen = if heavy { 8.9 } else if swift { 7.3 } else { 8.15 };
                let wrise = if heavy { 0.65 } else if swift { -1.35 } else { -0.72 };
                let wkick = if heavy { 1.4 } else if swift { 4.35 } else { 3.9 };
                let wwid = if heavy { 3.0 } else { 2.35 };
                self.foil(s, wlen, 0.48, wrise, wkick, wwid, coat, stripe, false);
                if swift {
                    self.foil(s, 4.9, -2.65, 0.40, 1.35, 0.92, coat, stripe, false);
                }
            }

            let x = spread * s;
            self.loft(
                &[
                    Sec { z: -4.0, x: x * 0.64, y: -0.30, w: 0.25, h: 0.20 },
                    Sec { z: -1.7, x, y: 0.0, w: er * 1.05, h: er * 1.02 },
                    Sec { z: 2.4, x, y: 0.08, w: er * 1.44, h: er * 1.36 },
                    Sec { z: 3.3, x, y: 0.0, w: er * 1.32, h: er * 1.24 },
                ],
                titan,
                0.48,
                true,
            );
            self.loft(
                &[
                    Sec { z: -2.2, x, y: 0.18, w: 0.72 * er, h: 0.50 * er },
                    Sec { z: 2.2, x, y: 0.58, w: 1.40 * er, h: 0.88 * er },
                    Sec { z: 2.85, x, y: 0.60, w: 1.12 * er, h: 0.68 * er },
                ],
                coat,
                0.42,
                true,
            );
            self.engine(Vec3::new(x, 0.0, 4.9), er, foe);
            if heavy {
                self.engine(Vec3::new(x + s * 2.1, -0.1, 4.15), er * 0.72, foe);
            }
            // Twin angled vertical stabilizers
            let fh = if heavy { 3.2 } else if swift { 2.15 } else { 2.95 };
            if !foe || heavy {
                let fin_m = Mat4::translate(Vec3::new(x + s * 0.35, 0.60, 1.3))
                    .mul(Mat4::from_quat(Quat::from_axis_angle(Vec3::Z, -s * if swift { 0.92 } else { 0.46 })))
                    .mul(Mat4::from_quat(Quat::from_axis_angle(Vec3::X, -PI * 0.5)));
                self.sub(fin_m, |b| {
                    b.loft(
                        &[
                            Sec { z: 0.0, x: 0.0, y: -0.9, w: 0.22, h: 1.8 },
                            Sec { z: fh * 0.72, x: 0.0, y: -2.05, w: 0.10, h: 0.92 },
                            Sec { z: fh, x: 0.0, y: -2.58, w: 0.06, h: 0.60 },
                        ],
                        coat,
                        0.30,
                        true,
                    );
                    b.loft(
                        &[
                            Sec { z: fh * 0.64, x: 0.0, y: -1.94, w: 0.13, h: 1.02 },
                            Sec { z: fh * 0.86, x: 0.0, y: -2.35, w: 0.09, h: 0.80 },
                        ],
                        stripe,
                        0.30,
                        true,
                    );
                });
            }
            // Underwing cannon barrels
            self.body(Vec3::new(s * 1.12, -0.52, -3.55), Vec3::new(0.56, 0.50, 2.5), dark, 0.27);
            self.cyl(Vec3::new(s * 1.12, -0.52, -4.4), Vec3::new(s * 1.12, -0.52, -6.3), 0.12, 0.10, steel, 6, true);
        }
    }

    fn cabin(&mut self, p: Vec3, s: f32, foe: bool) {
        let titan = Paint::new(0x434956, 0.0);
        let dark = Paint::new(0x232a35, 0.0);
        let steel = Paint::new(0x586475, 0.0);
        let white = Paint::new(0xd2dce0, 0.0);
        let lit = Paint::new(0xffebc3, 3.0);
        let ruby = Paint::new(0xff3120, 5.0);
        self.sub(Mat4::translate(p).mul(Mat4::scale(Vec3::splat(s))), |b| {
            b.body(Vec3::new(0.0, 4.0, 0.0), Vec3::new(28.0, 12.0, 36.0), titan, 0.27);
            b.loft(&[
                Sec { z: -20.0, x: 0.0, y: 11.0, w: 9.0, h: 2.0 },
                Sec { z: -8.0, x: 0.0, y: 14.0, w: 24.0, h: 5.0 },
                Sec { z: 15.0, x: 0.0, y: 14.0, w: 21.0, h: 5.0 },
            ], dark, 0.32, true);
            b.box3(Vec3::new(0.0, 15.0, 0.0), Vec3::new(41.0, 2.8, 25.0), if foe { ruby } else { lit });
            b.body(Vec3::new(0.0, 19.0, 1.0), Vec3::new(48.0, 6.0, 28.0), if foe { steel } else { white }, 0.27);
        });
    }

    fn capital_liner(&mut self, foe: bool, style: usize) {
        let dark = Paint::new(0x232a35, 0.0);
        let coat = if foe { Paint::new(0x3a3d49, 0.0) } else { Paint::new(0x94a3b0, 0.0) };
        let stripe = if foe { Paint::new(0xb5202a, 0.0) } else { Paint::new(0xeb561a, 0.0) };
        let lit = if foe { Paint::new(0xff3120, 4.5) } else { Paint::new(0xffebc3, 3.0) };

        let len_scale = if style == 2 { 0.85 } else { 1.0 };
        self.loft(&[
            Sec { z: -360.0 * len_scale, x: 0.0, y: 0.0, w: 18.0, h: 14.0 },
            Sec { z: -260.0 * len_scale, x: 0.0, y: 0.0, w: 54.0, h: 36.0 },
            Sec { z: -100.0 * len_scale, x: 0.0, y: 0.0, w: 66.0, h: 48.0 },
            Sec { z: 180.0 * len_scale, x: 0.0, y: 0.0, w: 80.0, h: 56.0 },
            Sec { z: 288.0 * len_scale, x: 0.0, y: 0.0, w: 68.0, h: 45.0 },
        ], dark, 0.39, true);
        self.loft(&[
            Sec { z: -345.0 * len_scale, x: 0.0, y: 12.0, w: 22.0, h: 8.0 },
            Sec { z: -220.0 * len_scale, x: 0.0, y: 30.0, w: 48.0, h: 15.0 },
            Sec { z: 100.0 * len_scale, x: 0.0, y: 36.0, w: 64.0, h: 28.0 },
            Sec { z: 230.0 * len_scale, x: 0.0, y: 24.0, w: 56.0, h: 28.0 },
        ], coat, 0.42, true);
        self.cabin(Vec3::new(0.0, 58.0, 138.0 * len_scale), 1.35, foe);

        if style == 3 {
            // ECLIPSE ring cruiser
            self.band(Vec3::new(0.0, 0.0, -40.0), 178.0, 38.0, 34.0, coat, 28);
            self.band(Vec3::new(0.0, 0.0, -40.0), 182.0, 6.0, 9.0, lit, 28);
        }

        for s in [-1.0f32, 1.0f32] {
            let a = if foe { 104.0 } else { 78.0 };
            self.loft(&[
                Sec { z: -315.0 * len_scale, x: s * 32.0, y: 0.0, w: 14.0, h: 12.0 },
                Sec { z: -50.0 * len_scale, x: s * a, y: 0.0, w: 36.0, h: 26.0 },
                Sec { z: 215.0 * len_scale, x: s * a, y: 0.0, w: 48.0, h: 35.0 },
                Sec { z: 274.0 * len_scale, x: s * a, y: 0.0, w: 38.0, h: 30.0 },
            ], dark, 0.36, true);
            for d in [-1.0f32, 1.0f32] {
                self.loft(&[
                    Sec { z: -230.0 * len_scale, x: s * 54.0, y: 18.0 * d, w: 30.0, h: 9.0 },
                    Sec { z: -48.0 * len_scale, x: s * a, y: 24.0 * d, w: 41.0, h: 14.0 },
                    Sec { z: 212.0 * len_scale, x: s * a, y: 32.0 * d, w: 54.0, h: 18.0 },
                ], coat, 0.36, true);
            }
            self.body(Vec3::new(s * a, 38.0, 50.0 * len_scale), Vec3::new(72.0, 12.0, 44.0), stripe, 0.27);
            for i in 0..8 {
                let z = (-30.0 + (i as f32) * 32.0) * len_scale;
                self.box3(Vec3::new(s * (a + 38.0), 0.0, z), Vec3::new(4.0, 8.0, 10.0), lit);
            }
            self.engine(Vec3::new(s * a, 0.0, 322.0 * len_scale), 30.0, foe);
            self.engine(Vec3::new(s * 29.0, 22.0, 304.0 * len_scale), 18.0, foe);
            self.engine(Vec3::new(s * 29.0, -22.0, 304.0 * len_scale), 18.0, foe);
        }
    }

    fn crown_boss(&mut self) {
        let black = Paint::new(0x141822, 0.0);
        let slate = Paint::new(0x383a46, 0.0);
        let titan = Paint::new(0x4a5160, 0.0);
        let steel = Paint::new(0x637082, 0.0);
        let red = Paint::new(0xb5202a, 0.0);
        let ruby = Paint::new(0xff3120, 5.5);
        let bronze = Paint::new(0xc58551, 0.0);
        for s in [-1.0f32, 1.0f32] {
            self.loft(&[
                Sec { z: -550.0, x: s * 355.0, y: -32.0, w: 18.0, h: 14.0 },
                Sec { z: -340.0, x: s * 298.0, y: -20.0, w: 66.0, h: 44.0 },
                Sec { z: -108.0, x: s * 284.0, y: 0.0, w: 98.0, h: 78.0 },
                Sec { z: 256.0, x: s * 202.0, y: 0.0, w: 134.0, h: 92.0 },
                Sec { z: 450.0, x: s * 124.0, y: 0.0, w: 110.0, h: 74.0 },
            ], black, 0.48, true);
            for d in [1.0f32, -1.0f32] {
                self.loft(&[
                    Sec { z: -630.0, x: s * 372.0, y: d * 28.0, w: 8.0, h: 5.0 },
                    Sec { z: -415.0, x: s * 312.0, y: d * 32.0, w: 54.0, h: 22.0 },
                    Sec { z: -115.0, x: s * 285.0, y: d * 54.0, w: 120.0, h: 46.0 },
                    Sec { z: 184.0, x: s * 236.0, y: d * 72.0, w: 156.0, h: 42.0 },
                    Sec { z: 394.0, x: s * 158.0, y: d * 60.0, w: 150.0, h: 38.0 },
                ], slate, 0.41, true);
                self.loft(&[
                    Sec { z: -580.0, x: s * 356.0, y: d * 32.0, w: 10.0, h: 6.0 },
                    Sec { z: -120.0, x: s * 302.0, y: d * 94.0, w: 32.0, h: 10.0 },
                    Sec { z: 198.0, x: s * 252.0, y: d * 112.0, w: 48.0, h: 12.0 },
                    Sec { z: 430.0, x: s * 142.0, y: d * 78.0, w: 46.0, h: 10.0 },
                ], red, 0.31, true);
            }
            self.engine(Vec3::new(s * 118.0, 0.0, 562.0), 58.0, true);
            self.engine(Vec3::new(s * 228.0, 0.0, 496.0), 36.0, true);
        }
        self.loft(&[
            Sec { z: 108.0, x: 0.0, y: 0.0, w: 68.0, h: 38.0 },
            Sec { z: 216.0, x: 0.0, y: 0.0, w: 186.0, h: 74.0 },
            Sec { z: 426.0, x: 0.0, y: 0.0, w: 160.0, h: 98.0 },
            Sec { z: 528.0, x: 0.0, y: 0.0, w: 62.0, h: 56.0 },
        ], titan, 0.36, true);
        self.cabin(Vec3::new(0.0, 92.0, 362.0), 2.1, true);
        self.band(Vec3::new(0.0, 0.0, 4.0), 206.0, 44.0, 52.0, steel, 36);
        self.band(Vec3::new(0.0, 0.0, 4.0), 209.0, 8.0, 12.0, ruby, 36);
        self.band(Vec3::new(0.0, 0.0, 4.0), 159.0, 7.0, 26.0, bronze, 36);
    }

    fn bastion_boss(&mut self) {
        let dark = Paint::new(0x21242d, 0.0);
        let steel = Paint::new(0x5c6472, 0.0);
        let rust = Paint::new(0x9e3b24, 0.0);
        let ember = Paint::new(0xff4c24, 5.5);
        // Central vertical refinery citadel + 4 armored reactor nacelles
        self.body(Vec3::new(0.0, 0.0, 60.0), Vec3::new(260.0, 340.0, 290.0), dark, 0.32);
        self.body(Vec3::new(0.0, 0.0, -40.0), Vec3::new(190.0, 240.0, 220.0), steel, 0.35);
        for sx in [-1.0f32, 1.0f32] {
            for sy in [-1.0f32, 1.0f32] {
                self.body(Vec3::new(sx * 212.0, sy * 191.0, -70.0), Vec3::new(118.0, 118.0, 390.0), dark, 0.32);
                self.body(Vec3::new(sx * 212.0, sy * 191.0, -140.0), Vec3::new(128.0, 128.0, 90.0), rust, 0.30);
                self.box3(Vec3::new(sx * 212.0, sy * 191.0, -220.0), Vec3::new(66.0, 66.0, 24.0), ember);
                self.engine(Vec3::new(sx * 212.0, sy * 191.0, 260.0), 42.0, true);
            }
            self.body(Vec3::new(sx * 218.0, 0.0, -10.0), Vec3::new(90.0, 420.0, 260.0), steel, 0.32);
        }
        self.cabin(Vec3::new(0.0, 185.0, 95.0), 2.2, true);
    }

    fn oracle_boss(&mut self) {
        let dark = Paint::new(0x1b202b, 0.0);
        let titan = Paint::new(0x4b5365, 0.0);
        let bronze = Paint::new(0xc58551, 0.0);
        let ruby = Paint::new(0xff3824, 5.5);
        let violet_glow = Paint::new(0xff7838, 4.5);
        // Hexagonal fortress surrounding central iris reactor
        self.sub(Mat4::from_quat(Quat::from_axis_angle(Vec3::X, PI * 0.5)), |b| {
            b.band(Vec3::ZERO, 330.0, 96.0, 145.0, dark, 24);
            b.band(Vec3::ZERO, 355.0, 32.0, 64.0, titan, 24);
            b.band(Vec3::ZERO, 242.0, 18.0, 38.0, bronze, 24);
            b.band(Vec3::ZERO, 224.0, 12.0, 18.0, ruby, 24);
        });
        for i in 0..6 {
            let a = (i as f32) * TAU / 6.0;
            let p = Vec3::new(a.cos() * 290.0, a.sin() * 290.0, 0.0);
            self.sub(Mat4::translate(p).mul(Mat4::from_quat(Quat::from_axis_angle(Vec3::Z, a))), |b| {
                b.body(Vec3::ZERO, Vec3::new(110.0, 150.0, 310.0), titan, 0.30);
                b.box3(Vec3::new(0.0, 0.0, -158.0), Vec3::new(42.0, 74.0, 16.0), violet_glow);
                b.engine(Vec3::new(0.0, 0.0, 185.0), 34.0, true);
            });
        }
    }

    fn regent_boss(&mut self) {
        let dark = Paint::new(0x181d26, 0.0);
        let steel = Paint::new(0x525d6d, 0.0);
        let bronze = Paint::new(0xc58551, 0.0);
        let cyan_te = Paint::new(0x32d5c4, 4.5);
        let ruby = Paint::new(0xff3824, 5.5);
        // Twin massive vertical towers connected by armored cross-spans & central gimbal ring
        for sx in [-1.0f32, 1.0f32] {
            self.body(Vec3::new(sx * 220.0, 0.0, 0.0), Vec3::new(136.0, 780.0, 290.0), dark, 0.32);
            self.body(Vec3::new(sx * 220.0, 0.0, -110.0), Vec3::new(148.0, 720.0, 96.0), steel, 0.34);
            for sy in [-1.0f32, 1.0f32] {
                self.body(Vec3::new(sx * 220.0, sy * 315.0, -165.0), Vec3::new(105.0, 105.0, 130.0), bronze, 0.28);
                self.box3(Vec3::new(sx * 220.0, sy * 315.0, -232.0), Vec3::new(62.0, 62.0, 18.0), cyan_te);
                self.engine(Vec3::new(sx * 220.0, sy * 220.0, 210.0), 46.0, true);
            }
            self.engine(Vec3::new(sx * 220.0, 0.0, 220.0), 56.0, true);
        }
        self.body(Vec3::new(0.0, 260.0, 40.0), Vec3::new(420.0, 72.0, 190.0), steel, 0.30);
        self.body(Vec3::new(0.0, -260.0, 40.0), Vec3::new(420.0, 72.0, 190.0), steel, 0.30);
        self.band(Vec3::ZERO, 168.0, 26.0, 32.0, bronze, 28);
        self.band(Vec3::ZERO, 172.0, 8.0, 10.0, ruby, 28);
        self.cabin(Vec3::new(0.0, 315.0, 90.0), 2.3, true);
    }

    fn halo_ring(&mut self) {
        let titan = Paint::new(0x434956, 0.0);
        let bronze = Paint::new(0xc58551, 0.0);
        let dark = Paint::new(0x232a35, 0.0);
        let ruby = Paint::new(0xff3120, 5.0);
        let steel = Paint::new(0x637082, 0.0);
        self.band(Vec3::ZERO, 710.0, 71.0, 60.0, titan, 48);
        self.band(Vec3::ZERO, 638.0, 32.0, 25.0, bronze, 48);
        self.band(Vec3::ZERO, 612.0, 12.0, 50.0, dark, 48);
        self.band(Vec3::ZERO, 601.0, 8.0, 12.0, ruby, 48);
        for j in 0..16 {
            let a = (j as f32) * TAU / 16.0;
            self.sub(Mat4::from_quat(Quat::from_axis_angle(Vec3::Y, a)), |b| {
                b.body(Vec3::new(0.0, 0.0, 676.0), Vec3::new(84.0, 104.0, 118.0), if j % 2 == 0 { titan } else { steel }, 0.27);
            });
        }
    }

    fn core_node(&mut self) {
        let dark = Paint::new(0x232a35, 0.0);
        let bronze = Paint::new(0xc58551, 0.0);
        let ember = Paint::new(0xff5a22, 8.5);
        let steel = Paint::new(0x586475, 0.0);
        let ruby = Paint::new(0xff3120, 6.0);
        self.cyl(Vec3::new(0.0, -24.0, 0.0), Vec3::new(0.0, 24.0, 0.0), 36.0, 36.0, dark, 12, true);
        for s in [-1.0f32, 1.0f32] {
            self.cyl(Vec3::new(0.0, 23.0 * s, 0.0), Vec3::new(0.0, 39.0 * s, 0.0), 34.0, 20.0, bronze, 12, true);
            self.cyl(Vec3::new(0.0, 36.0 * s, 0.0), Vec3::new(0.0, 46.0 * s, 0.0), 19.0, 9.0, ember, 10, true);
            self.band(Vec3::new(0.0, 25.0 * s, 0.0), 46.0, 9.0, 7.0, steel, 16);
            self.band(Vec3::new(0.0, 22.0 * s, 0.0), 46.0, 5.0, 3.5, ruby, 16);
        }
        for i in 0..8 {
            let a = (i as f32) * TAU / 8.0;
            self.sub(Mat4::from_quat(Quat::from_axis_angle(Vec3::Y, a)), |b| {
                b.box3(Vec3::new(0.0, 0.0, 37.0), Vec3::new(10.0, 34.0, 7.0), if i % 2 == 0 { ember } else { steel });
            });
        }
        self.band(Vec3::ZERO, 60.0, 5.0, 9.0, ruby, 20);
    }

    fn rock(&mut self) {
        // Faceted displaced icosahedron-like asteroid
        let col = Paint::new(0x6e6a66, -3.0);
        let lat_steps = 4usize;
        let lon_steps = 8usize;
        let mut pts = Vec::new();
        for i in 0..=lat_steps {
            let v = (i as f32) / (lat_steps as f32);
            let phi = v * PI;
            for j in 0..lon_steps {
                let u = (j as f32) / (lon_steps as f32);
                let theta = u * TAU;
                let dir = Vec3::new(phi.sin() * theta.cos(), phi.cos(), phi.sin() * theta.sin());
                let n = 0.82
                    + 0.24 * (dir.x * 3.1 + dir.y * 2.3).sin()
                    + 0.16 * (dir.z * 4.7 - dir.x * 2.1).cos()
                    + 0.10 * (dir.y * 5.9 + dir.z * 3.7).sin();
                pts.push(dir.mul(n));
            }
        }
        for i in 0..lat_steps {
            for j in 0..lon_steps {
                let jn = (j + 1) % lon_steps;
                let a = pts[i * lon_steps + j];
                let b = pts[i * lon_steps + jn];
                let c = pts[(i + 1) * lon_steps + jn];
                let d = pts[(i + 1) * lon_steps + j];
                let shade = 0.88 + 0.24 * self.rng.f(0.0, 1.0);
                self.quad(a, b, c, d, col.scale(shade));
            }
        }
    }
}

pub fn build_all_meshes() -> MeshLibrary {
    let mut vertices = Vec::with_capacity(48_000 * VERTEX_FLOATS);
    let mut ranges = [ModelRange::default(); MODEL_COUNT];
    let mut nozzles: [Vec<Nozzle>; MODEL_COUNT] = core::array::from_fn(|_| Vec::new());

    for model in 0..MODEL_COUNT {
        let start = (vertices.len() / VERTEX_FLOATS) as u32;
        let bound = {
            let mut b = Builder::new(&mut vertices, &mut nozzles[model], 147 + (model as u32) * 43);
            match model {
                MODEL_KESTREL..=MODEL_GOLIATH => b.fighter(model),
                MODEL_ARK => b.capital_liner(false, 0),
                MODEL_REAVER => b.capital_liner(true, 1),
                MODEL_CROWN => b.crown_boss(),
                MODEL_TENDER => b.capital_liner(false, 2),
                MODEL_TRIDENT => b.capital_liner(false, 1),
                MODEL_ECLIPSE => b.capital_liner(true, 3),
                MODEL_BASTION => b.bastion_boss(),
                MODEL_ORACLE => b.oracle_boss(),
                MODEL_HALO => b.halo_ring(),
                MODEL_CORE => b.core_node(),
                MODEL_REGENT => b.regent_boss(),
                MODEL_ROCK => b.rock(),
                MODEL_DEBRIS => b.body(Vec3::ZERO, Vec3::new(1.2, 0.32, 2.1), Paint::new(0x586475, 0.0), 0.27),
                _ => {}
            }
            b.bound
        };
        let end = (vertices.len() / VERTEX_FLOATS) as u32;
        ranges[model] = ModelRange {
            vertex_start: start,
            vertex_count: end - start,
            bound_radius: bound,
        };
    }

    MeshLibrary { vertices, ranges, nozzles }
}
