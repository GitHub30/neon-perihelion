use core::f32::consts::PI;

pub const TAU: f32 = PI * 2.0;

#[inline]
pub fn sat(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}

#[inline]
pub fn ease(x: f32) -> f32 {
    let t = sat(x);
    t * t * (3.0 - 2.0 * t)
}

#[inline]
pub fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

#[inline]
pub fn smoothstep(e0: f32, e1: f32, x: f32) -> f32 {
    let t = sat((x - e0) / (e1 - e0));
    t * t * (3.0 - 2.0 * t)
}

#[inline]
pub fn fract(x: f32) -> f32 {
    x - x.floor()
}


#[derive(Copy, Clone, Debug, Default)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub const ZERO: Self = Self { x: 0.0, y: 0.0, z: 0.0 };
    pub const X: Self = Self { x: 1.0, y: 0.0, z: 0.0 };
    pub const Y: Self = Self { x: 0.0, y: 1.0, z: 0.0 };
    pub const Z: Self = Self { x: 0.0, y: 0.0, z: 1.0 };
    pub const FWD: Self = Self { x: 0.0, y: 0.0, z: -1.0 };

    #[inline]
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }

    #[inline]
    pub fn splat(v: f32) -> Self {
        Self { x: v, y: v, z: v }
    }

    #[inline]
    pub fn rgb(hex: u32) -> Self {
        Self {
            x: ((hex >> 16) & 255) as f32 / 255.0,
            y: ((hex >> 8) & 255) as f32 / 255.0,
            z: (hex & 255) as f32 / 255.0,
        }
    }

    #[inline]
    pub fn add(self, o: Self) -> Self {
        Self::new(self.x + o.x, self.y + o.y, self.z + o.z)
    }

    #[inline]
    pub fn sub(self, o: Self) -> Self {
        Self::new(self.x - o.x, self.y - o.y, self.z - o.z)
    }

    #[inline]
    pub fn mul(self, s: f32) -> Self {
        Self::new(self.x * s, self.y * s, self.z * s)
    }

    #[inline]
    pub fn neg(self) -> Self {
        Self::new(-self.x, -self.y, -self.z)
    }

    #[inline]
    pub fn dot(self, o: Self) -> f32 {
        self.x * o.x + self.y * o.y + self.z * o.z
    }

    #[inline]
    pub fn cross(self, o: Self) -> Self {
        Self::new(
            self.y * o.z - self.z * o.y,
            self.z * o.x - self.x * o.z,
            self.x * o.y - self.y * o.x,
        )
    }

    #[inline]
    pub fn len_sq(self) -> f32 {
        self.dot(self)
    }

    #[inline]
    pub fn len(self) -> f32 {
        self.len_sq().sqrt()
    }

    #[inline]
    pub fn unit(self, fallback: Self) -> Self {
        let l2 = self.len_sq();
        if l2 > 1e-10 {
            self.mul(1.0 / l2.sqrt())
        } else {
            fallback
        }
    }

    #[inline]
    pub fn lerp(self, o: Self, t: f32) -> Self {
        Self::new(mix(self.x, o.x, t), mix(self.y, o.y, t), mix(self.z, o.z, t))
    }
}

#[derive(Copy, Clone, Debug)]
pub struct Quat {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub w: f32,
}

impl Default for Quat {
    fn default() -> Self {
        Self::IDENTITY
    }
}

impl Quat {
    pub const IDENTITY: Self = Self { x: 0.0, y: 0.0, z: 0.0, w: 1.0 };

    #[inline]
    pub fn from_axis_angle(axis: Vec3, angle: f32) -> Self {
        let half = angle * 0.5;
        let (s, c) = half.sin_cos();
        let a = axis.unit(Vec3::Y);
        Self { x: a.x * s, y: a.y * s, z: a.z * s, w: c }
    }

    #[inline]
    pub fn normalize(self) -> Self {
        let l2 = self.x * self.x + self.y * self.y + self.z * self.z + self.w * self.w;
        if l2 > 1e-12 {
            let inv = 1.0 / l2.sqrt();
            Self { x: self.x * inv, y: self.y * inv, z: self.z * inv, w: self.w * inv }
        } else {
            Self::IDENTITY
        }
    }

