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
pub const MODEL_UPLINK: usize = 19;
pub const MODEL_PUPIL: usize = 20;
pub const MODEL_IRIS: usize = 21;
pub const MODEL_GIMBAL: usize = 22;
pub const MODEL_COUNT: usize = 23;

pub const BOSS_MODELS: [usize; 4] = [MODEL_CROWN, MODEL_BASTION, MODEL_ORACLE, MODEL_REGENT];

/// 10 floats per vertex: px, py, pz, nx, ny, nz, r, g, b, surface
/// surface: 0 = metallic hull, -1 = iridescent canopy glass, -3 = rock/ice, > 0 = HDR emissive intensity
pub const VERTEX_FLOATS: usize = 10;

#[derive(Copy, Clone)]
pub struct Paint {
    pub c: Vec3,
    pub s: f32,
}

impl Paint {
    #[inline]
    pub fn new(hex: u32, surf: f32) -> Self {
        Self { c: Vec3::rgb(hex), s: surf }
    }
    #[inline]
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

#[derive(Copy, Clone)]
struct Sec {
    z: f32,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

#[inline]
fn sec(z: f32, x: f32, y: f32, w: f32, h: f32) -> Sec {
    Sec { z, x, y, w, h }
}

// Palette matching upstream ruminotai/perihelion Yard materials
#[inline] fn p_steel() -> Paint { Paint::new(0x586475, 0.0) }
#[inline] fn p_dark() -> Paint { Paint::new(0x232a35, 0.0) }
#[inline] fn p_black() -> Paint { Paint::new(0x10141c, 0.0) }
#[inline] fn p_white() -> Paint { Paint::new(0xbcc6ca, 0.0) }
#[inline] fn p_silver() -> Paint { Paint::new(0x8795a1, 0.0) }
#[inline] fn p_bronze() -> Paint { Paint::new(0xc58551, 0.0) }
#[inline] fn p_titan() -> Paint { Paint::new(0x434956, 0.0) }
#[inline] fn p_slate() -> Paint { Paint::new(0x383943, 0.0) }
#[inline] fn p_orange() -> Paint { Paint::new(0xeb481a, 0.0) }
#[inline] fn p_red() -> Paint { Paint::new(0x9b1923, 0.0) }
#[inline] fn p_navy() -> Paint { Paint::new(0x19314a, 0.0) }
#[inline] fn p_gold() -> Paint { Paint::new(0xf2ae3f, 0.0) }
#[inline] fn p_glass() -> Paint { Paint::new(0x112031, -1.0) }
#[inline] fn p_ice() -> Paint { Paint::new(0x80deff, 4.0) }
#[inline] fn p_hot() -> Paint { Paint::new(0xffb26b, 3.0) }
#[inline] fn p_ruby() -> Paint { Paint::new(0xff3120, 5.0) }
#[inline] fn p_jet() -> Paint { Paint::new(0x42bcff, 12.0) }
#[inline] fn p_ember() -> Paint { Paint::new(0xff4723, 11.0) }
#[inline] fn p_lit() -> Paint { Paint::new(0xffebc3, 2.8) }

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

    #[inline]
    fn push_vert(&mut self, v: Vec3, n: Vec3, p: Paint) {
        let l = v.len();
        if l > self.bound {
            self.bound = l;
        }
        self.verts.extend_from_slice(&[v.x, v.y, v.z, n.x, n.y, n.z, p.c.x, p.c.y, p.c.z, p.s]);
    }

    fn put_tri(&mut self, a: Vec3, b: Vec3, c: Vec3, p: Paint) {
        let n = b.sub(a).cross(c.sub(a));
        if n.len_sq() < 1e-13 {
            return;
        }
        let n = n.unit(Vec3::Y);
        self.push_vert(a, n, p);
        self.push_vert(b, n, p);
        self.push_vert(c, n, p);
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
                sec(a, p.x, p.y, size.x * 0.5, size.y * 0.5),
                sec(b, p.x, p.y, size.x * 0.5, size.y * 0.5),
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

    #[inline]
    fn rod(&mut self, a: Vec3, b: Vec3, r: f32, col: Paint, n: usize) {
        self.cyl(a, b, r, r, col, n, true);
    }

    fn band_arc(&mut self, p: Vec3, r: f32, w: f32, h: f32, col: Paint, n: usize, start: f32, span: f32) {
        let q = Vec3::Y.mul(h * 0.5);
        for i in 0..n {
            let a = start + (i as f32) * span / (n as f32);
            let b = start + ((i + 1) as f32) * span / (n as f32);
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
            if i == 0 && span < TAU - 0.01 {
                self.quad(pd.sub(q), pd.add(q), pa.add(q), pa.sub(q), col);
            }
            if i + 1 == n && span < TAU - 0.01 {
                self.quad(pb.sub(q), pb.add(q), pc.add(q), pc.sub(q), col);
            }
        }
    }

    #[inline]
    fn band(&mut self, p: Vec3, r: f32, w: f32, h: f32, col: Paint, n: usize) {
        self.band_arc(p, r, w, h, col, n, 0.0, TAU);
    }

    /// Smooth-normal wraparound laminated canopy with steel/bronze sills and structural bulkhead hoops.
    fn canopy(&mut self, profiles: &[Sec], arch: usize, trim: Paint, has_spine: bool) {
        let count = profiles.len();
        let m: usize = 20;
        let pt = |i: usize, j: usize, add: f32| -> Vec3 {
            let a = profiles[i];
            let angle = PI * (j as f32) / (m as f32);
            Vec3::new(a.x + angle.cos() * (a.w + add), a.y + angle.sin() * (a.h + add), a.z)
        };
        let glass = p_glass();
        let push_glass = |b: &mut Self, i: usize, j: usize| {
            let angle = PI * (j as f32) / (m as f32);
            let across = Vec3::new(-angle.sin() * profiles[i].w, angle.cos() * profiles[i].h, 0.0);
            let p_cur = pt(i, j, 0.0);
            let p_prev = pt(i.saturating_sub(1), j, 0.0);
            let p_next = pt((i + 1).min(count - 1), j, 0.0);
            let along = p_cur.sub(p_prev).unit(Vec3::ZERO).add(p_next.sub(p_cur).unit(Vec3::ZERO));
            let n_local = across.cross(along).unit(Vec3::Y);
            let n_world = b.xf.transform_dir(n_local).unit(Vec3::Y);
            let p_world = b.t(p_cur);
            b.push_vert(p_world, n_world, glass);
        };
        for i in 0..(count - 1) {
            for j in 0..m {
                push_glass(self, i, j);
                push_glass(self, i, j + 1);
                push_glass(self, i + 1, j + 1);
                push_glass(self, i, j);
                push_glass(self, i + 1, j + 1);
                push_glass(self, i + 1, j);
            }
            for &j in &[0usize, m] {
                let a = pt(i, j, 0.0);
                let b = pt(i + 1, j, 0.0);
                let outward = Vec3::X.mul(if j == 0 { 1.0 } else { -1.0 });
                self.quad(a, b, b.sub(Vec3::Y.mul(0.39)), a.sub(Vec3::Y.mul(0.39)), p_dark());
                self.quad(
                    a.sub(Vec3::Y.mul(0.31)),
                    b.sub(Vec3::Y.mul(0.31)),
                    b.sub(outward.mul(0.17)).sub(Vec3::Y.mul(0.48)),
                    a.sub(outward.mul(0.17)).sub(Vec3::Y.mul(0.48)),
                    trim,
                );
                self.rod(a, b, 0.082, p_black(), 6);
                self.rod(a.add(outward.mul(0.056)), b.add(outward.mul(0.056)), 0.04, p_steel(), 6);
                self.rod(
                    a.add(outward.mul(0.026)).sub(Vec3::Y.mul(0.12)),
                    b.add(outward.mul(0.026)).sub(Vec3::Y.mul(0.12)),
                    0.022,
                    p_bronze(),
                    5,
                );
                for k in 0..5 {
                    let q = a.lerp(b, (k as f32 + 0.5) / 5.0).add(outward.mul(0.086)).sub(Vec3::Y.mul(0.021));
                    self.rod(q, q.add(outward.mul(0.022)), 0.025, if k == 1 { p_bronze() } else { p_silver() }, 5);
                }
            }
        }
        for &i in &[0usize, count - 1] {
            let mid = Vec3::new(profiles[i].x, profiles[i].y, profiles[i].z);
            for j in 0..m {
                self.tri(mid, pt(i, j, 0.0), pt(i, j + 1, 0.0), p_dark());
            }
            self.quad(
                pt(i, 0, 0.0),
                pt(i, m, 0.0),
                pt(i, m, 0.0).sub(Vec3::Y.mul(0.39)),
                pt(i, 0, 0.0).sub(Vec3::Y.mul(0.39)),
                p_dark(),
            );
        }
        for &i in &[0usize, arch, count - 1] {
            for j in 0..m {
                let a = pt(i, j, 0.0);
                let b = pt(i, j + 1, 0.0);
                self.rod(a, b, if i == arch { 0.053 } else { 0.09 }, p_black(), 6);
                self.rod(
                    pt(i, j, 0.042),
                    pt(i, j + 1, 0.042),
                    if i == arch { 0.028 } else { 0.056 },
                    if i == arch { p_titan() } else { trim },
                    6,
                );
            }
        }
        for i in 0..(count - 1) {
            for &j in &[2usize, m - 2] {
                self.rod(pt(i, j, 0.009), pt(i + 1, j, 0.009), 0.016, p_dark(), 5);
            }
        }
        if has_spine {
            for i in 0..(count - 1) {
                self.rod(pt(i, m / 2, 0.018), pt(i + 1, m / 2, 0.018), 0.052, p_titan(), 6);
            }
        }
    }

    fn emblem(&mut self, side: f32, paint: Paint, p: Vec3, angle: f32, scale: f32) {
        let m = Mat4::translate(p)
            .mul(Mat4::rot_z(angle))
            .mul(Mat4::rot_y(side * 0.28))
            .mul(Mat4::scale(Vec3::splat(scale)));
        self.sub(m, |b| {
            for i in 0..3 {
                let fi = i as f32;
                let a = side * (fi * 0.14 - 0.17);
                b.quad(
                    Vec3::new(a, 0.0, -0.5 + fi * 0.11),
                    Vec3::new(a + 0.1 * side, 0.0, -0.5 + fi * 0.11),
                    Vec3::new(a + side * 0.32, 0.0, 0.46 - fi * 0.1),
                    Vec3::new(a + side * 0.22, 0.0, 0.46 - fi * 0.1),
                    paint,
                );
            }
        });
    }

    /// High-detail multi-ring turbine engine with stator vanes, cooling louvers & bronze fuel conduits.
    fn engine(&mut self, p: Vec3, r: f32, foe: bool, detailed: bool) {
        let scale_len = self.xf.transform_dir(Vec3::X).len();
        self.nozzles.push(Nozzle { pos: self.t(p), r: r * scale_len });
        let n = if detailed { 24 } else { 14 };
        let outer_glow = if foe { Paint::new(0xff4623, 3.6) } else { Paint::new(0x279dff, 3.8) };
        let mid_ring = if foe { Paint::new(0x812212, 1.34) } else { Paint::new(0x0e5198, 1.36) };
        let core_ring = if foe { p_ember() } else { p_jet() };
        let hot_core = if foe { p_hot() } else { p_ice() };
        let band_glow = if foe { p_ruby() } else { p_ice() };
        self.sub(Mat4::translate(p).mul(Mat4::scale(Vec3::splat(r))), |b| {
            b.cyl(Vec3::new(0.0, 0.0, -2.48), Vec3::new(0.0, 0.0, -0.35), 1.08, 1.24, p_dark(), n, true);
            b.cyl(Vec3::new(0.0, 0.0, -0.46), Vec3::new(0.0, 0.0, -0.09), 1.12, 1.0, p_bronze(), n, true);
            b.cyl(Vec3::new(0.0, 0.0, -0.12), Vec3::new(0.0, 0.0, 0.01), 1.03, 0.91, p_black(), n, true);
            b.cyl(Vec3::ZERO, Vec3::new(0.0, 0.0, 0.03), 0.825, 0.82, outer_glow, n, true);
            b.cyl(Vec3::new(0.0, 0.0, 0.033), Vec3::new(0.0, 0.0, 0.046), 0.738, 0.715, mid_ring, n, true);
            b.cyl(Vec3::new(0.0, 0.0, 0.047), Vec3::new(0.0, 0.0, 0.055), 0.656, 0.641, core_ring, n, true);
            b.cyl(Vec3::new(0.0, 0.0, 0.056), Vec3::new(0.0, 0.0, 0.061), 0.471, 0.467, hot_core, n, true);
            b.cyl(Vec3::new(0.0, 0.0, -1.74), Vec3::new(0.0, 0.0, -1.57), 1.29, 1.29, p_silver(), n, false);
            b.cyl(Vec3::new(0.0, 0.0, -0.82), Vec3::new(0.0, 0.0, -0.62), 1.26, 1.28, p_titan(), n, false);
            let petals = if detailed { 16 } else { 8 };
            for i in 0..petals {
                b.sub(Mat4::rot_z((i as f32) * TAU / (petals as f32)), |b2| {
                    b2.box3(Vec3::new(0.0, 1.17, -1.14), Vec3::new(4.2 / (petals as f32), 0.22, 1.2), if i % 3 == 0 { p_slate() } else { p_steel() });
                    if detailed {
                        b2.box3(Vec3::new(0.0, 1.04, -0.26), Vec3::new(3.8 / (petals as f32), 0.13, 0.43), p_silver());
                        b2.box3(Vec3::new(0.0, 1.31, -1.12), Vec3::new(2.2 / (petals as f32), 0.056, 0.64), if i % 4 != 0 { p_dark() } else { p_bronze() });
                    }
                });
            }
            if detailed {
                for j in 0..12 {
                    b.sub(Mat4::rot_z((j as f32) * TAU / 12.0), |b2| {
                        b2.box3(Vec3::new(0.0, 0.77, 0.057), Vec3::new(0.043, 0.23, 0.055), p_bronze());
                    });
                }
                b.cyl(Vec3::new(0.0, 0.0, -2.2), Vec3::new(0.0, 0.0, -2.0), 1.19, 1.23, band_glow, n, false);
                for i in 0..6 {
                    b.sub(Mat4::rot_z((i as f32) * TAU / 6.0), |b2| {
                        b2.rod(Vec3::new(0.0, 1.3, -2.33), Vec3::new(0.0, 1.35, -0.63), 0.046, p_bronze(), 6);
                    });
                }
            }
        });
    }

    fn foil(&mut self, side: f32, length: f32, z: f32, rise: f32, kick: f32, width: f32, shell: Paint, accent: Paint, foe: bool) {
        let nav = if foe { p_ruby() } else { p_ice() };
        let rot_m = Mat4::translate(Vec3::new(0.0, 0.0, z)).mul(Mat4::rot_y(side * PI * 0.5));
        self.sub(rot_m, |b| {
            let q = |u: f32, h: f32, sz: f32, off: f32| sec(u * length, -side * (kick * u + off), rise * u, width * sz, h);
            b.loft(&[q(0.08, 0.52, 1.0, 0.0), q(0.46, 0.36, 0.86, 0.0), q(0.86, 0.19, 0.42, 0.0), q(1.0, 0.08, 0.18, 0.0)], shell, 0.31, true);
            b.loft(&[q(0.16, 0.57, 0.42, 0.44 * width), q(0.54, 0.355, 0.28, 0.39 * width), q(0.96, 0.145, 0.15, 0.095 * width)], p_dark(), 0.36, true);
            b.loft(&[q(0.50, 0.39, 0.80, 0.0), q(0.61, 0.33, 0.70, 0.0)], accent, 0.36, true);
            b.loft(&[q(0.84, 0.222, 0.47, 0.0), q(0.89, 0.196, 0.39, 0.0)], accent, 0.36, true);
            for j in 0..3 {
                let fj = j as f32;
                b.loft(
                    &[q(0.635 + fj * 0.025, 0.31 - fj * 0.013, 0.65 - fj * 0.015, 0.0), q(0.65 + fj * 0.025, 0.302 - fj * 0.013, 0.64 - fj * 0.015, 0.0)],
                    if j == 0 { p_white() } else { p_steel() },
                    0.36,
                    true,
                );
            }
        });
        let tip = Vec3::new(length * side, rise, z + kick);
        self.body(tip, Vec3::new(0.29, 0.38, 2.32), p_dark(), 0.27);
        self.rod(tip.sub(Vec3::Z.mul(1.22)), tip.sub(Vec3::Z.mul(1.95)), 0.085, p_steel(), 8);
        self.body(tip.add(Vec3::Y.mul(0.14)), Vec3::new(0.32, 0.185, 1.36), accent, 0.27);
        self.box3(tip.add(Vec3::Z.mul(1.17)), Vec3::new(0.11, 0.105, 0.085), nav);
        for i in 0..4 {
            let fi = i as f32;
            self.rod(tip.sub(Vec3::Z.mul(1.24 + fi * 0.17)), tip.sub(Vec3::Z.mul(1.33 + fi * 0.17)), 0.11, p_bronze(), 7);
        }
    }

    fn service_port(&mut self, a: Vec3, r: f32, edge: Paint, c: Paint) {
        self.cyl(a.sub(Vec3::Y.mul(r * 0.12)), a.add(Vec3::Y.mul(r * 0.21)), r * 1.15, r, edge, 14, true);
        self.cyl(a.add(Vec3::Y.mul(r * 0.22)), a.add(Vec3::Y.mul(r * 0.24)), r * 0.81, r * 0.78, p_dark(), 14, true);
        self.cyl(a.add(Vec3::Y.mul(r * 0.24)), a.add(Vec3::Y.mul(r * 0.28)), r * 0.67, r * 0.62, c, 12, true);
        for j in 0..8 {
            self.sub(Mat4::translate(a).mul(Mat4::rot_y((j as f32) * TAU / 8.0)).mul(Mat4::scale(Vec3::splat(r))), |b| {
                b.box3(Vec3::new(0.0, 0.203, 0.89), Vec3::new(0.11, 0.065, 0.097), p_black());
            });
        }
    }

    /// Dense architectural superstructure greebling for capital warships & fortresses.
    fn city(&mut self, a: Vec3, w: f32, l: f32, h: f32, col: Paint, nx: usize, nz: usize, foe: bool) {
        let sx = w / (nx as f32);
        let sz = l / (nz as f32);
        for i in 0..nx {
            for j in 0..nz {
                let hh = h * self.rng.f(0.13, 1.0);
                if self.rng.usize(13) == 0 {
                    continue;
                }
                let b = a.add(Vec3::new(-w * 0.5 + (i as f32 + 0.5) * sx, hh * 0.5, -l * 0.5 + (j as f32 + 0.5) * sz));
                let shade = self.rng.f(0.44, 1.38);
                let bw = sx * self.rng.f(0.52, 0.97);
                let bl = sz * self.rng.f(0.61, 0.99);
                self.box3(b, Vec3::new(bw, hh, bl), col.scale(shade));
                if self.rng.usize(8) < 2 {
                    let top_col = if self.rng.usize(4) == 1 { if foe { p_ruby() } else { p_hot() } } else { p_steel() };
                    self.box3(b.add(Vec3::Y.mul(hh * 0.54)), Vec3::new(sx * 0.58, hh * 0.16, sz * 0.27), top_col);
                }
            }
        }
    }

    fn cabin(&mut self, p: Vec3, s: f32, foe: bool) {
        self.sub(Mat4::translate(p).mul(Mat4::scale(Vec3::splat(s))), |b| {
            b.body(Vec3::new(0.0, 4.0, 0.0), Vec3::new(28.0, 12.0, 36.0), p_titan(), 0.27);
            b.loft(&[sec(-21.0, 0.0, 11.0, 9.0, 1.0), sec(-9.0, 0.0, 14.0, 24.0, 5.0), sec(15.0, 0.0, 14.0, 21.0, 5.0)], p_dark(), 0.36, true);
            b.box3(Vec3::new(0.0, 15.0, 0.0), Vec3::new(41.0, 2.7, 25.0), if foe { p_ruby() } else { p_lit() });
            b.body(Vec3::new(0.0, 19.0, 1.0), Vec3::new(49.0, 6.0, 28.0), if foe { p_steel() } else { p_white() }, 0.27);
            for j in -4..=4 {
                let x = 4.0 * (j as f32);
                b.box3(Vec3::new(x, 15.0, -12.86), Vec3::new(1.15, 5.0, 1.5), p_titan());
                let h = b.rng.f(4.0, 28.0);
                b.rod(Vec3::new(x, 21.0, 2.0), Vec3::new(x, 21.0 + h, 2.0), 0.44, p_silver(), 6);
                if j % 3 == 0 {
                    b.box3(Vec3::new(x, 21.0 + h, 2.0), Vec3::new(0.84, 1.35, 0.84), p_ruby());
                }
            }
        });
    }

    fn pylon(&mut self, p: Vec3, scale: f32, foe: bool) {
        self.sub(Mat4::translate(p).mul(Mat4::scale(Vec3::splat(scale))), |b| {
            b.rod(Vec3::ZERO, Vec3::Y.mul(4.0), 9.0, p_black(), 10);
            b.cyl(Vec3::Y.mul(4.0), Vec3::Y.mul(8.0), 10.0, 7.0, p_titan(), 10, true);
            b.body(Vec3::new(0.0, 9.0, 0.0), Vec3::new(18.0, 8.0, 19.0), if foe { p_steel() } else { p_white() }, 0.27);
            for &s in &[-1.0f32, 1.0] {
                b.rod(Vec3::new(s * 4.0, 9.0, 0.0), Vec3::new(s * 4.0, 12.0, -29.0), 1.76, p_dark(), 7);
                b.rod(Vec3::new(s * 4.0, 11.0, -22.0), Vec3::new(s * 4.0, 12.0, -28.0), 2.09, p_silver(), 7);
                b.rod(Vec3::new(s * 4.0, 12.0, -28.0), Vec3::new(s * 4.0, 12.0, -29.4), 1.57, if foe { p_ruby() } else { p_ice() }, 7);
                b.box3(Vec3::new(s * 8.0, 8.0, 1.0), Vec3::new(4.0, 5.0, 12.0), p_bronze());
            }
        });
    }

    fn build_kestrel(&mut self) {
        let coat = p_white();
        let stripe = p_orange();
        let spread = 2.26f32;
        let er = 0.83f32;
        let len = 7.55f32;
        self.loft(&[sec(-len, 0.0, -0.29, 0.15, 0.12), sec(-4.0, 0.0, -0.07, 0.77, 0.59), sec(-0.7, 0.0, 0.0, 1.41, 0.95), sec(2.9, 0.0, 0.035, 1.66, 0.9), sec(4.53, 0.0, 0.12, 0.96, 0.53)], p_dark(), 0.52, true);
        self.loft(&[sec(-len - 0.04, 0.0, -0.24, 0.14, 0.11), sec(-3.91, 0.0, 0.2, 0.79, 0.42), sec(-0.76, 0.0, 0.36, 1.5, 0.61), sec(2.92, 0.0, 0.4, 1.58, 0.68), sec(4.2, 0.0, 0.43, 0.98, 0.28)], coat, 0.58, true);
        self.canopy(&[sec(-4.24, 0.0, 0.542, 0.375, 0.135), sec(-3.68, 0.0, 0.747, 0.542, 0.394), sec(-2.93, 0.0, 0.931, 0.698, 0.668), sec(-2.48, 0.0, 1.034, 0.736, 0.743), sec(-1.627, 0.0, 1.098, 0.779, 0.824), sec(-0.79, 0.0, 1.147, 0.728, 0.76)], 3, p_steel(), false);
        self.loft(&[sec(-0.82, 0.0, 1.17, 0.78, 0.72), sec(-0.5, 0.0, 1.18, 0.748, 0.686), sec(1.42, 0.0, 1.08, 0.58, 0.45), sec(3.75, 0.0, 0.76, 0.38, 0.19)], coat, 0.54, true);
        self.loft(&[sec(-len, 0.0, -0.22, 0.085, 0.14), sec(-4.24, 0.0, 0.366, 0.22, 0.23)], stripe, 0.36, true);
        self.loft(&[sec(-0.83, 0.0, 1.7, 0.228, 0.205), sec(1.16, 0.0, 1.47, 0.19, 0.13), sec(3.7, 0.0, 0.928, 0.13, 0.057)], stripe, 0.36, true);
        self.body(Vec3::new(0.0, 0.06, 4.26), Vec3::new(1.88, 0.82, 0.65), p_black(), 0.27);
        for j in 0..5 {
            self.box3(Vec3::new(0.0, -0.24 + (j as f32) * 0.141, 4.61), Vec3::new(1.35, 0.055, 0.1), p_steel());
        }
        self.box3(Vec3::new(0.0, 0.51, 4.4), Vec3::new(1.08, 0.074, 0.08), p_ice());

        for &s in &[-1.0f32, 1.0] {
            self.foil(s, 8.15, 0.48, -0.73, 3.97, 2.4, coat, stripe, false);
            let x = spread * s;
            self.loft(&[sec(-4.18, x * 0.63, -0.32, 0.24, 0.19), sec(-1.79, x, 0.0, er * 1.04, er * 1.03), sec(2.42, x, 0.09, er * 1.47, er * 1.4), sec(3.3, x, 0.0, er * 1.35, er * 1.26)], p_titan(), 0.48, true);
            self.loft(&[sec(-2.32, x, 0.17, 0.72 * er, 0.51 * er), sec(-0.27, x, 0.48, 0.97 * er, er * 0.86), sec(2.23, x, 0.59, 1.45 * er, 0.91 * er), sec(2.86, x, 0.61, er * 1.13, er * 0.7)], coat, 0.41, true);
            self.engine(Vec3::new(x, 0.0, 4.93), er, false, true);
            let h = 3.04f32;
            self.sub(Mat4::translate(Vec3::new(x + s * 0.36, 0.61, 1.32)).mul(Mat4::rot_z(-s * 0.47)).mul(Mat4::rot_x(-PI * 0.5)), |b| {
                b.loft(&[sec(0.0, 0.0, -0.91, 0.235, 1.84), sec(h * 0.72, 0.0, -2.08, 0.102, 0.93), sec(h, 0.0, -2.62, 0.057, 0.61)], coat, 0.29, true);
                b.loft(&[sec(h * 0.64, 0.0, -1.96, 0.134, 1.06), sec(h * 0.87, 0.0, -2.37, 0.094, 0.81)], stripe, 0.30, true);
                b.box3(Vec3::new(0.0, -2.6, h), Vec3::new(0.111, 1.13, 0.05), p_dark());
                b.box3(Vec3::new(0.0, -3.14, h), Vec3::new(0.086, 0.16, 0.079), if s > 0.0 { p_ice() } else { p_ruby() });
            });
            self.body(Vec3::new(x, 0.2, -1.96), Vec3::new(1.36 * er, er, 0.62), p_black(), 0.27);
            for j in 0..5 {
                let fj = j as f32;
                self.box3(Vec3::new(x, er * 0.52 + fj * 0.09, -1.76 + fj * 0.196), Vec3::new(0.78 * er, 0.125, 0.136), if j % 2 != 0 { p_steel() } else { p_dark() });
            }
            self.loft(&[sec(-4.9, s * 0.72, -0.24, 0.19, 0.27), sec(-3.15, s * 1.06, 0.012, 0.28, 0.42), sec(0.17, s * 1.51, 0.46, 0.53, 0.54), sec(2.31, s * 1.52, 0.38, 0.44, 0.57)], stripe, 0.36, true);
            self.body(Vec3::new(s * 1.11, -0.52, -3.58), Vec3::new(0.59, 0.53, 2.58), p_dark(), 0.27);
            self.rod(Vec3::new(s * 1.11, -0.52, -4.4), Vec3::new(s * 1.11, -0.52, -6.37), 0.126, p_steel(), 8);
            self.box3(Vec3::new(x, 0.175, 2.61), Vec3::new(1.91 * er, 0.18, 0.5), p_bronze());
            for j in 0..7 {
                let fj = j as f32;
                self.box3(Vec3::new(s * 0.69, 1.035, 1.58 + fj * 0.241), Vec3::new(0.35, 0.117, 0.148), if j == 6 { p_bronze() } else { p_dark() });
                self.box3(Vec3::new(s * 0.69, 1.113, 1.58 + fj * 0.241), Vec3::new(0.273, 0.051, 0.049), p_silver());
                self.box3(Vec3::new(s * 1.314, 0.21, -1.28 + fj * 0.23), Vec3::new(0.251, 0.431, 0.14), p_dark());
            }
            for j in 0..3 {
                let fj = j as f32;
                let cx = s * (1.05 + fj * 0.175);
                self.rod(Vec3::new(cx, 1.08, 0.72), Vec3::new(cx, 1.041, 2.84), 0.066, if j == 0 { p_bronze() } else { p_steel() }, 6);
                self.rod(Vec3::new(cx, 1.041, 2.84), Vec3::new(cx, 0.74, 3.56), 0.066, if j == 0 { p_bronze() } else { p_steel() }, 6);
                self.box3(Vec3::new(x + s * 0.24, 1.33, 1.9 - 0.219 * fj), Vec3::new(0.53, 0.083, 0.11), stripe);
            }
            self.box3(Vec3::new(s * 0.784, 1.08, 0.86), Vec3::new(0.38, 0.079, 0.155), p_ice());
            self.box3(Vec3::new(s * 0.79, 0.38, 4.37), Vec3::new(0.133, 0.069, 0.145), p_hot());
            self.emblem(s, p_navy(), Vec3::new(s * 3.21, 0.168, 0.84), -s * 0.13, 1.12);
            for j in 0..3 {
                let fj = j as f32;
                self.body(Vec3::new(s * (3.27 + 0.29 * fj), 0.131 - fj * 0.041, 2.02 + fj * 0.157), Vec3::new(0.215, 0.247, 1.49), p_navy(), 0.27);
                self.box3(Vec3::new(s * (3.27 + 0.29 * fj), 0.268 - fj * 0.041, 2.64 + fj * 0.157), Vec3::new(0.112, 0.055, 0.16), if j == 0 { p_ice() } else { p_bronze() });
            }
            // craftTrim for KESTREL (ventral bays, heat exchangers, wing slats & formation lights)
            self.craft_ventral_bay(s, 2.26, -0.954, 1.02, 0.86, 0.43, -0.875, -0.49);
            self.sub(Mat4::translate(Vec3::new(s * 2.26, 0.434, -1.426)).mul(Mat4::rot_x(-0.334)), |b| {
                b.body(Vec3::new(0.0, 0.095, -0.44), Vec3::new(0.92, 0.17, 0.68), p_titan(), 0.27);
                for j in 0..5 {
                    b.box3(Vec3::new(s * ((j as f32) - 2.0) * 0.148, 0.181, -0.462), Vec3::new(0.073, 0.04, 0.48), if j == 1 { p_bronze() } else { p_steel() });
                }
            });
            for j in 0..4 {
                let a = Vec3::new(s * (1.75 + 0.202 * (j as f32)), 1.171, 2.914);
                let c = if j % 2 != 0 { p_steel() } else { p_bronze() };
                self.rod(a, a.add(Vec3::new(0.008, -0.11, 0.42)), 0.052, c, 6);
                self.rod(a.add(Vec3::new(0.008, -0.11, 0.42)), a.add(Vec3::new(0.008, -0.36, 0.826)), 0.052, c, 6);
            }
            self.body(Vec3::new(s * 0.99, 0.71, -2.11), Vec3::new(0.74, 0.34, 1.36), p_dark(), 0.27);
            for j in 0..7 {
                self.box3(Vec3::new(s * 1.073, 0.87, -2.48 + (j as f32) * 0.135), Vec3::new(0.419, 0.107, 0.071), if j == 0 { p_orange() } else { p_steel() });
            }
            self.body(Vec3::new(s * 0.82, 0.66, -3.29), Vec3::new(0.307, 0.32, 0.68), p_orange(), 0.27);
            self.box3(Vec3::new(s * 0.82, 0.82, -3.37), Vec3::new(0.224, 0.039, 0.153), p_lit());
            self.service_port(Vec3::new(s * 2.265, 1.38, 2.153), 0.192, p_black(), p_titan());
            for j in 0..3 {
                let fj = j as f32;
                let rx = 3.57 + fj * 0.156;
                let rz = 1.28 + fj * 0.09;
                self.rod(Vec3::new(rx * s, 0.061, rz), Vec3::new(rx * s, 0.023, rz + 1.11), 0.072, if j == 0 { p_bronze() } else { p_steel() }, 6);
            }
            self.sub(Mat4::translate(Vec3::new(s * 5.7, -0.54, 4.45)).mul(Mat4::rot_z(-s * 0.09)).mul(Mat4::rot_y(-s * 0.19)), |b| {
                b.body(Vec3::ZERO, Vec3::new(3.35, 0.13, 0.33), p_dark(), 0.27);
                b.body(Vec3::new(0.0, 0.047, 0.09), Vec3::new(3.08, 0.082, 0.246), p_steel(), 0.27);
                for i in -2..=2 {
                    b.box3(Vec3::new((i as f32) * 0.61, 0.096, 0.12), Vec3::new(0.11, 0.09, 0.38), p_bronze());
                }
            });
            for j in 0..3 {
                let fj = j as f32;
                self.box3(Vec3::new(s * (5.7 + 0.23 * fj), -0.218 - fj * 0.033, 2.256 + fj * 0.19), Vec3::new(0.146, 0.082, 0.27), if j == 2 { p_orange() } else { p_slate() });
            }
            self.body(Vec3::new(s * 8.15, -0.546, 4.46), Vec3::new(0.17, 0.068, 0.223), if s > 0.0 { Paint::new(0x4bffc5, 3.0) } else { p_ruby() }, 0.27);
        }
    }

    fn craft_ventral_bay(&mut self, s: f32, x: f32, y: f32, z_off: f32, k: f32, u: f32, bottom: f32, z: f32) {
        self.sub(Mat4::translate(Vec3::new(x * s, y, z_off)).mul(Mat4::scale(Vec3::splat(k))), |b| {
            b.body(Vec3::ZERO, Vec3::new(1.37, 0.43, 3.46), p_slate(), 0.41);
            b.body(Vec3::new(0.0, -0.22, 0.0), Vec3::new(1.164, 0.19, 3.217), p_black(), 0.27);
            for &i in &[-1.0f32, 1.0] {
                let p = Vec3::new(i * 0.254, -0.31, -0.071);
                b.body(p, Vec3::new(0.449, 0.082, 2.74), if i > 0.0 { p_steel() } else { p_titan() }, 0.27);
                b.box3(p.add(Vec3::new(0.119, -0.053, -0.832)), Vec3::new(0.045, 0.044, 0.771), if i > 0.0 { p_gold() } else { p_bronze() });
                b.rod(Vec3::new(i * 0.585, -0.21, -1.42), Vec3::new(i * 0.585, -0.221, 1.39), 0.073, p_bronze(), 6);
            }
            for j in 0..5 {
                b.body(Vec3::new(0.0, -0.272, 1.57 + (j as f32) * 0.176), Vec3::new(0.904, 0.217, 0.101), if j == 0 { p_orange() } else { p_dark() }, 0.27);
            }
            b.box3(Vec3::new(0.0, -0.32, -1.419), Vec3::new(0.57, 0.07, 0.14), p_lit());
        });
        self.body(Vec3::new(s * u, bottom + 0.17, z), Vec3::new(u * 1.52, 0.586, 2.06), p_dark(), 0.37);
        for j in 0..5 {
            self.box3(Vec3::new(s * u, bottom - 0.126, z - 0.71 + (j as f32) * 0.346), Vec3::new(u * 1.06, 0.067, 0.152), if j == 0 { p_bronze() } else { p_titan() });
        }
        self.box3(Vec3::new(s * u, bottom - 0.157, z + 0.714), Vec3::new(u * 0.87, 0.031, 0.089), if s > 0.0 { p_ice() } else { p_ruby() });
    }

    fn build_needle(&mut self) {
        let coat = Paint::new(0x173c58, 0.0);
        let accent = Paint::new(0x1bc6ba, 0.0);
        let bone = Paint::new(0xbfc4ba, 0.0);
        self.loft(&[sec(-10.0, 0.0, -0.07, 0.11, 0.075), sec(-4.0, 0.0, -0.12, 0.85, 0.67), sec(0.0, 0.0, 0.05, 1.17, 1.02), sec(3.1, 0.0, 0.1, 1.04, 0.91), sec(4.19, 0.0, 0.13, 0.69, 0.68)], coat, 0.57, true);
        self.canopy(&[sec(-6.64, 0.0, 0.305, 0.266, 0.14), sec(-5.12, 0.0, 0.488, 0.565, 0.542), sec(-3.51, 0.0, 0.736, 0.8, 0.762), sec(-2.84, 0.0, 0.834, 0.801, 0.782), sec(-1.89, 0.0, 0.928, 0.766, 0.759), sec(-1.0, 0.0, 0.957, 0.713, 0.65)], 3, p_bronze(), false);
        self.loft(&[sec(-1.06, 0.0, 0.96, 0.81, 0.69), sec(0.06, 0.0, 0.91, 0.79, 0.56), sec(2.88, 0.0, 0.84, 0.49, 0.21)], bone, 0.62, true);
        self.loft(&[sec(-10.08, 0.0, -0.04, 0.087, 0.094), sec(-6.26, 0.0, 0.36, 0.21, 0.18)], accent, 0.36, true);
        self.loft(&[sec(-6.33, 0.0, 0.094, 0.41, 0.18), sec(-4.96, 0.0, 0.21, 0.79, 0.41), sec(-3.23, 0.0, 0.35, 0.99, 0.49), sec(-0.49, 0.0, 0.27, 1.11, 0.79)], p_navy(), 0.43, true);
        self.engine(Vec3::new(0.0, 0.16, 5.58), 0.88, false, true);
        for &s in &[-1.0f32, 1.0] {
            self.foil(s, 7.28, 0.49, -1.45, 4.63, 2.14, coat, accent, false);
            self.loft(&[sec(-7.17, s * 2.91, -0.82, 0.09, 0.08), sec(-1.8, s * 2.65, -0.18, 0.45, 0.54), sec(1.41, s * 2.68, 0.13, 0.65, 0.71), sec(4.38, s * 3.07, 0.14, 0.51, 0.54)], bone, 0.36, true);
            self.loft(&[sec(-5.61, s * 2.68, -0.68, 0.08, 0.09), sec(-0.18, s * 2.48, 0.14, 0.6, 0.39), sec(1.34, s * 2.69, 0.44, 0.49, 0.59), sec(3.21, s * 2.77, 0.34, 0.56, 0.47)], coat, 0.36, true);
            self.loft(&[sec(-4.67, s * 0.74, 0.0, 0.12, 0.07), sec(-1.22, s * 1.68, 0.04, 1.12, 0.18), sec(0.5, s * 1.58, 0.16, 1.32, 0.22)], accent, 0.36, true);
            self.loft(&[sec(-1.54, s * 0.86, -0.08, 0.12, 0.22), sec(0.08, s * 1.6, 0.07, 0.91, 0.32), sec(1.31, s * 1.52, 0.18, 1.01, 0.27)], p_dark(), 0.36, true);
            self.engine(Vec3::new(s * 3.11, 0.11, 4.97), 0.43, false, true);
            self.sub(Mat4::translate(Vec3::new(2.72 * s, 0.46, 1.12)).mul(Mat4::rot_z(-1.05 * s)).mul(Mat4::rot_x(-PI * 0.5)), |b| {
                b.loft(&[sec(0.0, 0.0, -0.64, 0.18, 1.49), sec(2.0, 0.0, -2.41, 0.091, 0.73), sec(3.03, 0.0, -3.43, 0.041, 0.38)], accent, 0.36, true);
                b.loft(&[sec(0.41, 0.0, -0.99, 0.17, 1.152), sec(2.47, 0.0, -2.89, 0.085, 0.61)], coat, 0.36, true);
            });
            self.rod(Vec3::new(s * 0.7, 0.96, -0.97), Vec3::new(s * 0.62, 0.98, -3.5), 0.078, p_bronze(), 6);
            self.body(Vec3::new(1.83 * s, 0.31, 0.75), Vec3::new(0.64, 0.31, 1.4), p_dark(), 0.27);
            for j in 0..7 {
                self.box3(Vec3::new(1.82 * s, 0.49, 0.12 + (j as f32) * 0.17), Vec3::new(0.51, 0.097, 0.079), if j % 3 != 0 { p_bronze() } else { p_ice() });
            }
            for j in 0..4 {
                self.body(Vec3::new(s * 0.61, 0.78, 1.63 + (j as f32) * 0.31), Vec3::new(0.26, 0.25, 0.17), p_steel(), 0.27);
            }
            self.rod(Vec3::new(3.1 * s, 0.71, 2.09), Vec3::new(3.2 * s, 0.54, 4.1), 0.083, accent, 6);
            // craftTrim for NEEDLE
            self.craft_ventral_bay(s, 2.67, -0.638, 1.02, 0.63, 0.31, -0.899, -2.1);
            self.loft(&[sec(-5.8, s * 0.47, 0.31, 0.082, 0.051), sec(-3.16, s * 0.88, 0.618, 0.142, 0.21), sec(-0.64, s * 0.956, 0.859, 0.143, 0.126)], Paint::new(0x218a8e, 0.0), 0.36, true);
            for j in 0..9 {
                let fj = j as f32;
                self.box3(Vec3::new(s * (1.004 + fj * 0.014), 0.657 + fj * 0.02, -2.84 + fj * 0.212), Vec3::new(0.213, 0.093, 0.105), if j == 2 { p_bronze() } else { p_titan() });
            }
            self.service_port(Vec3::new(s * 2.66, 0.596, -0.773), 0.149, p_steel(), p_black());
            self.rod(Vec3::new(2.695 * s, -0.31, -4.5), Vec3::new(2.751 * s, -0.49, -5.58), 0.093, p_slate(), 6);
            self.body(Vec3::new(s * 1.117, 0.1, 1.42), Vec3::new(0.66, 1.22, 2.31), p_titan(), 0.27);
            for j in 0..7 {
                self.box3(Vec3::new(s * 1.18, 0.73, 1.01 + (j as f32) * 0.208), Vec3::new(0.39, 0.116, 0.121), if j % 3 != 0 { p_dark() } else { p_bronze() });
            }
            self.rod(Vec3::new(s * 0.56, 1.224, 0.582), Vec3::new(s * 0.46, 1.04, 2.93), 0.054, p_steel(), 6);
        }
    }

    fn build_harrier(&mut self) {
        let moss = Paint::new(0x696e56, 0.0);
        let sand = Paint::new(0xb8a378, 0.0);
        let code = Paint::new(0xff9e18, 0.0);
        self.loft(&[sec(-6.5, 0.0, -0.13, 0.81, 0.55), sec(-4.83, 0.0, 0.02, 1.49, 1.06), sec(0.44, 0.0, -0.1, 2.37, 1.23), sec(4.5, 0.0, 0.08, 2.08, 0.93)], moss, 0.32, true);
        self.canopy(&[sec(-5.88, 0.0, 0.437, 0.749, 0.429), sec(-5.13, 0.0, 0.81, 1.02, 0.754), sec(-4.26, 0.0, 1.029, 1.228, 0.976), sec(-3.12, 0.0, 1.184, 1.31, 1.06), sec(-2.46, 0.0, 1.213, 1.32, 1.1), sec(-1.024, 0.0, 1.249, 1.241, 1.024)], 3, p_steel(), true);
        self.body(Vec3::new(0.0, 1.29, -0.24), Vec3::new(2.91, 1.95, 1.62), sand, 0.27);
        self.body(Vec3::new(0.0, 1.13, 1.98), Vec3::new(3.81, 1.53, 2.78), moss, 0.27);
        self.body(Vec3::new(0.0, 1.19, 3.52), Vec3::new(2.81, 0.98, 1.42), p_dark(), 0.27);
        self.box3(Vec3::new(0.0, 1.44, 4.25), Vec3::new(2.28, 0.109, 0.074), p_hot());
        // facialPlates nose optics
        self.loft(&[sec(-6.73, 0.0, -0.21, 0.46, 0.29), sec(-6.338, 0.0, -0.11, 0.861, 0.59), sec(-5.94, 0.0, -0.05, 1.01, 0.77)], p_dark(), 0.4, true);
        self.body(Vec3::new(0.0, -0.16, -6.81), Vec3::new(0.46, 0.112, 0.074), p_ice(), 0.27);
        self.box3(Vec3::new(0.0, 0.079, -6.65), Vec3::new(0.41, 0.071, 0.31), p_gold());
        for j in 0..6 {
            self.box3(Vec3::new(0.0, 0.22 + (j as f32) * 0.17, 4.54), Vec3::new(1.51, 0.096, 0.12), p_steel());
        }
        for &s in &[-1.0f32, 1.0] {
            self.sub(Mat4::translate(Vec3::new(0.0, 0.06, 0.41)).mul(Mat4::rot_y(s * PI * 0.5)), |b| {
                b.loft(&[sec(1.0, 0.0, 0.0, 4.1, 0.78), sec(4.09, 0.0, 0.69, 3.75, 0.77), sec(7.66, -s * 0.41, 1.35, 2.32, 0.41), sec(8.91, -s * 0.68, 0.76, 1.87, 0.32)], moss, 0.17, true);
                b.loft(&[sec(5.72, -s * 0.18, 1.03, 3.31, 0.66), sec(6.53, -s * 0.24, 1.17, 3.05, 0.58)], code, 0.36, true);
            });
            self.loft(&[sec(-5.39, 3.18 * s, -0.17, 0.63, 0.52), sec(-3.68, 3.18 * s, 0.07, 1.11, 1.18), sec(1.18, 3.18 * s, 0.22, 1.36, 1.54), sec(4.13, 3.18 * s, 0.06, 1.14, 1.23)], sand, 0.36, true);
            self.body(Vec3::new(s * 3.18, 1.33, 0.07), Vec3::new(1.59, 1.13, 4.21), moss, 0.27);
            self.body(Vec3::new(s * 3.18, 1.39, -1.36), Vec3::new(1.71, 1.21, 0.79), code, 0.27);
            self.engine(Vec3::new(3.18 * s, 0.08, 5.66), 1.04, false, true);
            self.engine(Vec3::new(0.94 * s, -0.14, 5.37), 0.69, false, true);
            self.body(Vec3::new(s * 7.97, 0.99, 0.61), Vec3::new(1.92, 1.91, 5.27), p_dark(), 0.27);
            self.body(Vec3::new(s * 7.97, 1.32, -0.28), Vec3::new(2.07, 1.71, 3.73), sand, 0.27);
            self.body(Vec3::new(s * 7.97, 1.33, -1.38), Vec3::new(2.14, 1.77, 0.57), code, 0.27);
            self.rod(Vec3::new(s * 8.0, 1.06, -1.1), Vec3::new(s * 8.0, 1.06, -4.17), 0.36, p_steel(), 10);
            self.sub(Mat4::translate(Vec3::new(s * 4.93, 0.84, 2.54)).mul(Mat4::rot_z(-0.23 * s)).mul(Mat4::rot_x(-PI * 0.5)), |b| {
                b.loft(&[sec(0.0, 0.0, -0.42, 0.23, 1.9), sec(2.71, 0.0, -1.23, 0.14, 1.13), sec(3.07, 0.0, -1.98, 0.101, 0.43)], moss, 0.36, true);
                b.loft(&[sec(2.22, 0.0, -1.16, 0.161, 1.23), sec(2.63, 0.0, -1.24, 0.164, 1.21)], sand, 0.36, true);
                b.box3(Vec3::new(0.0, -1.88, 3.06), Vec3::new(0.123, 0.53, 0.075), p_ruby());
            });
            for j in 0..8 {
                let fj = j as f32;
                self.box3(Vec3::new(s * 0.94, 1.932, 1.13 + fj * 0.261), Vec3::new(0.88, 0.121, 0.16), p_dark());
                self.box3(Vec3::new(s * 7.97, 1.85, 2.02 + fj * 0.17), Vec3::new(1.42, 0.26, 0.107), p_steel());
                self.box3(Vec3::new(s * 3.18, 1.95, -0.62 + fj * 0.31), Vec3::new(0.97, 0.19, 0.19), p_steel());
            }
            for j in 0..4 {
                let fj = j as f32;
                self.rod(Vec3::new(s * (2.22 + fj * 0.13), 1.3, 1.68), Vec3::new(s * (2.26 + fj * 0.13), 0.83, 4.23), 0.072, p_bronze(), 6);
            }
            self.emblem(s, p_white(), Vec3::new(3.18 * s, 2.005, -1.4), 0.0, 0.65);
            self.box3(Vec3::new(s * 7.97, 1.34, 3.27), Vec3::new(1.33, 0.21, 0.18), p_ice());
            self.craft_ventral_bay(s, 3.19, -1.28, 0.37, 1.08, 0.866, -1.21, -1.98);
            self.service_port(Vec3::new(s * 7.964, 2.179, 1.13), 0.29, p_black(), p_steel());
            // Recessed radial wingtip gun optics
            self.sub(Mat4::translate(Vec3::new(s * 7.97, 1.06, -4.182)), |b| {
                b.rod(Vec3::new(0.0, 0.0, 0.29), Vec3::new(0.0, 0.0, -0.044), 0.405, p_black(), 16);
                b.rod(Vec3::new(0.0, 0.0, -0.05), Vec3::new(0.0, 0.0, -0.09), 0.345, p_bronze(), 16);
                b.rod(Vec3::new(0.0, 0.0, -0.15), Vec3::new(0.0, 0.0, -0.176), 0.159, p_ice(), 14);
            });
            for j in 0..8 {
                let z = -1.35 + (j as f32) * 0.32;
                self.box3(Vec3::new(s * 9.09, 1.29, z), Vec3::new(0.18, 0.72, 0.13), if j == 2 { p_gold() } else { p_steel() });
            }
        }
    }

    fn build_wraith(&mut self) {
        let obsidian = Paint::new(0x2f2633, 0.0);
        let wine = Paint::new(0x80212c, 0.0);
        let armor = Paint::new(0x656272, 0.0);
        let accent = Paint::new(0xf45d37, 1.79);
        self.sub(Mat4::rot_x(PI * 0.5), |b| {
            b.band(Vec3::ZERO, 2.37, 0.76, 2.91, obsidian, 24);
            b.band(Vec3::ZERO, 2.52, 0.31, 1.6, armor, 24);
            b.band(Vec3::ZERO, 1.64, 0.28, 2.4, p_ruby(), 24);
            b.band(Vec3::ZERO, 2.47, 0.32, 0.22, p_ruby(), 24);
            b.band(Vec3::new(0.0, -1.381, 0.0), 2.21, 0.28, 0.31, p_titan(), 24);
            b.band(Vec3::new(0.0, -1.553, 0.0), 2.091, 0.085, 0.074, accent, 24);
        });
        for j in 0..3 {
            self.sub(Mat4::rot_z((j as f32) * TAU / 3.0), |b| {
                b.loft(&[sec(-7.62, 0.0, 6.09, 0.08, 0.076), sec(-4.2, 0.0, 5.14, 0.41, 0.65), sec(-0.82, 0.0, 3.28, 1.23, 1.41), sec(2.51, 0.0, 2.37, 0.85, 0.87), sec(4.44, 0.0, 1.89, 0.58, 0.61)], obsidian, 0.56, true);
                b.loft(&[sec(-7.06, 0.0, 5.94, 0.06, 0.095), sec(-0.83, 0.0, 4.24, 0.73, 0.68), sec(2.28, 0.0, 3.16, 0.43, 0.41)], wine, 0.51, true);
                b.loft(&[sec(-5.45, 0.0, 4.45, 0.083, 0.14), sec(0.0, 0.0, 2.83, 0.43, 0.22)], p_ruby(), 0.36, true);
                b.engine(Vec3::new(0.0, 1.91, 4.7), 0.52, true, false);
                for i in 0..5 {
                    let fi = i as f32;
                    b.box3(Vec3::new(0.0, 4.69 - fi * 0.209, -0.17 + fi * 0.44), Vec3::new(0.59, 0.16, 0.241), armor);
                }
                b.body(Vec3::new(0.0, 2.23, -1.621), Vec3::new(0.63, 0.773, 0.816), p_dark(), 0.27);
                b.rod(Vec3::new(0.0, 2.24, -2.08), Vec3::new(0.0, 2.24, -2.12), 0.152, p_ember(), 10);
                for &s in &[-1.0f32, 1.0] {
                    b.rod(Vec3::new(s * 0.51, 4.29, -4.15), Vec3::new(s * 1.21, 2.92, 0.13), 0.107, p_bronze(), 6);
                    b.rod(Vec3::new(s * 0.39, 5.276, -4.81), Vec3::new(s * 0.72, 4.2, -0.5), 0.084, p_ruby(), 6);
                }
            });
        }
    }

    fn build_scythe(&mut self) {
        let obsidian = Paint::new(0x2f2633, 0.0);
        let wine = Paint::new(0x80212c, 0.0);
        let armor = Paint::new(0x656272, 0.0);
        let inset = Paint::new(0x201f29, 0.0);
        self.loft(&[sec(-8.88, 0.0, 0.0, 0.08, 0.05), sec(-3.04, 0.0, 0.0, 1.05, 0.83), sec(1.34, 0.0, 0.0, 1.43, 1.29), sec(4.31, 0.0, 0.0, 0.91, 0.93)], wine, 0.57, true);
        self.loft(&[sec(-7.5, 0.0, 0.15, 0.08, 0.11), sec(-1.0, 0.0, 0.26, 1.31, 0.8), sec(2.0, 0.0, 0.63, 0.71, 0.75)], obsidian, 0.41, true);
        self.body(Vec3::new(0.0, 0.19, -6.032), Vec3::new(0.583, 0.273, 1.064), inset, 0.27);
        self.box3(Vec3::new(0.0, 0.332, -6.17), Vec3::new(0.087, 0.039, 0.51), p_ruby());
        self.engine(Vec3::new(0.0, 0.0, 5.45), 0.86, true, false);
        for &s in &[-1.0f32, 1.0] {
            self.loft(&[sec(-6.67, 4.93 * s, -1.23, 0.084, 0.17), sec(-2.44, 4.58 * s, -0.44, 0.41, 0.59), sec(1.11, 3.91 * s, 0.1, 0.89, 0.82), sec(3.83, 2.42 * s, 0.23, 1.16, 0.38), sec(5.38, 1.53 * s, 0.28, 0.31, 0.11)], p_red(), 0.36, true);
            self.loft(&[sec(-3.28, 1.48 * s, -0.23, 0.97, 0.21), sec(0.38, 2.18 * s, 0.0, 2.51, 0.29), sec(2.48, 1.9 * s, 0.05, 1.79, 0.28)], obsidian, 0.36, true);
            self.loft(&[sec(-3.44, s * 4.8, -0.4, 0.075, 0.16), sec(-0.52, s * 4.48, 0.51, 0.37, 0.39), sec(3.59, 2.53 * s, 0.49, 0.44, 0.26)], p_slate(), 0.36, true);
            self.rod(Vec3::new(s * 0.94, 0.64, -3.22), Vec3::new(s * 4.13, 0.68, 0.81), 0.082, p_ruby(), 6);
            self.rod(Vec3::new(s * 0.61, 0.62, -3.11), Vec3::new(s * 0.92, 1.126, 0.6), 0.093, p_bronze(), 6);
            self.sub(Mat4::translate(Vec3::new(1.5 * s, 0.0, 0.76)).mul(Mat4::rot_x(s * 1.02)), |b| {
                b.body(Vec3::ZERO, Vec3::new(0.31, 2.43, 1.19), armor, 0.27);
            });
            for j in 0..7 {
                let fj = j as f32;
                let a = Vec3::new(s * (4.45 - fj * 0.22), 0.9, -0.25 + fj * 0.48);
                self.body(a, Vec3::new(0.512, 0.14, 0.21), if j % 3 != 0 { p_steel() } else { p_red() }, 0.27);
            }
        }
    }

    fn build_goliath(&mut self) {
        let obsidian = Paint::new(0x2f2633, 0.0);
        let wine = Paint::new(0x80212c, 0.0);
        let armor = Paint::new(0x656272, 0.0);
        let inset = Paint::new(0x201f29, 0.0);
        self.body(Vec3::ZERO, Vec3::new(4.53, 3.21, 8.31), obsidian, 0.27);
        self.sub(Mat4::translate(Vec3::new(0.0, 0.0, -4.26)).mul(Mat4::rot_x(PI * 0.5)), |b| {
            b.band(Vec3::ZERO, 1.483, 0.412, 0.62, p_titan(), 12);
            b.band(Vec3::new(0.0, -0.331, 0.0), 1.273, 0.101, 0.087, p_ember(), 24);
            b.band(Vec3::new(0.0, -0.438, 0.0), 1.064, 0.29, 0.48, inset, 12);
            b.band(Vec3::new(0.0, -0.427, 0.0), 0.59, 0.479, 0.12, p_ruby(), 16);
        });
        for &s in &[-1.0f32, 1.0] {
            self.engine(Vec3::new(s * 1.4, 0.0, 5.43), 1.08, true, false);
            for &d in &[-1.0f32, 1.0] {
                self.loft(&[sec(-6.61, s * 3.0, d * 2.0, 0.32, 0.38), sec(-4.17, s * 3.59, d * 2.81, 1.17, 1.29), sec(1.21, s * 4.01, d * 3.32, 1.51, 2.13), sec(4.32, s * 5.3, d * 5.21, 0.73, 1.35)], armor, 0.56, true);
                self.loft(&[sec(-4.64, s * 2.0, d * 1.11, 0.47, 0.46), sec(0.34, s * 2.49, d * 1.94, 1.55, 1.62), sec(3.31, s * 4.5, d * 3.68, 0.66, 0.73)], wine, 0.36, true);
                self.rod(Vec3::new(s * 3.12, d * 1.38, -5.41), Vec3::new(s * 5.42, d * 3.97, 3.81), 0.21, p_ruby(), 6);
                self.engine(Vec3::new(s * 5.31, d * 5.22, 4.73), 0.61, true, false);
                for j in 0..8 {
                    let fj = j as f32;
                    self.body(Vec3::new(s * (3.77 + fj * 0.06), d * (4.16 + fj * 0.19), -3.97 + fj * 0.7), Vec3::new(1.12, 0.45, 0.31), if j == 2 { p_red() } else { p_slate() }, 0.27);
                }
            }
            self.box3(Vec3::new(s * 1.7, 0.0, -4.12), Vec3::new(0.39, 2.66, 0.15), p_ember());
        }
    }

    /// ARK Allied Fleet Carrier (liner + capDeck runway, island, galleries, city & pylons)
    fn build_ark(&mut self) {
        let coat = p_silver();
        let stripe = p_orange();
        self.loft(&[sec(-362.0, 0.0, 0.0, 18.0, 14.0), sec(-274.0, 0.0, 0.0, 53.0, 36.0), sec(-107.0, 0.0, 0.0, 63.0, 47.0), sec(180.0, 0.0, 0.0, 79.0, 56.0), sec(289.0, 0.0, 0.0, 68.0, 45.0)], p_dark(), 0.39, true);
        self.loft(&[sec(-348.0, 0.0, 12.0, 21.0, 7.0), sec(-224.0, 0.0, 29.0, 46.0, 14.0), sec(100.0, 0.0, 36.0, 63.0, 29.0), sec(233.0, 0.0, 24.0, 57.0, 29.0)], coat, 0.44, true);
        self.cabin(Vec3::new(0.0, 57.0, 141.0), 1.32, false);
        self.city(Vec3::new(0.0, 48.0, 50.0), 86.0, 228.0, 24.0, coat, 8, 16, false);
        self.pylon(Vec3::new(0.0, 66.0, 24.0), 1.14, false);
        for &s in &[-1.0f32, 1.0] {
            let a = 76.0f32;
            self.loft(&[sec(-329.0, s * 32.0, 0.0, 13.0, 11.0), sec(-225.0, s * 52.0, 0.0, 24.0, 24.0), sec(-49.0, a * s, 0.0, 34.0, 26.0), sec(216.0, a * s, 0.0, 49.0, 35.0), sec(275.0, a * s, 0.0, 39.0, 30.0)], p_dark(), 0.36, true);
            for &d in &[-1.0f32, 1.0] {
                self.loft(&[sec(-339.0, s * 31.0, 11.0 * d, 11.0, 5.0), sec(-235.0, s * 53.0, 18.0 * d, 30.0, 9.0), sec(-48.0, a * s, 24.0 * d, 41.0, 14.0), sec(213.0, a * s, 32.0 * d, 55.0, 18.0), sec(267.0, a * s, 23.0 * d, 43.0, 13.0)], coat, 0.36, true);
                for j in 0..14 {
                    let f = (j as f32) / 14.0;
                    let z = -38.0 + f * 246.0;
                    let c = if j == 4 || j == 5 { stripe } else { coat.scale(self.rng.f(0.79, 1.08)) };
                    self.body(Vec3::new(s * a, (35.0 + f * 11.0) * d, z), Vec3::new(70.0 + f * 21.0, 10.0, 15.6), c, 0.27);
                }
            }
            self.engine(Vec3::new(s * a, 0.0, 327.0), 32.0, false, false);
            for &d in &[-1.0f32, 1.0] {
                self.engine(Vec3::new(s * 29.0, d * 24.0, 309.0), 19.0, false, false);
            }
            for i in 0..16 {
                let f = (i as f32) / 16.0;
                let z = -36.0 + f * 257.0;
                let b = Vec3::new(s * (a + 31.0 + f * 15.0), 0.0, z);
                self.box3(b, Vec3::new(13.0, 44.0, 10.0), if i % 4 != 0 { p_steel() } else { p_bronze() });
                self.box3(b.add(Vec3::X.mul(s * 7.0)), Vec3::new(3.0, 25.0, 6.0), p_dark());
                for k in 0..3 {
                    self.box3(b.add(Vec3::new(9.0 * s, (k as f32) * 6.0 - 6.0, 0.0)), Vec3::new(1.3, 1.25, 4.3), p_lit());
                }
            }
            for j in 0..3 {
                self.pylon(Vec3::new(s * a, 40.0 + (j as f32) * 3.0, -4.0 + (j as f32) * 75.0), 0.86, false);
            }
            self.city(Vec3::new(s * a, 46.0, 97.0), 57.0, 305.0, 12.0, p_steel(), 5, 22, false);
            self.city(Vec3::new(s * 54.0, 23.0, -172.0), 31.0, 221.0, 15.0, p_titan(), 4, 16, false);
        }
        // capDeck bow runway + illuminated hangar throat + port-side island
        let ivory = Paint::new(0xbdbfbe, 0.0);
        let slate = Paint::new(0x3e505e, 0.0);
        let slab = Paint::new(0x869198, 0.0);
        let ash = Paint::new(0x4d5662, 0.0);
        let resin = Paint::new(0xd05c26, 0.0);
        let strobe = Paint::new(0x75d6ff, 2.12);
        self.loft(&[sec(-316.0, 0.0, 24.0, 31.0, 5.0), sec(-258.0, 0.0, 33.0, 44.0, 17.0), sec(-103.0, 0.0, 37.0, 54.0, 16.0), sec(-45.0, 0.0, 44.0, 69.0, 16.0)], slab, 0.18, true);
        self.body(Vec3::new(0.0, 48.0, -174.0), Vec3::new(79.0, 8.0, 190.0), ash, 0.15);
        self.body(Vec3::new(0.0, 50.0, -174.0), Vec3::new(70.0, 4.6, 189.0), p_dark(), 0.15);
        self.body(Vec3::new(0.0, 62.0, -69.0), Vec3::new(98.0, 46.0, 39.0), slate, 0.12);
        self.box3(Vec3::new(0.0, 64.0, -91.0), Vec3::new(66.0, 23.0, 8.0), p_black());
        self.body(Vec3::new(0.0, 79.0, -86.0), Vec3::new(97.0, 11.0, 57.0), ivory, 0.21);
        self.body(Vec3::new(0.0, 86.0, -64.0), Vec3::new(76.0, 7.0, 46.0), resin, 0.37);
        self.box3(Vec3::new(0.0, 73.0, -103.0), Vec3::new(68.0, 2.0, 4.0), p_lit());
        for j in 0..14 {
            let z = -257.0 + (j as f32) * 11.2;
            self.box3(Vec3::new(0.0, 52.47, z), Vec3::new(1.55, 0.42, 6.0), if j % 3 != 0 { p_white() } else { p_hot() });
            for &s in &[-1.0f32, 1.0] {
                self.box3(Vec3::new(s * 32.0, 52.55, z), Vec3::new(2.0, 0.82, 4.1), if j < 4 { p_hot() } else { strobe });
                self.body(Vec3::new(s * 40.0, 55.0, z), Vec3::new(8.0, 6.0, 7.0), if j % 3 != 0 { slate } else { p_steel() }, 0.35);
            }
        }
        // Port island
        self.sub(Mat4::translate(Vec3::new(-74.0, 38.0, 58.0)), |b| {
            b.loft(&[sec(-106.0, 8.0, 14.0, 15.0, 9.0), sec(-62.0, 0.0, 31.0, 26.0, 31.0), sec(30.0, 0.0, 34.0, 26.0, 31.0), sec(48.0, 0.0, 27.0, 16.0, 15.0)], ash, 0.51, true);
            b.body(Vec3::new(0.0, 53.0, 2.0), Vec3::new(57.0, 14.0, 95.0), ivory, 0.46);
            b.body(Vec3::new(0.0, 64.0, -1.0), Vec3::new(43.0, 12.0, 69.0), p_dark(), 0.27);
            for i in 0..3 {
                let yy = 63.0 + (i as f32) * 6.0;
                b.body(Vec3::new(0.0, yy, -4.0), Vec3::new(48.0 - 3.0 * (i as f32), 2.7, 73.0 - 5.0 * (i as f32)), if i == 2 { resin } else { slab }, 0.26);
                b.body(Vec3::new(0.0, yy + 1.8, -4.0), Vec3::new(44.0 - 3.0 * (i as f32), 1.3, 70.0 - 5.0 * (i as f32)), if i == 1 { strobe } else { p_lit() }, 0.26);
            }
            b.body(Vec3::new(0.0, 81.0, 0.0), Vec3::new(37.0, 8.0, 62.0), ivory, 0.37);
            b.body(Vec3::new(4.0, 96.0, -5.0), Vec3::new(31.0, 7.0, 47.0), p_dark(), 0.27);
            b.body(Vec3::new(4.0, 102.0, -5.0), Vec3::new(36.0, 4.0, 49.0), slab, 0.27);
            b.cyl(Vec3::new(5.0, 100.0, 8.0), Vec3::new(5.0, 118.0, 8.0), 5.0, 4.0, slate, 10, true);
            for i in 0..6 {
                let a = Vec3::new(-9.0 + (i as f32) * 3.0, 103.0, -24.0 + (i as f32) * 2.0);
                let tip = a.add(Vec3::Y.mul(18.0 + 19.0 * ((i % 3) as f32)));
                b.rod(a, tip, 0.84, p_steel(), 5);
                b.box3(tip, Vec3::new(1.19, 1.5, 1.19), if i % 3 != 0 { p_hot() } else { p_ruby() });
            }
        });
        for &s in &[-1.0f32, 1.0] {
            let centre = Vec3::new(s * 121.0, 0.0, 41.0);
            self.body(centre, Vec3::new(29.0, 62.0, 229.0), p_steel(), 0.35);
            self.box3(centre.add(Vec3::X.mul(s * 15.0)), Vec3::new(4.0, 42.0, 205.0), p_black());
            for &up in &[-1.0f32, 1.0] {
                let p = centre.add(Vec3::new(14.0 * s, up * 27.0, 2.0));
                self.body(p, Vec3::new(24.0, 14.0, 235.0), slab, 0.49);
                self.box3(p.add(Vec3::new(9.0 * s, -up * 8.0, 0.0)), Vec3::new(4.0, 1.8, 199.0), if up > 0.0 { p_lit() } else { strobe });
            }
            for j in 0..7 {
                let p = centre.add(Vec3::new(18.0 * s, 0.0, -89.0 + (j as f32) * 29.0));
                self.body(p, Vec3::new(7.0, 53.0, 4.0), slate, 0.28);
                self.box3(p.add(Vec3::new(4.0 * s, 0.0, 0.0)), Vec3::new(3.0, 18.0, 2.0), if j % 3 != 0 { resin } else { p_hot() });
            }
        }
    }

    fn build_reaver(&mut self) {
        let ash = Paint::new(0x514855, 0.0);
        let oxide = Paint::new(0xbb3421, 0.0);
        let brake = Paint::new(0xeb531c, 2.8);
        let halo = Paint::new(0xffc196, 2.6);
        self.loft(&[sec(-402.0, 0.0, 7.0, 17.0, 7.0), sec(-275.0, 0.0, 2.0, 38.0, 35.0), sec(-55.0, 0.0, 0.0, 51.0, 61.0), sec(163.0, 0.0, 0.0, 89.0, 82.0), sec(281.0, 0.0, 0.0, 56.0, 51.0)], p_dark(), 0.36, true);
        for &s in &[-1.0f32, 1.0] {
            self.loft(&[sec(-358.0, 0.0, s * 28.0, 16.0, 11.0), sec(-92.0, 0.0, s * 68.0, 41.0, 62.0), sec(143.0, 0.0, s * 93.0, 46.0, 70.0), sec(319.0, 0.0, s * 224.0, 8.0, 14.0)], ash, 0.46, true);
            self.loft(&[sec(-217.0, 0.0, s * 78.0, 13.0, 18.0), sec(72.0, 0.0, s * 138.0, 23.0, 24.0), sec(321.0, 0.0, s * 225.0, 8.0, 12.0)], p_red(), 0.36, true);
            self.loft(&[sec(-361.0, 0.0, 31.0 * s, 6.0, 8.0), sec(-201.0, 0.0, 91.0 * s, 22.0, 16.0), sec(-106.0, 0.0, 119.0 * s, 26.0, 16.0), sec(78.0, 0.0, 150.0 * s, 18.0, 9.0), sec(186.0, 0.0, 174.0 * s, 14.0, 7.0)], oxide, 0.44, true);
            self.engine(Vec3::new(0.0, s * 74.0, 251.0), 32.0, true, false);
            self.engine(Vec3::new(s * 43.0, 0.0, 302.0), 29.0, true, false);
            self.loft(&[sec(-351.0, s * 117.0, 0.0, 7.0, 11.0), sec(-249.0, s * 62.0, 0.0, 69.0, 51.0), sec(-165.0, s * 73.0, 0.0, 42.0, 33.0), sec(81.0, s * 102.0, 0.0, 16.0, 17.0)], p_steel(), 0.36, true);
            self.body(Vec3::new(s * 102.0, 0.0, 0.0), Vec3::new(34.0, 22.0, 249.0), p_dark(), 0.27);
            for j in 0..22 {
                let fj = j as f32;
                let z = -133.0 + fj * 14.5;
                self.body(Vec3::new(s * (51.0 + fj * 1.2), 0.0, z), Vec3::new(18.0, 88.0 + fj * 1.5, 9.0), if j % 6 == 1 { p_bronze() } else { p_titan() }, 0.27);
                self.box3(Vec3::new(s * (61.0 + fj * 1.2), 0.0, z), Vec3::new(3.0, 55.0, 4.0), if j % 9 == 1 { p_ruby() } else { p_hot() });
            }
            for &d in &[-1.0f32, 1.0] {
                self.rod(Vec3::new(s * 37.0, d * 94.0, -141.0), Vec3::new(s * 44.0, d * 123.0, 118.0), 3.0, p_bronze(), 6);
                for j in 0..10 {
                    let fj = j as f32;
                    let l = Vec3::new((44.0 + fj * 1.1) * s, (68.0 + 3.4 * fj) * d, -113.0 + fj * 23.0);
                    self.body(l, Vec3::new(10.0, 31.0 + fj * 0.6, 13.0), ash, 0.41);
                    self.box3(l.add(Vec3::X.mul(6.0 * s)), Vec3::new(3.0, 23.0, 5.0), if j % 4 != 0 { p_bronze() } else { brake });
                }
            }
            for i in 0..9 {
                let p = Vec3::new(s * (97.0 + 1.27 * (i as f32)), 9.0, -153.0 + (i as f32) * 37.0);
                self.body(p, Vec3::new(19.0, 24.0, 19.0), if i % 3 != 0 { p_titan() } else { p_red() }, 0.27);
                self.box3(p.add(Vec3::X.mul(s * 12.0)), Vec3::new(2.0, 1.7, 8.0), halo);
            }
            self.city(Vec3::new(s * 49.0, 43.0, -261.0), 87.0, 89.0, 19.0, ash, 8, 8, true);
            for j in 0..4 {
                self.pylon(Vec3::new(s * (51.0 + (j as f32) * 4.0), 55.0 + (j as f32) * 3.0, -65.0 + (j as f32) * 48.0), 1.22, true);
            }
        }
        self.cabin(Vec3::new(0.0, 153.0, 114.0), 1.27, true);
    }

    fn build_crown(&mut self) {
        let wine = Paint::new(0x922034, 0.0);
        let plate = Paint::new(0x555363, 0.0);
        let light = Paint::new(0xff6843, 2.7);
        for &s in &[-1.0f32, 1.0] {
            self.loft(&[sec(-560.0, s * 356.0, -33.0, 17.0, 13.0), sec(-345.0, s * 298.0, -20.0, 66.0, 44.0), sec(-108.0, s * 284.0, 0.0, 97.0, 79.0), sec(258.0, s * 202.0, 0.0, 134.0, 92.0), sec(450.0, s * 123.0, 0.0, 110.0, 75.0)], p_black(), 0.48, true);
            for &d in &[1.0f32, -1.0] {
                self.loft(&[sec(-638.0, s * 375.0, d * 27.0, 7.0, 4.0), sec(-420.0, s * 312.0, d * 31.0, 54.0, 21.0), sec(-116.0, s * 285.0, d * 53.0, 121.0, 46.0), sec(183.0, s * 236.0, d * 72.0, 158.0, 43.0), sec(394.0, s * 157.0, d * 61.0, 155.0, 39.0), sec(474.0, s * 128.0, d * 46.0, 91.0, 21.0)], p_slate(), 0.41, true);
                self.loft(&[sec(-597.0, s * 360.0, d * 30.0, 8.0, 5.0), sec(-126.0, s * 303.0, d * 94.0, 32.0, 9.0), sec(199.0, s * 252.0, d * 113.0, 48.0, 11.0), sec(434.0, s * 142.0, d * 79.0, 46.0, 9.0)], p_red(), 0.31, true);
                self.loft(&[sec(-555.0, s * 354.0, d * 38.0, 14.0, 3.0), sec(-354.0, s * 314.0, d * 61.0, 31.0, 6.0), sec(-148.0, s * 289.0, d * 95.0, 63.0, 7.0), sec(152.0, s * 249.0, d * 119.0, 74.0, 9.0), sec(321.0, s * 212.0, d * 91.0, 42.0, 11.0)], wine, 0.37, true);
                self.loft(&[sec(-465.0, s * 298.0, d * 37.0, 9.0, 5.0), sec(-120.0, s * 210.0, d * 52.0, 37.0, 15.0), sec(95.0, s * 135.0, d * 57.0, 44.0, 19.0), sec(270.0, s * 101.0, d * 60.0, 48.0, 22.0)], p_steel(), 0.36, true);
                for i in 0..16 {
                    let a = (i as f32) / 16.0;
                    let z = -141.0 + a * 392.0;
                    let x = s * (285.0 - a * 62.0);
                    let col = if i % 9 == 0 { p_bronze() } else { p_titan().scale(self.rng.f(0.72, 1.2)) };
                    self.body(Vec3::new(x, d * (83.0 + a * 19.0), z), Vec3::new(192.0 + a * 34.0, 28.0, 18.4), col, 0.27);
                    self.box3(Vec3::new(x + (56.0 + 15.0 * a) * s, d * (99.0 + a * 18.0), z), Vec3::new(17.0, 6.0, 14.0), p_dark());
                }
                for j in 0..12 {
                    let v = (j as f32) / 12.0;
                    let p = Vec3::new(s * (360.0 - 56.0 * v), d * (41.0 + 52.0 * v), -523.0 + v * 376.0);
                    self.body(p, Vec3::new(21.0 + 67.0 * v, 10.0 + 13.0 * v, 21.0), if j % 4 != 0 { plate } else { p_bronze() }, 0.45);
                    self.box3(p.add(Vec3::Y.mul(d * (6.0 + v * 7.0))), Vec3::new(14.0 + 54.0 * v, 2.0, 6.0), if j % 3 != 0 { p_black() } else { light });
                }
            }
            for j in 0..32 {
                let a = (j as f32) / 32.0;
                let z = -162.0 + a * 438.0;
                let x = s * (396.0 - a * 37.0 + (a * PI).sin() * 10.0);
                self.box3(Vec3::new(x, 0.0, z), Vec3::new(21.0, 66.0, 7.0), if j % 7 != 0 { p_steel() } else { p_bronze() });
                self.box3(Vec3::new(x + 14.0 * s, 0.0, z), Vec3::new(2.0, 22.0, 4.0), if j % 3 != 0 { p_hot() } else { p_ruby() });
            }
            self.city(Vec3::new(s * 228.0, 88.0, 166.0), 151.0, 304.0, 34.0, p_steel(), 9, 18, true);
            self.city(Vec3::new(s * 298.0, 62.0, -171.0), 85.0, 237.0, 38.0, p_titan(), 6, 12, true);
            for j in 0..5 {
                self.pylon(Vec3::new(s * (312.0 - 14.0 * (j as f32)), 98.0 + (j as f32) * 5.0, -105.0 + (j as f32) * 82.0), 1.75, true);
            }
            self.engine(Vec3::new(s * 117.0, 0.0, 565.0), 61.0, true, false);
            self.engine(Vec3::new(s * 227.0, 0.0, 497.0), 37.0, true, false);
        }
        self.loft(&[sec(106.0, 0.0, 0.0, 68.0, 38.0), sec(216.0, 0.0, 0.0, 186.0, 74.0), sec(427.0, 0.0, 0.0, 161.0, 99.0), sec(529.0, 0.0, 0.0, 61.0, 56.0)], p_titan(), 0.36, true);
        self.cabin(Vec3::new(0.0, 91.0, 362.0), 2.13, true);
        self.city(Vec3::new(0.0, 73.0, 317.0), 164.0, 172.0, 29.0, p_titan(), 8, 12, true);
        self.band(Vec3::new(0.0, 0.0, 4.0), 206.0, 45.0, 53.0, p_steel(), 48);
        self.band(Vec3::new(0.0, 0.0, 4.0), 209.0, 8.0, 11.0, p_ruby(), 48);
        self.band(Vec3::new(0.0, 0.0, 4.0), 159.0, 7.0, 26.0, p_bronze(), 48);
        for j in 0..32 {
            self.sub(Mat4::rot_y((j as f32) * TAU / 32.0), |b| {
                b.body(Vec3::new(0.0, 0.0, 183.0), Vec3::new(19.0, 72.0, 63.0), p_titan(), 0.27);
                b.box3(Vec3::new(0.0, 38.0, 181.0), Vec3::new(8.0, 9.0, 46.0), if j % 5 != 0 { p_dark() } else { p_ruby() });
            });
        }
    }

    fn build_tender(&mut self) {
        let bone = Paint::new(0xaba9a4, 0.0);
        let saffron = Paint::new(0xe79439, 0.0);
        let sand = Paint::new(0xa58a70, 0.0);
        let armor = Paint::new(0x526273, 0.0);
        self.body(Vec3::ZERO, Vec3::new(77.0, 68.0, 492.0), p_slate(), 0.27);
        self.rod(Vec3::new(0.0, 0.0, -259.0), Vec3::new(0.0, 0.0, 214.0), 42.0, p_steel(), 14);
        self.cabin(Vec3::new(0.0, 67.0, -163.0), 1.84, false);
        self.body(Vec3::new(0.0, 15.0, -257.0), Vec3::new(113.0, 81.0, 44.0), p_titan(), 0.38);
        self.body(Vec3::new(0.0, 25.0, -278.0), Vec3::new(79.0, 34.0, 19.0), bone, 0.39);
        for &s in &[-1.0f32, 1.0] {
            self.body(Vec3::new(s * 44.0, 21.0, -178.0), Vec3::new(47.0, 94.0, 150.0), bone, 0.27);
            self.body(Vec3::new(s * 44.0, 23.0, -148.0), Vec3::new(51.0, 94.0, 36.0), saffron, 0.27);
            self.rod(Vec3::new(s * 33.0, 45.0, -91.0), Vec3::new(s * 33.0, 45.0, 153.0), 9.0, Paint::new(0x674537, 0.0), 10);
            self.body(Vec3::new(s * 66.0, 9.0, -213.0), Vec3::new(31.0, 84.0, 73.0), armor, 0.27);
            for &d in &[1.0f32, -1.0] {
                self.engine(Vec3::new(s * 56.0, d * 32.0, 296.0), 22.0, false, false);
                self.loft(&[sec(173.0, s * 54.0, d * 29.0, 27.0, 18.0), sec(202.0, s * 57.0, d * 32.0, 36.0, 32.0), sec(241.0, s * 56.0, d * 32.0, 32.0, 29.0)], bone, 0.33, true);
                for j in 0..5 {
                    let z = -78.0 + (j as f32) * 53.0;
                    let hull = if j == 3 { saffron } else if (j + if s > 0.0 { 1 } else { 0 }) % 2 == 0 { sand } else { bone };
                    self.body(Vec3::new(s * 51.0, d * 33.0, z), Vec3::new(76.0, 54.0, 49.0), hull, 0.22);
                    self.box3(Vec3::new(s * 93.0, d * 28.0, z), Vec3::new(1.0, 1.8, 22.0), p_hot());
                }
            }
            for i in 0..6 {
                let p = Vec3::new(s * 92.0, 0.0, -104.0 + 53.0 * (i as f32));
                self.body(p, Vec3::new(14.0, 134.0, 9.0), if i == 1 || i == 4 { p_gold() } else { p_slate() }, 0.36);
            }
            self.rod(Vec3::new(s * 47.0, 67.0, -105.0), Vec3::new(s * 47.0, 67.0, 161.0), 5.0, p_titan(), 8);
            self.rod(Vec3::new(s * 97.0, 0.0, -91.0), Vec3::new(s * 97.0, 0.0, 151.0), 4.0, p_bronze(), 8);
        }
        self.city(Vec3::new(0.0, 42.0, 51.0), 47.0, 246.0, 17.0, p_titan(), 6, 18, false);
    }

    fn build_trident(&mut self) {
        let gun = Paint::new(0x35404a, 0.0);
        let gray = Paint::new(0x768598, 0.0);
        let oxide = Paint::new(0x962917, 0.0);
        let armor = Paint::new(0x526273, 0.0);
        let polar = Paint::new(0xcbd0cf, 0.0);
        self.loft(&[sec(-404.0, 0.0, -8.0, 22.0, 9.0), sec(-206.0, 0.0, 0.0, 49.0, 48.0), sec(171.0, 0.0, 8.0, 78.0, 68.0), sec(278.0, 0.0, 0.0, 54.0, 38.0)], p_steel(), 0.62, true);
        self.loft(&[sec(-402.0, 0.0, -5.0, 13.0, 8.0), sec(-309.0, 0.0, 14.0, 18.0, 16.0), sec(-181.0, 0.0, 35.0, 37.0, 17.0), sec(-72.0, 0.0, 44.0, 43.0, 16.0)], armor, 0.36, true);
        self.body(Vec3::new(0.0, 57.0, -168.0), Vec3::new(68.0, 19.0, 65.0), gun, 0.27);
        for &s in &[-1.0f32, 1.0] {
            self.loft(&[sec(-312.0, s * 37.0, 22.0, 8.0, 4.0), sec(-165.0, s * 69.0, 34.0, 27.0, 21.0), sec(59.0, s * 139.0, 4.0, 68.0, 39.0), sec(324.0, s * 166.0, -11.0, 19.0, 13.0)], gun, 0.36, true);
            self.loft(&[sec(-213.0, s * 47.0, 26.0, 13.0, 12.0), sec(67.0, s * 103.0, 16.0, 46.0, 41.0), sec(202.0, s * 158.0, -4.0, 33.0, 27.0)], gray, 0.36, true);
            self.loft(&[sec(-229.0, s * 49.0, 31.0, 7.0, 12.0), sec(112.0, s * 118.0, 43.0, 12.0, 9.0), sec(278.0, s * 165.0, 7.0, 8.0, 13.0)], oxide, 0.36, true);
            self.loft(&[sec(-258.0, s * 44.0, 31.0, 5.0, 3.0), sec(-129.0, s * 62.0, 58.0, 7.0, 5.0), sec(50.0, s * 74.0, 64.0, 9.0, 5.0), sec(179.0, s * 95.0, 42.0, 4.0, 3.0)], polar, 0.36, true);
            self.body(Vec3::new(s * 97.0, 1.0, 144.0), Vec3::new(132.0, 54.0, 104.0), p_dark(), 0.27);
            self.engine(Vec3::new(s * 51.0, 0.0, 302.0), 38.0, false, false);
            self.engine(Vec3::new(s * 145.0, -2.0, 243.0), 23.0, false, false);
            for i in 0..16 {
                let p = Vec3::new(s * (76.0 + (i as f32) * 7.0), 0.0, -187.0 + (i as f32) * 16.0);
                self.box3(p, Vec3::new(19.0, 41.0, 11.0), if i % 4 != 0 { p_steel() } else { p_bronze() });
                self.box3(p.add(Vec3::X.mul(s * 10.0)), Vec3::new(2.0, 18.0, 5.0), if i % 6 != 0 { p_lit() } else { p_ice() });
            }
            for j in 0..4 {
                self.pylon(Vec3::new(s * (58.0 + (j as f32) * 22.0), 63.0 - (j as f32) * 2.0, -100.0 + (j as f32) * 72.0), 0.8, false);
            }
        }
        self.city(Vec3::new(0.0, 49.0, -32.0), 77.0, 242.0, 34.0, gun, 6, 18, false);
        self.cabin(Vec3::new(0.0, 74.0, 107.0), 1.48, false);
        self.sub(Mat4::translate(Vec3::new(0.0, 58.0, -32.0)).mul(Mat4::rot_z(PI * 0.5)), |b| {
            b.band(Vec3::ZERO, 83.0, 11.0, 12.0, p_bronze(), 36);
            b.band(Vec3::ZERO, 78.0, 4.0, 13.0, p_ice(), 36);
        });
    }

    fn build_eclipse(&mut self) {
        let ash = Paint::new(0x424352, 0.0);
        let oxide = Paint::new(0x922a32, 0.0);
        let copper = Paint::new(0xc78a4e, 0.0);
        let slit = Paint::new(0xff8d57, 2.3);
        self.sub(Mat4::rot_x(PI * 0.5), |b| {
            b.band(Vec3::ZERO, 202.0, 45.0, 94.0, p_dark(), 56);
            b.band(Vec3::ZERO, 168.0, 19.0, 71.0, p_steel(), 56);
            b.band(Vec3::ZERO, 179.0, 26.0, 109.0, ash, 56);
            b.band(Vec3::ZERO, 158.0, 9.0, 117.0, copper, 56);
            b.band(Vec3::ZERO, 146.0, 7.0, 53.0, p_red(), 56);
            b.band(Vec3::ZERO, 146.0, 8.0, 21.0, p_ruby(), 56);
            for j in 0..32 {
                b.sub(Mat4::rot_y((j as f32) * TAU / 32.0), |b2| {
                    b2.body(Vec3::new(0.0, 0.0, 196.0), Vec3::new(29.0, 133.0, 44.0), if j % 6 != 0 { p_titan() } else { p_bronze() }, 0.27);
                    b2.body(Vec3::new(0.0, 0.0, 215.0), Vec3::new(18.0, 148.0, 21.0), p_steel(), 0.27);
                    b2.box3(Vec3::new(0.0, 0.0, 227.0), Vec3::new(4.0, 91.0, 4.0), if j % 3 != 0 { p_ruby() } else { slit });
                });
            }
        });
        for &d in &[-1.0f32, 1.0] {
            self.loft(&[sec(-302.0, 0.0, d * 132.0, 3.0, 15.0), sec(-106.0, 0.0, d * 172.0, 48.0, 57.0), sec(26.0, 0.0, d * 172.0, 55.0, 48.0), sec(162.0, 0.0, d * 183.0, 39.0, 22.0)], p_slate(), 0.65, true);
            self.loft(&[sec(-256.0, 0.0, d * 158.0, 9.0, 8.0), sec(-26.0, 0.0, d * 214.0, 29.0, 25.0), sec(94.0, 0.0, d * 199.0, 24.0, 14.0)], oxide, 0.36, true);
            self.engine(Vec3::new(0.0, d * 181.0, 195.0), 24.0, true, false);
            for &s in &[-1.0f32, 1.0] {
                self.loft(&[sec(-112.0, 153.0 * s, d * 92.0, 27.0, 34.0), sec(83.0, s * 157.0, d * 88.0, 39.0, 30.0), sec(289.0, s * 98.0, d * 28.0, 13.0, 19.0)], p_titan(), 0.36, true);
                self.engine(Vec3::new(s * 118.0, d * 45.0, 239.0), 18.0, true, false);
            }
        }
        self.city(Vec3::new(0.0, 208.0, 0.0), 73.0, 117.0, 27.0, p_steel(), 6, 12, true);
    }

    fn build_bastion(&mut self) {
        let paint = Paint::new(0x873524, 0.0);
        let rust = Paint::new(0xad5223, 0.0);
        let ivory = Paint::new(0xa7a19a, 0.0);
        let ink = Paint::new(0x2a2b34, 0.0);
        let smoke = Paint::new(0x44444f, 0.0);
        let clay = Paint::new(0x733c2d, 0.0);
        for &sign in &[-1.0f32, 1.0] {
            self.sub(Mat4::translate(Vec3::new(sign * 212.0, 0.0, 0.0)), |b| {
                b.body(Vec3::new(0.0, 0.0, 69.0), Vec3::new(182.0, 640.0, 296.0), ink, 0.19);
                b.body(Vec3::new(0.0, 0.0, 186.0), Vec3::new(141.0, 581.0, 194.0), paint, 0.38);
                for k in -3..=3 {
                    let y = (k as f32) * 88.0;
                    b.body(Vec3::new(0.0, y, 202.0), Vec3::new(192.0, 77.0, 97.0), if k == 1 { rust } else { smoke }, 0.26);
                    if k % 2 != 0 {
                        b.box3(Vec3::new(0.0, y + 1.0, 257.0), Vec3::new(89.0, 3.1, 2.0), p_hot());
                    }
                }
                for &up in &[-1.0f32, 1.0] {
                    let height = if up > 0.0 { 328.0 } else { 291.0 };
                    let dist = up * height;
                    for &t in &[1.0f32, -1.0] {
                        b.cyl(Vec3::new(t * 65.0, 0.0, 0.0), Vec3::new(t * 65.0, dist, 0.0), 56.0, 65.0, smoke, 18, true);
                        b.cyl(Vec3::new(t * 65.0, dist, 0.0), Vec3::new(t * 65.0, dist + up * 27.0, 0.0), 59.0, 48.0, rust, 18, true);
                    }
                    b.body(Vec3::new(0.0, up * 193.0, -105.0), Vec3::new(245.0, 237.0, 99.0), paint, 0.34);
                    b.sub(Mat4::translate(Vec3::new(0.0, up * 191.0, -163.0)).mul(Mat4::rot_x(PI * 0.5)), |b2| {
                        b2.band(Vec3::ZERO, 105.0, 25.0, 42.0, ink, 24);
                        b2.band(Vec3::new(0.0, -17.0, 0.0), 96.0, 9.0, 27.0, p_bronze(), 24);
                        b2.band(Vec3::new(0.0, -22.0, 0.0), 77.0, 5.0, 19.0, p_hot(), 24);
                        b2.rod(Vec3::new(0.0, -22.0, 0.0), Vec3::new(0.0, -25.0, 0.0), 29.0, p_ember(), 18);
                    });
                    b.city(Vec3::new(0.0, dist, 123.0), 176.0, 128.0, 31.0, smoke, 6, 8, true);
                    b.body(Vec3::new(-sign * 99.0, up * 287.0, 54.0), Vec3::new(218.0, 62.0, 176.0), ink, 0.27);
                    b.body(Vec3::new(-sign * 126.0, up * 289.0, -26.0), Vec3::new(212.0, 42.0, 57.0), rust, 0.27);
                    b.box3(Vec3::new(-sign * 125.0, up * 295.0, -59.0), Vec3::new(150.0, 7.0, 12.0), p_red());
                    b.engine(Vec3::new(0.0, up * 174.0, 313.0), 34.0, true, false);
                }
                b.rod(Vec3::new(sign * 122.0, -293.0, 63.0), Vec3::new(sign * 122.0, 312.0, 63.0), 47.0, ink, 16);
                for j in 0..9 {
                    let y = -268.0 + (j as f32) * 68.0;
                    let c = if j == 2 || j == 7 { ivory } else if j % 3 == 1 { clay } else { rust };
                    b.body(Vec3::new(sign * 127.0, y, 50.0), Vec3::new(128.0, 62.0, 224.0), c, 0.25);
                    b.box3(Vec3::new(sign * 196.0, y, 50.0), Vec3::new(5.0, 23.0, 166.0), p_dark());
                    b.box3(Vec3::new(sign * 201.0, y, 52.0), Vec3::new(5.0, 14.0, 48.0), if j % 2 == 0 { p_hot() } else { p_bronze() });
                }
                b.body(Vec3::new(0.0, 0.0, -84.0), Vec3::new(207.0, 93.0, 144.0), smoke, 0.27);
            });
            self.cabin(Vec3::new(sign * 196.0, 343.0, 21.0), 1.37, true);
            for j in 0..3 {
                self.pylon(Vec3::new(sign * (98.0 + (j as f32) * 93.0), 332.0, -64.0), 1.44, true);
            }
        }
        self.sub(Mat4::rot_x(PI * 0.5), |b| {
            b.band(Vec3::ZERO, 156.0, 39.0, 47.0, p_slate(), 28);
            b.band(Vec3::ZERO, 133.0, 5.0, 63.0, p_hot(), 28);
            b.band(Vec3::ZERO, 123.0, 9.0, 34.0, p_red(), 28);
        });
    }

    fn build_oracle(&mut self) {
        let pearl = Paint::new(0xb1b2bf, 0.0);
        let oil = Paint::new(0x363441, 0.0);
        let copper = Paint::new(0xad7041, 0.0);
        let amethyst = Paint::new(0x624667, 0.0);
        let violet = Paint::new(0xe955b4, 3.6);
        self.sub(Mat4::rot_x(PI * 0.5), |b| {
            b.band(Vec3::ZERO, 318.0, 88.0, 140.0, oil, 64);
            b.band(Vec3::ZERO, 322.0, 17.0, 89.0, copper, 64);
            b.band(Vec3::ZERO, 233.0, 28.0, 122.0, p_titan(), 64);
            b.band(Vec3::ZERO, 207.0, 8.0, 86.0, violet, 64);
            b.band(Vec3::ZERO, 189.0, 33.0, 51.0, oil, 64);
            b.band(Vec3::ZERO, 156.0, 7.0, 41.0, p_hot(), 64);
            for &d in &[1.0f32, -1.0] {
                b.band(Vec3::Y.mul(d * 62.0), 308.0, 13.0, 25.0, pearl, 64);
                b.band(Vec3::Y.mul(d * 63.0), 245.0, 9.0, 24.0, p_red(), 64);
            }
            for j in 0..48 {
                b.sub(Mat4::rot_y((j as f32) * TAU / 48.0), |b2| {
                    b2.body(Vec3::new(0.0, 0.0, 195.0), Vec3::new(9.0, 144.0, 56.0), if j % 5 != 0 { p_steel() } else { copper }, 0.27);
                    b2.box3(Vec3::new(0.0, -76.0, 197.0), Vec3::new(4.6, 5.0, 29.0), if j % 4 != 0 { p_ruby() } else { p_lit() });
                    b2.body(Vec3::new(0.0, 0.0, 323.0), Vec3::new(18.0, 115.0, 16.0), if j % 2 != 0 { p_titan() } else { p_dark() }, 0.27);
                    b2.box3(Vec3::new(0.0, -59.0, 328.0), Vec3::new(6.0, 4.0, 7.0), violet);
                });
            }
        });
        for i in 0..6 {
            self.sub(Mat4::rot_z((i as f32) * TAU / 6.0), |b| {
                b.loft(&[sec(-386.0, 48.0, 429.0, 4.0, 12.0), sec(-237.0, 24.0, 365.0, 24.0, 61.0), sec(-24.0, 0.0, 298.0, 73.0, 102.0), sec(94.0, 2.0, 293.0, 89.0, 88.0), sec(272.0, -13.0, 356.0, 42.0, 51.0), sec(356.0, -26.0, 408.0, 16.0, 15.0)], oil, 0.61, true);
                b.loft(&[sec(-391.0, 48.0, 435.0, 5.0, 11.0), sec(-171.0, 25.0, 425.0, 18.0, 27.0), sec(49.0, 0.0, 401.0, 44.0, 42.0), sec(238.0, -9.0, 366.0, 29.0, 21.0)], pearl, 0.47, true);
                b.loft(&[sec(-282.0, 16.0, 398.0, 6.0, 5.0), sec(-122.0, 23.0, 359.0, 46.0, 39.0), sec(39.0, 4.0, 328.0, 70.0, 67.0), sec(187.0, -12.0, 363.0, 45.0, 35.0)], copper, 0.34, true);
                b.loft(&[sec(-302.0, 41.0, 387.0, 4.0, 5.0), sec(-194.0, 32.0, 352.0, 11.0, 11.0), sec(-120.0, 22.0, 314.0, 9.0, 19.0)], violet, 0.36, true);
                b.engine(Vec3::new(-11.0, 352.0, 313.0), 28.0, true, false);
                for &s in &[-1.0f32, 1.0] {
                    b.loft(&[sec(-206.0, s * 173.0, 281.0, 4.0, 3.0), sec(-82.0, s * 103.0, 281.0, 22.0, 32.0), sec(16.0, s * 115.0, 253.0, 38.0, 68.0), sec(197.0, s * 121.0, 269.0, 21.0, 36.0), sec(286.0, s * 167.0, 326.0, 3.0, 7.0)], amethyst, 0.36, true);
                    b.rod(Vec3::new(s * 62.0, 253.0, -103.0), Vec3::new(s * 158.0, 294.0, -171.0), 5.0, copper, 7);
                }
                b.city(Vec3::new(0.0, 413.0, -22.0), 68.0, 136.0, 31.0, oil, 4, 8, true);
            });
        }
    }

    fn build_halo(&mut self) {
        self.band(Vec3::ZERO, 710.0, 71.0, 60.0, p_titan(), 80);
        self.band(Vec3::ZERO, 638.0, 32.0, 25.0, p_bronze(), 80);
        self.band(Vec3::ZERO, 612.0, 12.0, 50.0, p_dark(), 80);
        self.band(Vec3::ZERO, 601.0, 8.0, 12.0, p_ruby(), 80);
        self.band(Vec3::ZERO, 731.0, 12.0, 35.0, p_steel(), 80);
        for j in 0..40 {
            self.sub(Mat4::rot_y((j as f32) * TAU / 40.0), |b| {
                b.body(Vec3::new(0.0, 0.0, 676.0), Vec3::new(74.0, 94.0, 101.0), if j % 4 != 0 { p_titan() } else { p_steel() }, 0.27);
                if j % 8 == 0 {
                    b.body(Vec3::new(0.0, 0.0, 690.0), Vec3::new(90.0, 110.0, 220.0), p_dark(), 0.27);
                }
                b.box3(Vec3::new(0.0, 0.0, 617.0), Vec3::new(54.0, 35.0, 26.0), p_black());
                for i in -2..=2 {
                    b.box3(Vec3::new((i as f32) * 10.0, 0.0, 603.0), Vec3::new(3.0, 23.0, 5.0), if j % 8 != 0 { p_hot() } else { p_ruby() });
                }
                b.box3(Vec3::new(0.0, 0.0, 733.0), Vec3::new(22.0, 102.0, 28.0), p_bronze());
            });
        }
    }

    fn build_core(&mut self) {
        self.rod(Vec3::Y.mul(-24.0), Vec3::Y.mul(24.0), 36.0, p_dark(), 24);
        for &s in &[-1.0f32, 1.0] {
            self.cyl(Vec3::Y.mul(23.0 * s), Vec3::Y.mul(39.0 * s), 34.0, 20.0, p_bronze(), 20, true);
            self.cyl(Vec3::Y.mul(36.0 * s), Vec3::Y.mul(45.0 * s), 19.0, 9.0, p_ember(), 16, true);
            self.band(Vec3::Y.mul(25.0 * s), 46.0, 9.0, 7.0, p_steel(), 28);
            self.band(Vec3::Y.mul(22.0 * s), 46.0, 5.0, 3.0, p_ruby(), 28);
        }
        for i in 0..18 {
            self.sub(Mat4::rot_y((i as f32) * TAU / 18.0), |b| {
                b.box3(Vec3::new(0.0, 0.0, 36.0), Vec3::new(9.0, 34.0, 6.0), if i % 3 != 0 { p_ember() } else { p_steel() });
            });
        }
        self.band(Vec3::ZERO, 61.0, 4.0, 9.0, p_red(), 36);
    }

    fn build_regent(&mut self) {
        let obsidian = Paint::new(0x282937, 0.0);
        let umber = Paint::new(0x765238, 0.0);
        let brass = Paint::new(0xc49556, 0.0);
        let porcelain = Paint::new(0xc6bca5, 0.0);
        let oxide = Paint::new(0x375859, 0.0);
        let jade = Paint::new(0x27d6aa, 1.91);
        let pearl = Paint::new(0xffe6b9, 2.7);
        for &side in &[-1.0f32, 1.0] {
            self.sub(Mat4::rot_x(-PI * 0.5), |b| {
                let k = |z: f32, w: f32, d: f32, depth: f32, x: f32| sec(z, side * x, d, w, depth);
                b.loft(&[k(-554.0, 7.0, 32.0, 12.0, 183.0), k(-412.0, 43.0, 8.0, 64.0, 199.0), k(-255.0, 79.0, 13.0, 111.0, 222.0), k(-82.0, 61.0, 18.0, 102.0, 226.0), k(128.0, 67.0, 16.0, 106.0, 226.0), k(296.0, 76.0, 33.0, 113.0, 218.0), k(442.0, 52.0, 18.0, 70.0, 202.0), k(653.0, 6.0, 47.0, 12.0, 184.0)], obsidian, 0.49, true);
                b.loft(&[k(-497.0, 7.0, 75.0, 9.0, 189.0), k(-318.0, 31.0, 106.0, 27.0, 218.0), k(-162.0, 34.0, 96.0, 29.0, 226.0), k(282.0, 31.0, 131.0, 32.0, 219.0), k(444.0, 21.0, 75.0, 26.0, 203.0), k(626.0, 5.0, 57.0, 7.0, 184.0)], umber, 0.42, true);
                b.loft(&[k(-526.0, 5.0, 59.0, 8.0, 189.0), k(-314.0, 14.0, 137.0, 11.0, 216.0), k(-97.0, 14.0, 117.0, 16.0, 226.0), k(263.0, 15.0, 151.0, 19.0, 218.0), k(456.0, 11.0, 91.0, 12.0, 203.0), k(638.0, 3.0, 56.0, 4.0, 184.0)], brass, 0.28, true);
                b.loft(&[k(-372.0, 2.0, -36.0, 7.0, 272.0), k(-195.0, 34.0, -96.0, 65.0, 302.0), k(18.0, 25.0, -121.0, 74.0, 325.0), k(368.0, 29.0, -76.0, 41.0, 306.0), k(524.0, 4.0, -3.0, 8.0, 260.0)], oxide, 0.61, true);
                for j in -4..=5 {
                    let f = (j as f32) * 65.0 - 11.0;
                    let x = side * (277.0 - f.abs() * 0.022);
                    let v = Vec3::new(x, -34.0, f);
                    b.body(v, Vec3::new(56.0, 204.0, 52.0), if j == -3 || j == 4 { porcelain } else { obsidian }, 0.41);
                    b.body(v.add(Vec3::new(side * 28.0, 16.0, 0.0)), Vec3::new(16.0, 152.0, 44.0), if j % 3 != 0 { p_titan() } else { brass }, 0.27);
                    b.box3(v.add(Vec3::Y.mul(106.0)), Vec3::new(28.0, 5.0, 4.2), if j % 3 != 0 { jade } else { p_hot() });
                }
            });
            for &up in &[-1.0f32, 1.0] {
                let h = if up < 0.0 { 359.0 } else { 410.0 };
                self.rod(Vec3::new(side * 175.0, up * h, 35.0), Vec3::new(0.0, up * 194.0, 43.0), 32.0, obsidian, 14);
                self.rod(Vec3::new(side * 183.0, up * (h - 44.0), -3.0), Vec3::new(0.0, up * 172.0, 9.0), 11.6, brass, 10);
                self.rod(Vec3::new(side * 186.0, up * (h - 71.0), -11.0), Vec3::new(0.0, up * 155.0, 0.0), 4.0, jade, 7);
                self.sub(Mat4::translate(Vec3::new(side * 220.0, up * 315.0, -159.0)).mul(Mat4::rot_x(PI * 0.5)), |b| {
                    b.band(Vec3::ZERO, 77.0, 21.0, 35.0, obsidian, 28);
                    b.band(Vec3::new(0.0, -13.0, 0.0), 65.0, 14.0, 24.0, brass, 28);
                    b.band(Vec3::new(0.0, -22.0, 0.0), 53.0, 4.0, 12.0, jade, 28);
                    b.cyl(Vec3::new(0.0, -19.0, 0.0), Vec3::new(0.0, -20.0, 0.0), 9.0, 7.0, jade, 14, true);
                });
                self.engine(Vec3::new(side * 245.0, up * 123.0, 238.0), 38.0, true, false);
                self.engine(Vec3::new(side * 296.0, up * 42.0, 201.0), 21.0, true, false);
            }
            for i in -6..=6 {
                let fi = i as f32;
                let p = Vec3::new(side * 206.0, fi * 36.0 + 8.0, -118.0 - fi * 3.0);
                self.body(p, Vec3::new(78.0, 26.0, 54.0), if i % 5 != 0 { p_titan() } else { oxide }, 0.42);
                self.box3(p.add(Vec3::new(0.0, 0.0, -34.0)), Vec3::new(32.0, 9.0, 3.0), if i % 2 == 0 { jade } else { pearl });
            }
            self.cabin(Vec3::new(side * 227.0, 380.0, -6.0), 1.23, true);
        }
        self.sub(Mat4::rot_x(PI * 0.5), |b| {
            b.band(Vec3::ZERO, 192.0, 36.0, 68.0, obsidian, 56);
            b.band(Vec3::ZERO, 169.0, 9.0, 93.0, brass, 56);
            b.band(Vec3::new(0.0, -33.0, 0.0), 149.0, 4.0, 8.0, jade, 56);
            b.band(Vec3::new(0.0, 33.0, 0.0), 149.0, 4.0, 8.0, jade, 56);
            for i in 0..36 {
                b.sub(Mat4::rot_y((i as f32) * TAU / 36.0), |b2| {
                    b2.body(Vec3::new(0.0, 0.0, 181.0), Vec3::new(11.0, 104.0, 33.0), if i % 4 != 0 { oxide } else { brass }, 0.4);
                    b2.box3(Vec3::new(0.0, -54.0, 181.0), Vec3::new(4.3, 5.0, 21.0), if i % 3 != 0 { jade } else { pearl });
                });
            }
        });
    }

    /// Cratered cube-sphere asteroid matching upstream geology.inl
    fn build_rock(&mut self) {
        let mut local = Rng::new(0x13ec551);
        let mut holes = [(Vec3::Y, 0.2f32, 0.08f32); 13];
        for h in &mut holes {
            *h = (local.dir(), local.f(0.09, 0.37), local.f(0.038, 0.126));
        }
        let skew = Vec3::new(local.f(0.74, 1.28), local.f(0.66, 1.08), local.f(0.72, 1.18));
        let mut facets = [Vec3::Y; 6];
        for q in &mut facets {
            *q = local.dir();
        }
        let tint = Vec3::rgb(0x76727c);
        let sample_pt = |r: Vec3| -> Vec3 {
            let q = r.unit(Vec3::Y);
            let k = 0.41f32;
            let mut f = 0.975f32;
            for b in 0..6 {
                let bf = b as f32;
                let phase = bf * 3.219 + k;
                f += (q.dot(facets[b]) * (3.72 * bf.exp2()) + phase).sin()
                    * (q.dot(facets[(b + 2) % 6]) * (4.6 + bf * 2.31) + k).cos()
                    * (0.186 * 0.587f32.powf(bf));
            }
            for &(axis, radius, depth) in &holes {
                let t = q.sub(axis).len() / radius;
                if t < 1.52 {
                    let rim = (t - 0.938) * 5.0;
                    f += depth * (0.31 * (-rim * rim).exp() - ease(1.05 - t));
                }
            }
            for b in 0..5 {
                f -= (f * facets[b].dot(q) - 0.758).max(0.0) * 0.644;
            }
            Vec3::new(q.x * skew.x * f, q.y * skew.y * f, q.z * skew.z * f)
        };
        let n: usize = 12;
        for face in 0..6 {
            let a = if face < 2 { Vec3::X } else if face < 4 { Vec3::Y } else { Vec3::Z }
                .mul(if face % 2 == 1 { 1.0 } else { -1.0 });
            let x = if a.y.abs() > 0.65 { Vec3::X } else { Vec3::Y };
            let y = a.cross(x);
            let stride = n + 1;
            let mut pts = Vec::with_capacity(stride * stride);
            let mut norms = Vec::with_capacity(stride * stride);
            let delta = 1.01 / (n as f32);
            for j in 0..=n {
                for i in 0..=n {
                    let u = a.add(x.mul(2.0 * (i as f32) / (n as f32) - 1.0)).add(y.mul(2.0 * (j as f32) / (n as f32) - 1.0));
                    let q = sample_pt(u);
                    pts.push(q);
                    let dx = sample_pt(u.add(x.mul(delta))).sub(sample_pt(u.sub(x.mul(delta))));
                    let dy = sample_pt(u.add(y.mul(delta))).sub(sample_pt(u.sub(y.mul(delta))));
                    norms.push(dx.cross(dy).unit(q.unit(Vec3::Y)));
                }
            }
            let emit_tri = |b: &mut Self, i0: usize, i1: usize, i2: usize| {
                let face_n = pts[i1].sub(pts[i0]).cross(pts[i2].sub(pts[i0])).unit(Vec3::Y);
                for &idx in &[i0, i1, i2] {
                    let p = pts[idx];
                    let nn = norms[idx].lerp(face_n, 0.25).unit(Vec3::Y);
                    let strata = (p.dot(facets[0]) * 15.0 + (p.y * 8.0).sin() * 2.1).sin();
                    let radial = Vec3::new(p.x / skew.x, p.y / skew.y, p.z / skew.z).len();
                    let ao = (0.79 * radial + 0.192 + 0.061 * strata).clamp(0.54, 1.12);
                    b.push_vert(p, nn, Paint { c: tint.mul(ao), s: -3.0 });
                }
            };
            for j in 0..n {
                for i in 0..n {
                    let p0 = j * stride + i;
                    let p1 = p0 + stride;
                    emit_tri(self, p0, p0 + 1, p1 + 1);
                    emit_tri(self, p0, p1 + 1, p1);
                }
            }
        }
    }

    fn build_uplink(&mut self) {
        let glaze = Paint::new(0xb5bfc5, 0.0);
        let graphite = Paint::new(0x1d2a37, 0.0);
        self.cyl(Vec3::new(0.0, -26.0, 0.0), Vec3::ZERO, 4.5, 3.2, graphite, 8, true);
        self.cyl(Vec3::new(0.0, -15.0, 0.0), Vec3::new(0.0, -11.0, 0.0), 6.2, 5.9, p_bronze(), 8, true);
        self.sub(Mat4::rot_x(0.37), |b| {
            b.cyl(Vec3::new(0.0, 0.0, 6.0), Vec3::ZERO, 4.0, 18.0, p_steel(), 20, false);
            b.cyl(Vec3::new(0.0, 0.0, 5.0), Vec3::new(0.0, 0.0, -0.3), 3.8, 18.0, glaze, 20, false);
            for i in 0..9 {
                b.sub(Mat4::rot_z((i as f32) * TAU / 9.0), |b2| {
                    b2.rod(Vec3::new(0.0, 2.0, 7.0), Vec3::new(0.0, 18.0, 0.6), 0.61, graphite, 5);
                });
            }
            b.rod(Vec3::new(0.0, 0.0, -6.0), Vec3::new(0.0, 0.0, -11.0), 1.83, p_black(), 6);
            b.rod(Vec3::new(0.0, 0.0, -10.0), Vec3::new(0.0, 0.0, -11.5), 0.92, p_ruby(), 6);
            b.sub(Mat4::rot_x(PI * 0.5), |b2| b2.band(Vec3::ZERO, 18.5, 1.22, 1.48, p_bronze(), 20));
        });
    }

    fn build_pupil(&mut self) {
        self.sub(Mat4::rot_x(PI * 0.5), |b| {
            b.band(Vec3::ZERO, 1.638, 0.26, 0.36, p_black(), 28);
            b.band(Vec3::new(0.0, 0.171, 0.0), 1.59, 0.062, 0.09, Paint::new(0xb56944, 0.0), 28);
            b.band(Vec3::new(0.0, -0.16, 0.0), 1.43, 0.04, 0.084, p_hot(), 28);
        });
        for k in 0..3 {
            self.sub(Mat4::rot_z((k as f32) * TAU / 3.0), |b| {
                b.body(Vec3::new(0.0, 1.46, 0.02), Vec3::new(0.44, 0.38, 0.56), p_dark(), 0.27);
                b.rod(Vec3::new(-0.16, 1.12, -0.02), Vec3::new(-0.16, 1.12, -0.36), 0.095, p_ruby(), 8);
            });
        }
    }

    fn build_iris(&mut self) {
        let shell = Paint::new(0x685668, 0.0);
        let hot_pink = Paint::new(0xff76c4, 3.53);
        self.loft(&[sec(-51.0, 0.0, 172.0, 33.0, 14.0), sec(-31.0, 0.0, 133.0, 42.0, 34.0), sec(0.0, 0.0, 119.0, 31.0, 41.0), sec(54.0, 0.0, 164.0, 20.0, 14.0)], shell, 0.36, true);
        self.loft(&[sec(-82.0, 0.0, 196.0, 4.0, 7.0), sec(-38.0, 0.0, 161.0, 23.0, 21.0), sec(14.0, 0.0, 163.0, 34.0, 14.0)], p_silver(), 0.42, true);
        self.body(Vec3::new(0.0, 101.0, -37.0), Vec3::new(12.0, 68.0, 8.0), hot_pink, 0.27);
        for &s in &[-1.0f32, 1.0] {
            self.rod(Vec3::new(s * 31.0, 97.0, -37.0), Vec3::new(s * 37.0, 156.0, -51.0), 4.0, p_bronze(), 6);
        }
    }

    fn build_gimbal(&mut self) {
        let jade = Paint::new(0x1ad9b4, 1.21);
        self.band(Vec3::ZERO, 134.0, 14.0, 17.0, p_slate(), 48);
        self.band(Vec3::ZERO, 137.0, 5.0, 10.0, p_bronze(), 48);
        self.band(Vec3::ZERO, 122.0, 4.0, 18.0, p_dark(), 48);
        for k in 0..8 {
            self.band_arc(Vec3::ZERO, 119.0, 3.0, 17.0, jade, 6, (k as f32) * PI * 0.25, 0.592);
        }
        for i in 0..16 {
            self.sub(Mat4::rot_y((i as f32) * TAU / 16.0), |b| {
                b.body(Vec3::new(0.0, 0.0, 128.0), Vec3::new(14.0, 26.0, 33.0), if i % 4 != 0 { p_steel() } else { p_gold() }, 0.27);
                b.box3(Vec3::new(0.0, -14.0, 128.0), Vec3::new(5.0, 4.0, 22.0), jade);
                b.box3(Vec3::new(0.0, 14.0, 128.0), Vec3::new(5.0, 4.0, 22.0), jade);
            });
        }
    }
}

impl MeshLibrary {
    pub fn build_all() -> Self {
        let mut vertices = Vec::with_capacity(2_200_000);
        let mut ranges = [ModelRange::default(); MODEL_COUNT];
        let mut nozzles: [Vec<Nozzle>; MODEL_COUNT] = core::array::from_fn(|_| Vec::new());

        for model in 0..MODEL_COUNT {
            let start = (vertices.len() / VERTEX_FLOATS) as u32;
            let mut b = Builder::new(&mut vertices, &mut nozzles[model], 147 + (model as u32) * 43);
            match model {
                MODEL_KESTREL => b.build_kestrel(),
                MODEL_NEEDLE => b.build_needle(),
                MODEL_HARRIER => b.build_harrier(),
                MODEL_WRAITH => b.build_wraith(),
                MODEL_SCYTHE => b.build_scythe(),
                MODEL_GOLIATH => b.build_goliath(),
                MODEL_ARK => b.build_ark(),
                MODEL_REAVER => b.build_reaver(),
                MODEL_CROWN => b.build_crown(),
                MODEL_TENDER => b.build_tender(),
                MODEL_TRIDENT => b.build_trident(),
                MODEL_ECLIPSE => b.build_eclipse(),
                MODEL_BASTION => b.build_bastion(),
                MODEL_ORACLE => b.build_oracle(),
                MODEL_HALO => b.build_halo(),
                MODEL_CORE => b.build_core(),
                MODEL_REGENT => b.build_regent(),
                MODEL_ROCK => b.build_rock(),
                MODEL_DEBRIS => b.body(Vec3::ZERO, Vec3::new(1.13, 0.27, 2.1), p_titan(), 0.27),
                MODEL_UPLINK => b.build_uplink(),
                MODEL_PUPIL => b.build_pupil(),
                MODEL_IRIS => b.build_iris(),
                MODEL_GIMBAL => b.build_gimbal(),
                _ => {}
            }
            let bound_radius = b.bound;
            drop(b);
            let end = (vertices.len() / VERTEX_FLOATS) as u32;
            ranges[model] = ModelRange {
                vertex_start: start,
                vertex_count: end - start,
                bound_radius,
            };
        }

        Self { vertices, ranges, nozzles }
    }
}

pub fn build_all_meshes() -> MeshLibrary {
    MeshLibrary::build_all()
}