    #[inline]
    pub fn conjugate(self) -> Self {
        Self { x: -self.x, y: -self.y, z: -self.z, w: self.w }
    }

    #[inline]
    pub fn mul(self, b: Self) -> Self {
        Self {
            w: self.w * b.w - self.x * b.x - self.y * b.y - self.z * b.z,
            x: self.w * b.x + self.x * b.w + self.y * b.z - self.z * b.y,
            y: self.w * b.y - self.x * b.z + self.y * b.w + self.z * b.x,
            z: self.w * b.z + self.x * b.y - self.y * b.x + self.z * b.w,
        }
    }

    #[inline]
    pub fn rot_vec(self, v: Vec3) -> Vec3 {
        let qv = Vec3::new(self.x, self.y, self.z);
        let t = qv.cross(v).mul(2.0);
        v.add(t.mul(self.w)).add(qv.cross(t))
    }

    #[inline]
    pub fn slerp(self, mut b: Self, t: f32) -> Self {
        let mut dot = self.x * b.x + self.y * b.y + self.z * b.z + self.w * b.w;
        if dot < 0.0 {
            dot = -dot;
            b = Self { x: -b.x, y: -b.y, z: -b.z, w: -b.w };
        }
        if dot > 0.9995 {
            return Self {
                x: mix(self.x, b.x, t),
                y: mix(self.y, b.y, t),
                z: mix(self.z, b.z, t),
                w: mix(self.w, b.w, t),
            }
            .normalize();
        }
        let theta = dot.clamp(-1.0, 1.0).acos();
        let sin_t = theta.sin();
        let w0 = ((1.0 - t) * theta).sin() / sin_t;
        let w1 = (t * theta).sin() / sin_t;
        Self {
            x: self.x * w0 + b.x * w1,
            y: self.y * w0 + b.y * w1,
            z: self.z * w0 + b.z * w1,
            w: self.w * w0 + b.w * w1,
        }
    }

    /// Look along `dir` (-Z forward, right-handed) matching GLM quatLookAtRH.
    pub fn face(dir: Vec3, up_hint: Vec3) -> Self {
        let f = dir.unit(Vec3::FWD);
        let up = if f.dot(up_hint).abs() > 0.998 {
            if f.x.abs() < 0.9 { Vec3::X } else { Vec3::Z }
        } else {
            up_hint
        };
        let z = f.neg(); // local +Z points backward
        let x = up.cross(z).unit(Vec3::X);
        let y = z.cross(x);

        let m00 = x.x;
        let m11 = y.y;
        let m22 = z.z;
        let trace = m00 + m11 + m22;
        if trace > 0.0 {
            let s = (trace + 1.0).sqrt() * 2.0;
            Self {
                w: 0.25 * s,
                x: (y.z - z.y) / s,
                y: (z.x - x.z) / s,
                z: (x.y - y.x) / s,
            }
            .normalize()
        } else if m00 > m11 && m00 > m22 {
            let s = (1.0 + m00 - m11 - m22).sqrt() * 2.0;
            Self {
                w: (y.z - z.y) / s,
                x: 0.25 * s,
                y: (x.y + y.x) / s,
                z: (z.x + x.z) / s,
            }
            .normalize()
        } else if m11 > m22 {
            let s = (1.0 + m11 - m00 - m22).sqrt() * 2.0;
            Self {
                w: (z.x - x.z) / s,
                x: (x.y + y.x) / s,
                y: 0.25 * s,
                z: (y.z + z.y) / s,
            }
            .normalize()
        } else {
            let s = (1.0 + m22 - m00 - m11).sqrt() * 2.0;
            Self {
                w: (x.y - y.x) / s,
                x: (z.x + x.z) / s,
                y: (y.z + z.y) / s,
                z: 0.25 * s,
            }
            .normalize()
        }
    }
}

/// Column-major 4x4 matrix (matches WGSL & GLSL directly).
#[derive(Copy, Clone, Debug)]
pub struct Mat4 {
    pub m: [f32; 16],
}

impl Default for Mat4 {
    fn default() -> Self {
        Self::IDENTITY
    }
}

impl Mat4 {
    pub const IDENTITY: Self = Self {
        m: [
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            0.0, 0.0, 0.0, 1.0,
        ],
    };

    #[inline]
    pub fn translate(p: Vec3) -> Self {
        let mut r = Self::IDENTITY;
        r.m[12] = p.x;
        r.m[13] = p.y;
        r.m[14] = p.z;
        r
    }

    #[inline]
    pub fn scale(s: Vec3) -> Self {
        let mut r = Self::IDENTITY;
        r.m[0] = s.x;
        r.m[5] = s.y;
        r.m[10] = s.z;
        r
    }

    #[inline]
    pub fn from_quat(q: Quat) -> Self {
        let x2 = q.x + q.x;
        let y2 = q.y + q.y;
        let z2 = q.z + q.z;
        let xx = q.x * x2;
        let xy = q.x * y2;
        let xz = q.x * z2;
        let yy = q.y * y2;
        let yz = q.y * z2;
        let zz = q.z * z2;
        let wx = q.w * x2;
        let wy = q.w * y2;
        let wz = q.w * z2;
        Self {
            m: [
                1.0 - (yy + zz), xy + wz, xz - wy, 0.0,
                xy - wz, 1.0 - (xx + zz), yz + wx, 0.0,
                xz + wy, yz - wx, 1.0 - (xx + yy), 0.0,
                0.0, 0.0, 0.0, 1.0,
            ],
        }
    }

    #[inline]
    pub fn pose(p: Vec3, q: Quat, s: f32) -> Self {
        let mut r = Self::from_quat(q);
        for i in 0..3 {
            r.m[i] *= s;
            r.m[4 + i] *= s;
            r.m[8 + i] *= s;
        }
        r.m[12] = p.x;
        r.m[13] = p.y;
        r.m[14] = p.z;
        r
    }

    #[inline]
    pub fn mul(self, b: Self) -> Self {
        let mut out = [0.0f32; 16];
        for col in 0..4 {
            for row in 0..4 {
                out[col * 4 + row] =
                    self.m[row] * b.m[col * 4]
                    + self.m[4 + row] * b.m[col * 4 + 1]
                    + self.m[8 + row] * b.m[col * 4 + 2]
                    + self.m[12 + row] * b.m[col * 4 + 3];
            }
        }
        Self { m: out }
    }

    #[inline]
    pub fn transform_point(self, p: Vec3) -> Vec3 {
        Vec3::new(
            self.m[0] * p.x + self.m[4] * p.y + self.m[8] * p.z + self.m[12],
            self.m[1] * p.x + self.m[5] * p.y + self.m[9] * p.z + self.m[13],
            self.m[2] * p.x + self.m[6] * p.y + self.m[10] * p.z + self.m[14],
        )
    }

    #[inline]
    pub fn transform_dir(self, p: Vec3) -> Vec3 {
        Vec3::new(
            self.m[0] * p.x + self.m[4] * p.y + self.m[8] * p.z,
            self.m[1] * p.x + self.m[5] * p.y + self.m[9] * p.z,
            self.m[2] * p.x + self.m[6] * p.y + self.m[10] * p.z,
        )
    }

    #[inline]
    pub fn project(self, p: Vec3) -> [f32; 4] {
        [
            self.m[0] * p.x + self.m[4] * p.y + self.m[8] * p.z + self.m[12],
            self.m[1] * p.x + self.m[5] * p.y + self.m[9] * p.z + self.m[13],
            self.m[2] * p.x + self.m[6] * p.y + self.m[10] * p.z + self.m[14],
            self.m[3] * p.x + self.m[7] * p.y + self.m[11] * p.z + self.m[15],
        ]
    }

    pub fn look_at(eye: Vec3, center: Vec3, up: Vec3) -> Self {
        let f = center.sub(eye).unit(Vec3::FWD);
        let s = f.cross(up).unit(Vec3::X);
        let u = s.cross(f);
        Self {
            m: [
                s.x, u.x, -f.x, 0.0,
                s.y, u.y, -f.y, 0.0,
                s.z, u.z, -f.z, 0.0,
                -s.dot(eye), -u.dot(eye), f.dot(eye), 1.0,
            ],
        }
    }

    /// Standard OpenGL/WebGL2 NDC Z in [-1, 1] perspective matrix.
    pub fn perspective_gl(fov_deg: f32, aspect: f32, near: f32, far: f32) -> Self {
        let f = 1.0 / (fov_deg.to_radians() * 0.5).tan();
        let nf = 1.0 / (near - far);
        Self {
            m: [
                f / aspect.max(0.1), 0.0, 0.0, 0.0,
                0.0, f, 0.0, 0.0,
                0.0, 0.0, (far + near) * nf, -1.0,
                0.0, 0.0, (2.0 * far * near) * nf, 0.0,
            ],
        }
    }

    /// WebGPU NDC Z in [0, 1] perspective matrix.
    pub fn perspective_wgpu(fov_deg: f32, aspect: f32, near: f32, far: f32) -> Self {
        let f = 1.0 / (fov_deg.to_radians() * 0.5).tan();
        let nf = 1.0 / (near - far);
        Self {
            m: [
                f / aspect.max(0.1), 0.0, 0.0, 0.0,
                0.0, f, 0.0, 0.0,
                0.0, 0.0, far * nf, -1.0,
                0.0, 0.0, (far * near) * nf, 0.0,
            ],
        }
    }

    #[inline]
    pub fn rot_x(a: f32) -> Self {
        Self::from_quat(Quat::from_axis_angle(Vec3::X, a))
    }

    #[inline]
    pub fn rot_y(a: f32) -> Self {
        Self::from_quat(Quat::from_axis_angle(Vec3::Y, a))
    }

    #[inline]
    pub fn rot_z(a: f32) -> Self {
        Self::from_quat(Quat::from_axis_angle(Vec3::Z, a))
    }

    /// Orthographic shadow projection for OpenGL/WebGL2 NDC Z in [-1, 1].
    pub fn ortho_gl(l: f32, r: f32, b: f32, t: f32, near: f32, far: f32) -> Self {
        let rl = 1.0 / (r - l);
        let tb = 1.0 / (t - b);
        let fn_inv = 1.0 / (far - near);
        Self {
            m: [
                2.0 * rl, 0.0, 0.0, 0.0,
                0.0, 2.0 * tb, 0.0, 0.0,
                0.0, 0.0, -2.0 * fn_inv, 0.0,
                -(r + l) * rl, -(t + b) * tb, -(far + near) * fn_inv, 1.0,
            ],
        }
    }

    /// Orthographic shadow projection for WebGPU NDC Z in [0, 1].
    pub fn ortho_wgpu(l: f32, r: f32, b: f32, t: f32, near: f32, far: f32) -> Self {
        let rl = 1.0 / (r - l);
        let tb = 1.0 / (t - b);
        let fn_inv = 1.0 / (far - near);
        Self {
            m: [
                2.0 * rl, 0.0, 0.0, 0.0,
                0.0, 2.0 * tb, 0.0, 0.0,
                0.0, 0.0, -fn_inv, 0.0,
                -(r + l) * rl, -(t + b) * tb, -near * fn_inv, 1.0,
            ],
        }
    }
}

#[derive(Copy, Clone, Debug)]
pub struct Rng {
    pub state: u32,
}

impl Rng {
    pub const fn new(seed: u32) -> Self {
        Self { state: if seed == 0 { 7341 } else { seed } }
    }

    #[inline]
    pub fn next(&mut self) -> u32 {
        let mut u = self.state;
        u ^= u << 13;
        u ^= u >> 17;
        u ^= u << 5;
        self.state = u;
        u
    }

    #[inline]
    pub fn f(&mut self, a: f32, b: f32) -> f32 {
        let t = (self.next() & 0x00ff_ffff) as f32 / 16_777_216.0;
        mix(a, b, t)
    }

    #[inline]
    pub fn usize(&mut self, n: usize) -> usize {
        if n == 0 { 0 } else { (self.next() as usize) % n }
    }

    #[inline]
    pub fn dir(&mut self) -> Vec3 {
        let y = self.f(-1.0, 1.0);
        let a = self.f(0.0, TAU);
        let s = (1.0 - y * y).max(0.0).sqrt();
        Vec3::new(s * a.cos(), y, s * a.sin())
    }
}
