use crate::math::*;
use crate::mesh::*;
use core::f32::consts::PI;

// Phases
pub const PHASE_SCRAMBLE: i32 = 0;
pub const PHASE_SPECIAL: i32 = 1;
pub const PHASE_BREACH: i32 = 2;
pub const PHASE_DUEL: i32 = 3;
pub const PHASE_RETURN: i32 = 4;
pub const PHASE_WIN: i32 = 5;
pub const PHASE_LOST: i32 = 6;

// View modes
pub const VIEW_MENU: i32 = 0;
pub const VIEW_PLAY: i32 = 1;
pub const VIEW_PHOTO: i32 = 2;
pub const VIEW_GALLERY: i32 = 3;
pub const VIEW_CINEMA: i32 = 4;

// Sound IDs
pub const SFX_SHOT: f32 = 0.0;
pub const SFX_HEAVY_SHOT: f32 = 1.0;
pub const SFX_MISSILE: f32 = 2.0;
pub const SFX_HIT_ENEMY: f32 = 3.0;
pub const SFX_HIT_PLAYER: f32 = 4.0;
pub const SFX_EXPLODE_SM: f32 = 5.0;
pub const SFX_EXPLODE_LG: f32 = 6.0;
pub const SFX_BOOST: f32 = 7.0;
pub const SFX_EVADE: f32 = 8.0;
pub const SFX_PULSE: f32 = 9.0;
pub const SFX_WARN: f32 = 10.0;
pub const SFX_RADIO: f32 = 11.0;
pub const SFX_LOCK: f32 = 12.0;
pub const SFX_VICTORY: f32 = 13.0;
pub const SFX_LAUNCH: f32 = 14.0;
pub const SFX_FLYBY: f32 = 15.0;
pub const SFX_BEACON: f32 = 16.0;
pub const SFX_REPAIR: f32 = 17.0;
pub const SFX_BOSS_BEAM: f32 = 18.0;

// Notice IDs (translated in UI via i18n)
pub const NOTICE_NONE: i32 = 0;
pub const NOTICE_WEAPONS_FREE: i32 = 1;
pub const NOTICE_BLACK_FLIGHT: i32 = 2;
pub const NOTICE_RESCUE_SIGNAL: i32 = 3;
pub const NOTICE_RUN_THE_GATE: i32 = 4;
pub const NOTICE_BREAK_SHIELD: i32 = 5;
pub const NOTICE_CORE_EXPOSED: i32 = 6;
pub const NOTICE_EVACUATE: i32 = 7;
pub const NOTICE_OUT_OF_RANGE: i32 = 8;
pub const NOTICE_RETURN_ORBIT: i32 = 9;
pub const NOTICE_FRIENDLY_LOST: i32 = 10;
pub const NOTICE_INBOUND_REGENT: i32 = 11;
pub const NOTICE_WAVE_NEXT: i32 = 12;
pub const NOTICE_SIGNAL_COLLECTED: i32 = 13;

// Radio message IDs
pub const RADIO_NONE: i32 = 0;
pub const RADIO_START_EARTH: i32 = 1;
pub const RADIO_START_MARS: i32 = 2;
pub const RADIO_START_JUPITER: i32 = 3;
pub const RADIO_START_SATURN: i32 = 4;
pub const RADIO_START_AFTERBURN: i32 = 5;
pub const RADIO_BLACK_FLIGHT: i32 = 6;
pub const RADIO_BEACONS: i32 = 7;
pub const RADIO_GATES: i32 = 8;
pub const RADIO_BREACH_EARTH: i32 = 9;
pub const RADIO_BREACH_MARS: i32 = 10;
pub const RADIO_BREACH_JUPITER: i32 = 11;
pub const RADIO_BREACH_SATURN: i32 = 12;
pub const RADIO_CORE_EXPOSED: i32 = 13;
pub const RADIO_EVACUATE: i32 = 14;
pub const RADIO_CARRIER_HIT: i32 = 15;
pub const RADIO_ESCORT_LOST: i32 = 16;
pub const RADIO_REPAIR_SENT: i32 = 17;
pub const RADIO_INBOUND_REGENT: i32 = 18;
pub const RADIO_RESPAWN: i32 = 19;
pub const RADIO_WAVE_CLEAR: i32 = 20;
pub const RADIO_BONUS_STOCK: i32 = 21;

// Result reason IDs
pub const RESULT_NONE: i32 = 0;
pub const RESULT_VICTORY_COLLAPSE: i32 = 1;
pub const RESULT_LOST_RESERVES: i32 = 2;
pub const RESULT_LOST_CARRIER: i32 = 3;
pub const RESULT_LOST_CONVOY: i32 = 4;
pub const RESULT_LOST_EVAC: i32 = 5;

pub const INSTANCE_FLOATS: usize = 20;
pub const FX_FLOATS: usize = 16;
pub const DEFLECTOR_FLOATS: usize = 28;
pub const UNIFORM_FLOATS: usize = 176;
pub const HUD_TELEMETRY_LEN: usize = 64;
pub const MARKER_FLOATS: usize = 10;
pub const MAX_MARKERS: usize = 220;
pub const MAX_SFX: usize = 32;
pub const REPLAY_SLOTS: usize = 120; // 10 seconds at 12 Hz

#[derive(Copy, Clone, Default)]
pub struct PilotInput {
    pub yaw: f32,
    pub pitch: f32,
    pub strafe: f32,
    pub roll: f32,
    pub fire: bool,
    pub secondary: bool,
    pub chase: bool,
    pub accel: bool,
    pub brake: bool,
    pub boost: bool,
    pub evade: bool,
    pub pulse: bool,
    pub cycle: bool,
    pub repair: bool,
}

#[derive(Clone, Default)]
pub struct Ship {
    pub model: usize,
    pub team: u8, // 0 = ally, 1 = enemy
    pub id: usize,
    pub prey: i32,
    pub serial: i32,
    pub p: Vec3,
    pub vel: Vec3,
    pub dest: Vec3,
    pub q: Quat,
    pub size: f32,
    pub hp: f32,
    pub max_hp: f32,
    pub hit: f32,
    pub fire: f32,
    pub decision: f32,
    pub respawn: f32,
    pub stun: f32,
    pub life: f32,
    pub bank: f32,
    pub marked: bool,
}

impl Ship {
    #[inline]
    pub fn live(&self) -> bool {
        self.hp > 0.0
    }
    #[inline]
    pub fn forward(&self) -> Vec3 {
        self.q.rot_vec(Vec3::FWD)
    }
    #[inline]
    pub fn radius(&self) -> f32 {
        self.size * match self.model {
            MODEL_CORE => 43.0,
            MODEL_GOLIATH => 9.0,
            _ => 7.0,
        }
    }
}

#[derive(Clone)]
pub struct Beam {
    pub p: Vec3,
    pub vel: Vec3,
    pub prev: Vec3,
    pub age: f32,
    pub ttl: f32,
    pub power: f32,
    pub owner: i32,
    pub to: i32,
    pub serial: i32,
    pub team: u8,
    pub homing: bool,
}

#[derive(Clone)]
pub struct Particle {
    pub p: Vec3,
    pub v: Vec3,
    pub c: Vec3,
    pub size: f32,
    pub age: f32,
    pub ttl: f32,
    pub seed: f32,
    pub kind: u8, // 0 glow, 1 spark line, 2 shock ring, 3 fireball+soot, 4 smoke, 5 anamorphic flare
}

#[derive(Clone)]
pub struct ShieldWave {
    pub p: Vec3,
    pub q: Quat,
    pub scale: Vec3,
    pub color: Vec3,
    pub contact: Vec3,
    pub age: f32,
    pub ttl: f32,
    pub kind: u8, // 0 = hit ripple, 2 = EMP caustic sphere, 3 = boss barrier
    pub follow_unit: i32,
}

#[derive(Clone)]
pub struct Trail {
    pub a: Vec3,
    pub b: Vec3,
    pub c: Vec3,
    pub w: f32,
    pub life: f32,
    pub ttl: f32,
}

#[derive(Clone)]
pub struct Landmark {
    pub model: Mat4,
    pub kind: usize,
    pub p: Vec3,
    pub size: f32,
    pub r: f32,
    pub origin: Vec3,
    pub orient: Quat,
}

#[derive(Clone)]
pub struct Trap {
    pub p: Vec3,
    pub end: Vec3,
    pub age: f32,
    pub ttl: f32,
    pub kind: u8, // 0 = boss lethal beam, 1 = ally capital beam, 2 = enemy capital beam
    pub hurt: bool,
}

#[derive(Clone)]
pub struct Debris {
    pub p: Vec3,
    pub v: Vec3,
    pub axis: Vec3,
    pub size: f32,
    pub age: f32,
    pub ttl: f32,
}

#[derive(Clone)]
pub struct SnapShip {
    pub model: u8,
    pub team: u8,
    pub p: Vec3,
    pub q: Quat,
    pub size: f32,
    pub hit: f32,
    pub live: bool,
}

#[derive(Clone)]
pub struct ReplayFrame {
    pub zone: i32,
    pub boss_live: bool,
    pub boss_p: Vec3,
    pub boss_q: Quat,
    pub ships: Vec<SnapShip>,
    pub shots: Vec<(Vec3, Vec3, u8, bool, i32)>,
    pub sparks: Vec<(Vec3, Vec3, f32, f32, u8)>,
}

pub struct Engine {
    pub meshes: MeshLibrary,
    pub rng: Rng,
    pub fx_rng: Rng,

    // Configuration
    pub mission: i32,     // 0..4 (4 = AFTERBURN endless)
    pub craft: i32,       // 0..2
    pub difficulty: i32,  // 0..2
    pub npc_count: usize, // 82, 132, 204
    pub livery: i32,      // 0..3
    pub view_mode: i32,   // VIEW_MENU, VIEW_PLAY, VIEW_PHOTO, VIEW_GALLERY, VIEW_CINEMA
    pub cam_mode: i32,    // 0 chase, 1 cockpit, 2 wide
    pub shake_scale: f32,
    pub aspect: f32,
    pub use_wgpu_proj: bool,

    // Gallery / Photo / Cinema state
    pub gallery_model: usize,
    pub gallery_sector: i32,
    pub gallery_yaw: f32,
    pub gallery_pitch: f32,
    pub gallery_dist: f32,
    pub gallery_auto: bool,
    pub photo_yaw: f32,
    pub photo_pitch: f32,
    pub photo_dist: f32,
    pub photo_fov: f32,
    pub photo_subject: i32, // 0 player, 1 KITE, 2 ROOK, 3 nearest enemy, 4 boss
    pub replay_delay: f32,
    pub replay_playing: bool,
    pub cinema_time: f32,
    pub cinema_shot: i32,

    // Battle world state
    pub units: Vec<Ship>,
    pub shots: Vec<Beam>,
    pub sparks: Vec<Particle>,
    pub trails: Vec<Trail>,
    pub props: Vec<Landmark>,
    pub traps: Vec<Trap>,
    pub debris: Vec<Debris>,
    pub shields: Vec<ShieldWave>,

    pub phase: i32,
    pub score: i32,
    pub kills: i32,
    pub combo: i32,
    pub best_combo: i32,
    pub stock: i32,
    pub phase_kills: i32,
    pub wave: i32,
    pub required: i32,
    pub target: i32,
    pub current_serial: i32,
    pub manual_target: bool,
    pub credits: i32,
    pub pads: i32,
    pub gate_index: usize,
    pub hoops: [Vec3; 5],

    pub timer: u32,
    pub clock: f32,
    pub time: f32,
    pub flight: f32,
    pub phase_time: f32,
    pub fin_time: f32,
    pub hurt: f32,
    pub rattle: f32,
    pub hit: f32,
    pub hit_lock: f32,
    pub shield: f32,
    pub last_damage: f32,
    pub speed: f32,
    pub boost: f32,
    pub fuel: f32,
    pub roll_t: f32,
    pub roll_cd: f32,
    pub pulse_cd: f32,
    pub invinc: f32,
    pub lock: f32,
    pub lock_was_ready: bool,
    pub rocket_cd: f32,
    pub blink: f32,
    pub combo_t: f32,
    pub dodge_x: f32,
    pub bank: f32,
    pub warning: f32,
    pub boss_fire: f32,
    pub large_gun: f32,
    pub flyby: f32,
    pub damage_dir: f32,
    pub tag_cd: f32,
    pub friendly: f32,
    pub assist_active: bool,
    pub skipped_collapse: bool,

    // Wingmen
    pub wing_order: i32,
    pub wing_assists: i32,
    pub wing_time: f32,

    // Saturn Escort Front
    pub fleet_hp: [f32; 4],
    pub fleet_delay: [f32; 8],
    pub fleet_sink: [f32; 8],
    pub repair_cd: f32,
    pub repair_fx: f32,
    pub repaired_idx: i32,
    pub repairs: i32,
    pub fleet_down: i32,
    pub arrived: bool,
    pub arrival: f32,
    pub volley: f32,

    // Comms & notices
    pub notice_id: i32,
    pub notice_t: f32,
    pub radio_id: i32,
    pub radio_t: f32,
    pub result_id: i32,

    // Spatial anchors
    pub boss: Vec3,
    pub boss_q: Quat,
    pub port: Vec3,
    pub home: Vec3,
    pub gate: Vec3,
    pub launch_p: Vec3,
    pub view: Quat,

    // Camera & Optics output
    pub cam_eye: Vec3,
    pub cam_fwd: Vec3,
    pub cam_up: Vec3,
    pub cam_right: Vec3,
    pub cam_fov: f32,
    pub cam_view: Mat4,
    pub cam_proj: Mat4,
    pub cam_vp: Mat4,
    pub cam_inv_vp_rot: Mat4,
    pub shadow_focus: Vec3,
    pub slip: f32,
    pub shock: f32,
    pub exposure: f32,
    pub lamps: [[f32; 4]; 8],
    pub flare: [[f32; 4]; 8],
    pub light_count: usize,

    // Replay ring buffer
    pub replay_buf: Vec<ReplayFrame>,
    pub replay_head: usize,
    pub replay_count: usize,
    pub replay_accum: f32,

    // Packed render output buffers (zero-copy JS reads)
    pub inst_buckets: [Vec<f32>; MODEL_COUNT],
    pub instance_data: Vec<f32>,
    pub draw_calls: Vec<u32>, // [model_id, first_instance, instance_count]
    pub fx_data: Vec<f32>,    // additive FX (k = 0,1,2,5,6,9)
    pub fx_alpha_data: Vec<f32>, // alpha-blended fire/soot/smoke FX (k = 3,4)
    pub deflector_data: Vec<f32>, // hexagonal shield spheres (28 floats each)
    pub hud_telemetry: [f32; HUD_TELEMETRY_LEN],
    pub hud_markers: Vec<f32>,
    pub sfx_events: Vec<f32>,
    pub uniform_buf: [f32; UNIFORM_FLOATS],
}

impl Engine {
    pub fn new() -> Self {
        let meshes = build_all_meshes();
        let mut e = Self {
            meshes,
            rng: Rng::new(472418),
            fx_rng: Rng::new(473338),
            mission: 0,
            craft: 0,
            difficulty: 1,
            npc_count: 132,
            livery: 0,
            view_mode: VIEW_MENU,
            cam_mode: 0,
            shake_scale: 0.7,
            aspect: 16.0 / 9.0,
            use_wgpu_proj: false,
            gallery_model: 0,
            gallery_sector: 0,
            gallery_yaw: 0.65,
            gallery_pitch: 0.24,
            gallery_dist: 24.0,
            gallery_auto: true,
            photo_yaw: 0.65,
            photo_pitch: 0.25,
            photo_dist: 32.0,
            photo_fov: 48.0,
            photo_subject: 0,
            replay_delay: 0.0,
            replay_playing: false,
            cinema_time: 0.0,
            cinema_shot: 0,
            units: Vec::new(),
            shots: Vec::with_capacity(1024),
            sparks: Vec::with_capacity(1500),
            trails: Vec::with_capacity(700),
            props: Vec::with_capacity(320),
            traps: Vec::with_capacity(48),
            debris: Vec::with_capacity(160),
            shields: Vec::with_capacity(40),
            phase: PHASE_SCRAMBLE,
            score: 0,
            kills: 0,
            combo: 0,
            best_combo: 0,
            stock: 2,
            phase_kills: 0,
            wave: 1,
            required: 14,
            target: -1,
            current_serial: -1,
            manual_target: false,
            credits: 0,
            pads: 0,
            gate_index: 0,
            hoops: [Vec3::ZERO; 5],
            timer: 0,
            clock: 0.0,
            time: 0.0,
            flight: 0.0,
            phase_time: 0.0,
            fin_time: 0.0,
            hurt: 0.0,
            rattle: 0.0,
            hit: 0.0,
            hit_lock: 0.0,
            shield: 100.0,
            last_damage: 0.0,
            speed: 148.0,
            boost: 0.0,
            fuel: 1.0,
            roll_t: 0.0,
            roll_cd: 0.0,
            pulse_cd: 0.0,
            invinc: 0.0,
            lock: 0.0,
            lock_was_ready: false,
            rocket_cd: 0.0,
            blink: 0.0,
            combo_t: 0.0,
            dodge_x: 1.0,
            bank: 0.0,
            warning: 0.0,
            boss_fire: 0.0,
            large_gun: 0.0,
            flyby: 0.0,
            damage_dir: 0.0,
            tag_cd: 0.0,
            friendly: 100.0,
            assist_active: false,
            skipped_collapse: false,
            wing_order: 0,
            wing_assists: 0,
            wing_time: 0.0,
            fleet_hp: [100.0; 4],
            fleet_delay: [0.0; 8],
            fleet_sink: [0.0; 8],
            repair_cd: 0.0,
            repair_fx: 0.0,
            repaired_idx: -1,
            repairs: 0,
            fleet_down: 0,
            arrived: false,
            arrival: 0.0,
            volley: 0.0,
            notice_id: NOTICE_NONE,
            notice_t: 0.0,
            radio_id: RADIO_NONE,
            radio_t: 0.0,
            result_id: RESULT_NONE,
            boss: Vec3::new(35.0, 63.0, -2140.0),
            boss_q: Quat::IDENTITY,
            port: Vec3::new(-735.0, -202.0, 1020.0),
            home: Vec3::new(0.0, 0.0, 1770.0),
            gate: Vec3::new(0.0, 25.0, -1420.0),
            launch_p: Vec3::new(0.0, 0.0, 2035.0),
            view: Quat::IDENTITY,
            cam_eye: Vec3::ZERO,
            cam_fwd: Vec3::FWD,
            cam_up: Vec3::Y,
            cam_right: Vec3::X,
            cam_fov: 60.0,
            cam_view: Mat4::IDENTITY,
            cam_proj: Mat4::IDENTITY,
            cam_vp: Mat4::IDENTITY,
            cam_inv_vp_rot: Mat4::IDENTITY,
            shadow_focus: Vec3::ZERO,
            slip: 0.0,
            shock: 0.0,
            exposure: 1.0,
            lamps: [[0.0; 4]; 8],
            flare: [[0.0; 4]; 8],
            light_count: 0,
            replay_buf: Vec::with_capacity(REPLAY_SLOTS),
            replay_head: 0,
            replay_count: 0,
            replay_accum: 0.0,
            inst_buckets: core::array::from_fn(|_| Vec::with_capacity(128 * INSTANCE_FLOATS)),
            instance_data: Vec::with_capacity(900 * INSTANCE_FLOATS),
            draw_calls: Vec::with_capacity(MODEL_COUNT * 3),
            fx_data: Vec::with_capacity(3200 * FX_FLOATS),
            fx_alpha_data: Vec::with_capacity(900 * FX_FLOATS),
            deflector_data: Vec::with_capacity(40 * DEFLECTOR_FLOATS),
            hud_telemetry: [0.0; HUD_TELEMETRY_LEN],
            hud_markers: Vec::with_capacity(MAX_MARKERS * MARKER_FLOATS),
            sfx_events: Vec::with_capacity(MAX_SFX * 4),
            uniform_buf: [0.0; UNIFORM_FLOATS],
        };
        e.init_battle(0, 0, 1, 36, 0, true, 1629);
        e
    }

    #[inline]
    pub fn is_endless(&self) -> bool {
        self.mission == 4
    }

    #[inline]
    pub fn zone(&self) -> usize {
        if self.mission == 4 {
            (self.craft as usize) % 3
        } else {
            (self.mission.clamp(0, 3)) as usize
        }
    }

    #[inline]
    pub fn front(&self) -> bool {
        self.mission == 3
    }

    #[inline]
    pub fn cruiser_phase(&self) -> bool {
        self.front() && self.phase == PHASE_SCRAMBLE
    }

    #[inline]
    pub fn ended(&self) -> bool {
        self.phase >= PHASE_WIN
    }

    #[inline]
    pub fn run_phase(&self) -> bool {
        self.phase == PHASE_SPECIAL && (self.mission == 1 || self.mission == 2)
    }

    #[inline]
    pub fn active(&self) -> bool {
        !self.ended() && self.flight >= 0.0 && self.live(0)
    }

    #[inline]
    pub fn collapse_view(&self) -> bool {
        self.phase == PHASE_RETURN
            && self.view_mode == VIEW_PLAY
            && self.phase_time < 2.35
            && !self.skipped_collapse
    }

    #[inline]
    pub fn live(&self, idx: i32) -> bool {
        idx >= 0 && (idx as usize) < self.units.len() && self.units[idx as usize].live()
    }

    #[inline]
    pub fn power(&self) -> f32 {
        match self.craft {
            1 => 0.84,
            2 => 1.32,
            _ => 1.0,
        }
    }

    #[inline]
    pub fn turn_rate(&self) -> f32 {
        match self.craft {
            1 => 2.96,
            2 => 1.79,
            _ => 2.29,
        }
    }

    #[inline]
    pub fn max_speed(&self) -> f32 {
        match self.craft {
            1 => 535.0,
            2 => 360.0,
            _ => 440.0,
        }
    }

    #[inline]
    fn wing_id(&self, id: usize) -> bool {
        id == 2 || id == 4
    }

    #[inline]
    fn slot_of(&self, id: usize) -> Vec3 {
        if id == 2 {
            Vec3::new(-33.0, 6.0, -37.0)
        } else {
            Vec3::new(38.0, 2.0, -45.0)
        }
    }

    #[inline]
    fn front_index(&self, k: usize) -> usize {
        self.npc_count + 1 + k
    }

    #[inline]
    fn boss_point(&self, local: Vec3) -> Vec3 {
        self.boss.add(self.boss_q.rot_vec(local))
    }

    fn push_sfx(&mut self, id: f32, vol: f32, pitch: f32, pan: f32) {
        if self.view_mode != VIEW_PLAY {
            return;
        }
        if self.sfx_events.len() < MAX_SFX * 4 {
            self.sfx_events.extend_from_slice(&[id, vol.clamp(0.0, 1.0), pitch.clamp(0.4, 2.5), pan.clamp(-1.0, 1.0)]);
        }
    }

    fn emit_sfx(&mut self, id: f32, pos: Vec3, amp: f32, pitch: f32, fall: f32) {
        if self.view_mode != VIEW_PLAY {
            return;
        }
        let r = pos.sub(self.cam_eye);
        let d = r.len();
        if d > fall * 4.5 {
            return;
        }
        let df = d / fall;
        let vol = amp / (1.0 + df * df);
        if vol < 0.02 {
            return;
        }
        let pan = if d > 1.0 { r.mul(1.0 / d).dot(self.cam_right) * 0.9 } else { 0.0 };
        self.push_sfx(id, vol, pitch, pan);
    }

    fn say(&mut self, radio_id: i32, seconds: f32) {
        self.radio_id = radio_id;
        self.radio_t = seconds;
        self.push_sfx(SFX_RADIO, 0.22, 1.08, 0.0);
    }

    fn ping(&mut self, notice_id: i32, seconds: f32) {
        self.notice_id = notice_id;
        self.notice_t = seconds;
    }

    fn part(&mut self, p: Vec3, v: Vec3, c: Vec3, size: f32, ttl: f32, kind: u8) {
        if self.sparks.len() < 1600 {
            let seed = self.fx_rng.f(0.0, 29.0);
            self.sparks.push(Particle { p, v, c, size, age: 0.0, ttl, seed, kind });
        }
    }

    fn add_shield_wave(&mut self, p: Vec3, q: Quat, scale: Vec3, color: Vec3, contact: Vec3, ttl: f32, kind: u8, follow_unit: i32) {
        if self.shields.len() < 36 {
            self.shields.push(ShieldWave {
                p,
                q,
                scale,
                color,
                contact: contact.unit(Vec3::FWD),
                age: 0.0,
                ttl: ttl.max(0.05),
                kind,
                follow_unit,
            });
        }
    }

    fn flash(&mut self, p: Vec3, r: f32, hot: bool) {
        let col = if hot { Vec3::new(3.1, 0.62, 0.14) } else { Vec3::new(0.28, 1.28, 2.95) };
        self.part(p, Vec3::ZERO, col, r, 0.14, 0);
        for _ in 0..4 {
            let v = self.fx_rng.dir().mul(self.fx_rng.f(24.0, 88.0));
            let sc = if hot { Vec3::new(5.2, 1.6, 0.2) } else { Vec3::new(1.8, 2.9, 4.2) };
            let ttl = self.fx_rng.f(0.11, 0.36);
            self.part(p, v, sc, 0.62, ttl, 1);
        }
    }

    fn explode(&mut self, p: Vec3, r: f32, inherited: Vec3, quiet: bool) {
        if !quiet {
            let pitch = self.fx_rng.f(0.82, 1.2);
            self.emit_sfx(
                if r >= 45.0 { SFX_EXPLODE_LG } else { SFX_EXPLODE_SM },
                p,
                if r >= 45.0 { 0.92 } else { 0.7 },
                pitch,
                if r >= 45.0 { 1300.0 } else { 620.0 },
            );
        }
        if !self.units.is_empty() {
            let d = p.sub(self.units[0].p).len();
            self.rattle = self.rattle.max(sat(2.0 * r / (34.0 + d)));
        }
        self.part(p, Vec3::ZERO, Vec3::new(8.2, 3.1, 0.76), r * 2.7, 0.38, 0);
        self.part(p, Vec3::ZERO, Vec3::new(3.2, 1.25, 0.38), r * 7.2, 0.36, 5);
        if r > 22.0 {
            self.part(p, Vec3::ZERO, Vec3::new(2.1, 0.68, 0.22), r * 5.6, 0.48, 2);
        }
        let puffs = if r > 32.0 { 12 } else { 6 };
        for _ in 0..puffs {
            let d = self.fx_rng.dir();
            let f = self.fx_rng.f(0.48, 1.05);
            let vel = d.mul(r * self.fx_rng.f(0.24, 0.68)).add(inherited.mul(0.22));
            let ttl = self.fx_rng.f(0.75, 1.65);
            self.part(p.add(d.mul(r * 0.22)), vel, Vec3::new(1.0, 1.0, 1.0), r * f * 1.15, ttl, 3);
        }
        let smokes = if r > 32.0 { 6 } else { 3 };
        for _ in 0..smokes {
            let d = self.fx_rng.dir();
            let vel = d.mul(r * self.fx_rng.f(0.32, 0.85)).add(inherited.mul(0.25));
            let ttl = self.fx_rng.f(1.2, 2.2);
            let sm_sz = r * self.fx_rng.f(0.65, 1.25);
            self.part(p.add(d.mul(r * 0.3)), vel, Vec3::new(1.0, 1.0, 1.0), sm_sz, ttl, 4);
        }
        let sparks = if r > 32.0 { 24 } else { 14 };
        for _ in 0..sparks {
            let d = self.fx_rng.dir();
            let vel = d.mul(r * self.fx_rng.f(0.7, 5.2)).add(inherited.mul(0.25));
            let sz = self.fx_rng.f(0.4, 0.95) * r.sqrt() * 0.28;
            let ttl = self.fx_rng.f(0.32, 1.25);
            self.part(p.add(d.mul(r * 0.2)), vel, Vec3::new(6.0, 1.85, 0.28), sz, ttl, 1);
        }
        if self.debris.len() < 150 {
            for _ in 0..4 {
                let vel = self.fx_rng.dir().mul(r * self.fx_rng.f(0.65, 2.8)).add(inherited.mul(0.45));
                let axis = self.fx_rng.dir();
                let sz = r * self.fx_rng.f(0.035, 0.11);
                let ttl = self.fx_rng.f(1.5, 3.6);
                self.debris.push(Debris { p, v: vel, axis, size: sz, age: 0.0, ttl });
            }
        }
    }

    fn assign_wing(&self, ship: &mut Ship) {
        let idx = ((self.craft as usize) + if ship.id == 2 { 1 } else { 2 }) % 3;
        ship.model = idx;
        ship.size = 1.05;
        ship.max_hp = match idx {
            MODEL_HARRIER => 197.0,
            MODEL_KESTREL => 132.0,
            _ => 96.0,
        };
        ship.hp = ship.max_hp;
    }

    fn spawn(&mut self, i: usize, start: bool, elite: bool) {
        let serial = self.units[i].serial + 1;
        let team = (i % 2) as u8;
        let model = (if team == 1 { MODEL_WRAITH } else { 0 })
            + if elite {
                2
            } else if self.rng.usize(8) < 4 {
                0
            } else {
                self.rng.usize(2) + 1
            };
        let size = (if elite { 3.05 } else { self.rng.f(1.24, 1.76) })
            * if model == MODEL_GOLIATH { 1.22 } else { 1.0 };
        let mut max_hp = match model {
            MODEL_GOLIATH => 119.0,
            MODEL_SCYTHE => 51.0,
            _ => 82.0,
        };
        if elite {
            max_hp = 179.0;
        }
        if team == 0 {
            max_hp *= 1.13;
        }
        if self.is_endless() && team == 1 {
            max_hp *= 1.0 + 0.055 * (self.wave - 1).min(12) as f32;
        }
        let side = if team == 1 { -1.0 } else { 1.0 };
        let mut p = Vec3::new(
            self.rng.f(-1780.0, 1780.0),
            self.rng.f(-620.0, 720.0),
            self.rng.f(-490.0, 390.0) + side * if start { 680.0 } else { 2150.0 },
        );
        if i < 31 && start {
            p = Vec3::new(
                self.rng.f(-580.0, 580.0),
                self.rng.f(-235.0, 294.0),
                if team == 1 { self.rng.f(-690.0, 125.0) } else { self.rng.f(680.0, 1280.0) },
            );
        }
        if elite {
            p = Vec3::new(self.rng.f(-740.0, 740.0), self.rng.f(-180.0, 280.0), if start { -1530.0 } else { -1880.0 })
                .add(self.rng.dir().mul(305.0));
        }
        if start && i == 1 {
            p = Vec3::new(88.0, 59.0, 421.0);
        }
        if start && i == 3 {
            p = Vec3::new(-81.0, -43.0, 281.0);
        }
        if start && (i == 2 || i == 4) {
            p = Vec3::new(if i == 2 { 79.0 } else { -86.0 }, -24.0, 1360.0);
        }
        let dir = Vec3::new(0.0, 0.0, -side).add(self.rng.dir().mul(0.32)).unit(Vec3::FWD);
        let q = Quat::face(dir, Vec3::Y);
        let spd = self.rng.f(103.0, 196.0);
        let vel = q.rot_vec(Vec3::FWD).mul(spd);
        let fire = self.rng.f(0.17, 1.91);
        let mut s = Ship {
            model,
            team,
            id: i,
            prey: -1,
            serial,
            p,
            vel,
            dest: p.add(vel.mul(4.0)),
            q,
            size,
            hp: max_hp,
            max_hp,
            hit: 0.0,
            fire,
            decision: 0.0,
            respawn: 0.0,
            stun: 0.0,
            life: 0.0,
            bank: 0.0,
            marked: elite,
        };
        if self.view_mode == VIEW_PLAY && self.wing_id(i) {
            self.assign_wing(&mut s);
            if start {
                s.p = self.home.add(self.slot_of(i)).add(Vec3::FWD.mul(65.0));
                s.q = Quat::IDENTITY;
                s.vel = Vec3::FWD.mul(82.0);
            }
        }
        self.units[i] = s;
    }

    fn add_prop(&mut self, kind: usize, p: Vec3, size: f32, orient: Quat, rad: f32) {
        self.props.push(Landmark {
            model: Mat4::pose(p, orient, size),
            kind,
            p,
            size,
            r: rad * size,
            origin: p,
            orient,
        });
    }

    fn relay_point(&self, k: usize) -> Vec3 {
        let l = &self.props[4 + k];
        let hp = if l.kind == MODEL_REAVER {
            Vec3::new(0.0, 104.0, -207.0)
        } else {
            Vec3::new(if k == 1 { -151.0 } else { 151.0 }, 92.0, -72.0)
        };
        l.model.transform_point(hp)
    }

    fn strength(&self, i: usize) -> f32 {
        if i < 4 {
            return self.fleet_hp[i] * 0.01;
        }
        if !self.cruiser_phase() {
            return 0.0;
        }
        let u = &self.units[self.front_index(i - 4)];
        sat(u.hp / u.max_hp.max(1.0))
    }

    fn objective(&mut self, idx: usize, p: Vec3, health: f32, size: f32) {
        let u = &mut self.units[idx];
        u.p = p;
        u.hp = health;
        u.max_hp = health;
        u.size = size;
        u.marked = true;
        u.hit = 0.0;
        u.serial += 1;
        u.model = MODEL_CORE;
        u.team = 1;
    }

    pub fn init_battle(
        &mut self,
        mission: i32,
        craft: i32,
        difficulty: i32,
        npc_count: usize,
        livery: i32,
        is_demo: bool,
        seed: u32,
    ) {
        self.mission = mission.clamp(0, 4);
        self.craft = craft.clamp(0, 2);
        self.difficulty = difficulty.clamp(0, 2);
        self.npc_count = npc_count.clamp(12, 204);
        self.livery = livery.clamp(0, 3);
        self.view_mode = if is_demo { VIEW_MENU } else { VIEW_PLAY };
        self.rng = Rng::new(seed.wrapping_add(177 * (self.mission as u32 + 1)));
        self.fx_rng = Rng::new(seed.wrapping_add(920));

        self.shots.clear();
        self.sparks.clear();
        self.trails.clear();
        self.props.clear();
        self.traps.clear();
        self.debris.clear();
        self.shields.clear();
        self.replay_buf.clear();
        self.replay_head = 0;
        self.replay_count = 0;
        self.replay_accum = 0.0;
        self.sfx_events.clear();
        self.shock = 0.0;

        self.phase = PHASE_SCRAMBLE;
        self.score = 0;
        self.kills = 0;
        self.combo = 0;
        self.best_combo = 0;
        self.stock = match self.difficulty {
            0 => 4,
            1 => 2,
            _ => 1,
        };
        self.phase_kills = 0;
        self.wave = 1;
        self.target = -1;
        self.current_serial = -1;
        self.manual_target = false;
        self.credits = 0;
        self.pads = 0;
        self.gate_index = 0;
        self.timer = 0;
        self.time = 0.0;
        self.phase_time = 0.0;
        self.fin_time = 0.0;
        self.flight = if is_demo { 0.0 } else { -2.4 };
        self.hurt = 0.0;
        self.rattle = 0.0;
        self.hit = 0.0;
        self.hit_lock = 0.0;
        self.shield = 100.0;
        self.last_damage = 0.0;
        self.speed = 148.0;
        self.boost = 0.0;
        self.fuel = 1.0;
        self.roll_t = 0.0;
        self.roll_cd = 0.0;
        self.pulse_cd = 0.0;
        self.invinc = 2.0;
        self.lock = 0.0;
        self.lock_was_ready = false;
        self.rocket_cd = 0.0;
        self.blink = 0.0;
        self.combo_t = 0.0;
        self.bank = 0.0;
        self.warning = 0.0;
        self.boss_fire = 3.0;
        self.large_gun = 0.1;
        self.flyby = 0.0;
        self.damage_dir = 0.0;
        self.tag_cd = 0.0;
        self.friendly = 100.0;
        self.assist_active = false;
        self.skipped_collapse = false;
        self.wing_order = 0;
        self.wing_assists = 0;
        self.wing_time = 0.0;
        self.fleet_hp = [100.0; 4];
        self.fleet_delay = [0.0; 8];
        self.fleet_sink = [0.0; 8];
        self.repair_cd = 0.0;
        self.repair_fx = 0.0;
        self.repaired_idx = -1;
        self.repairs = 0;
        self.fleet_down = 0;
        self.arrived = !self.front() || is_demo;
        self.arrival = 0.0;
        self.volley = 4.0;
        self.notice_id = NOTICE_NONE;
        self.notice_t = 0.0;
        self.radio_id = RADIO_NONE;
        self.radio_t = 0.0;
        self.result_id = RESULT_NONE;

        let z = self.zone();
        self.boss = match z {
            1 => Vec3::new(157.0, -74.0, -2180.0),
            2 => Vec3::new(0.0, 25.0, -2365.0),
            3 => Vec3::new(0.0, 0.0, -2470.0),
            _ => Vec3::new(35.0, 63.0, -2140.0),
        };
        self.boss_q = match z {
            1 => Quat::from_axis_angle(Vec3::Y, PI - 0.21),
            2 | 3 => Quat::from_axis_angle(Vec3::Y, PI),
            _ => Quat::from_axis_angle(Vec3::Y, PI + 0.33),
        };
        self.port = Vec3::new(-735.0, -202.0, 1020.0);
        self.home = Vec3::new(0.0, 0.0, 1770.0);
        self.gate = Vec3::new(0.0, 25.0, -1420.0);
        self.launch_p = Vec3::new(0.0, 0.0, 2035.0);
        self.view = Quat::IDENTITY;

        self.required = if self.is_endless() {
            12
        } else if self.mission == 0 {
            14
        } else if self.mission == 1 {
            6
        } else {
            16
        };

        let total_units = self.npc_count + 1 + 9;
        self.units = vec![Ship::default(); total_units];
        let p_hp = match self.craft {
            2 => 186.0,
            1 => 86.0,
            _ => 120.0,
        };
        self.units[0] = Ship {
            model: self.craft as usize,
            team: 0,
            id: 0,
            prey: -1,
            serial: 1,
            p: if self.flight < 0.0 { self.launch_p } else { self.home },
            vel: Vec3::FWD.mul(148.0),
            dest: Vec3::ZERO,
            q: Quat::IDENTITY,
            size: 1.0,
            hp: p_hp,
            max_hp: p_hp,
            hit: 0.0,
            fire: 0.0,
            decision: 0.0,
            respawn: 0.0,
            stun: 0.0,
            life: 0.0,
            bank: 0.0,
            marked: false,
        };

        for i in 1..=self.npc_count {
            let is_bomber = !self.is_endless() && self.mission == 1 && (i % 2 == 1) && i <= 11;
            self.spawn(i, true, is_bomber);
        }
        for k in 0..9 {
            let idx = self.npc_count + 1 + k;
            self.units[idx].id = idx;
            self.units[idx].team = 1;
            self.units[idx].model = MODEL_CORE;
        }

        // Foreground capital ships
        self.add_prop(MODEL_ARK, self.port, 1.54, Quat::from_axis_angle(Vec3::Y, 0.49), 395.0);
        let p1 = match z {
            0 => Vec3::new(696.0, 218.0, 411.0),
            1 => Vec3::new(1239.0, -311.0, 980.0),
            _ => Vec3::new(-1115.0, 137.0, 90.0),
        };
        self.add_prop(
            if z == 2 { MODEL_TENDER } else { MODEL_TRIDENT },
            p1,
            1.05,
            Quat::from_axis_angle(Vec3::Y, 0.67).mul(Quat::from_axis_angle(Vec3::Z, 0.2)),
            395.0,
        );
        let p2 = match z {
            0 => Vec3::new(-956.0, 107.0, -542.0),
            1 => Vec3::new(-1172.0, -267.0, -1701.0),
            _ => Vec3::new(-1741.0, 383.0, -1726.0),
        };
        self.add_prop(
            MODEL_REAVER,
            p2,
            1.08,
            Quat::from_axis_angle(Vec3::Y, PI - 0.98).mul(Quat::from_axis_angle(Vec3::Z, -0.13)),
            439.0,
        );
        let p3 = match z {
            0 => Vec3::new(1210.0, -240.0, -861.0),
            1 => Vec3::new(815.0, 299.0, -1265.0),
            _ => Vec3::new(1152.0, 87.0, 114.0),
        };
        self.add_prop(MODEL_ECLIPSE, p3, 1.26, Quat::from_axis_angle(Vec3::Y, PI + 0.42), 439.0);

        // Background fleet armada (28 warships in full battle / cinema, 12 in menu preview)
        let types = [MODEL_TRIDENT, MODEL_ECLIPSE, MODEL_ARK, MODEL_REAVER, MODEL_TENDER, MODEL_REAVER, MODEL_TRIDENT, MODEL_ECLIPSE];
        let bg_ships = if is_demo && self.npc_count <= 40 { 12 } else { 28 };
        for i in 0..bg_ships {
            let model = types[(i + z) % types.len()];
            let s = self.rng.f(0.65, 2.05);
            let mut p = self.rng.dir().mul(self.rng.f(3200.0, 9200.0));
            p.y *= 0.55;
            if p.x.abs() < 1750.0 && p.z > -3400.0 && p.z < 2600.0 {
                p.x += if p.x < 0.0 { -1720.0 } else { 1720.0 };
            }
            let look = p.neg().add(Vec3::new(self.rng.f(-2400.0, 2400.0), self.rng.f(-400.0, 400.0), self.rng.f(-2100.0, 2100.0)));
            self.add_prop(model, p, s, Quat::face(look, Vec3::Y), 405.0);
        }

        if z == 2 {
            self.add_prop(MODEL_HALO, self.gate, 1.0, Quat::from_axis_angle(Vec3::X, PI * 0.5), 812.0);
        }

        // Operation 04: Saturn Escort Front replaces first 8 capital ships
        if self.front() {
            let positions = [
                Vec3::new(-835.0, -178.0, 955.0),
                Vec3::new(757.0, 264.0, 678.0),
                Vec3::new(-1851.0, 238.0, 255.0),
                Vec3::new(1661.0, -325.0, -212.0),
                Vec3::new(-1270.0, 381.0, -1212.0),
                Vec3::new(-533.0, -185.0, -746.0),
                Vec3::new(744.0, 74.0, -1002.0),
                Vec3::new(1577.0, -332.0, -1495.0),
            ];
            let codes = [MODEL_ARK, MODEL_TRIDENT, MODEL_TENDER, MODEL_TRIDENT, MODEL_REAVER, MODEL_ECLIPSE, MODEL_REAVER, MODEL_ECLIPSE];
            let angs = [-0.34f32, 0.61, -0.85, 0.09, PI + 0.62, PI + 0.21, PI - 0.64, PI - 0.13];
            let sizes = [1.45f32, 1.17, 1.54, 0.89, 1.29, 1.51, 1.33, 1.21];
            for i in 0..8 {
                let q = Quat::from_axis_angle(Vec3::Y, angs[i]).mul(Quat::from_axis_angle(Vec3::Z, ((i % 3) as f32 - 1.0) * 0.15));
                self.props[i] = Landmark {
                    model: Mat4::pose(positions[i], q, sizes[i]),
                    kind: codes[i],
                    p: positions[i],
                    size: sizes[i],
                    r: 458.0 * sizes[i],
                    origin: positions[i],
                    orient: q,
                };
                self.fleet_delay[i] = 0.14 + (i as f32) * 0.233;
            }
            self.required = 4;
            self.pads = 4;
            for k in 0..4 {
                let rp = self.relay_point(k);
                let hp = if self.props[4 + k].kind == MODEL_REAVER { 1350.0 } else { 1120.0 };
                let idx = self.front_index(k);
                self.objective(idx, rp, hp, 1.3);
            }
        }

        // Asteroids & Saturn ring ice chunks
        let ast_count = if is_demo && self.npc_count <= 40 {
            36
        } else if self.front() {
            210
        } else if z == 1 {
            170
        } else {
            65
        };
        for _ in 0..ast_count {
            let a = self.rng.f(0.0, TAU);
            let r = self.rng.f(if z == 1 { 560.0 } else { 2800.0 }, 7400.0);
            let mut p = Vec3::new(a.cos() * r, self.rng.f(-620.0, 620.0) + a.cos() * r * 0.24, a.sin() * r);
            let mut s = self.rng.f(8.0, if z == 1 { 130.0 } else { 65.0 });
            if self.front() {
                p.y = -(p.x * 0.331 + p.z * 0.347) * 1.14 + self.rng.f(-260.0, 260.0) - 1150.0;
                s *= self.rng.f(0.18, 0.85);
            }
            if r < 2750.0 {
                s *= 0.48;
            }
            if p.x.abs() < 420.0 && p.y.abs() < 260.0 {
                continue;
            }
            let axis = self.rng.dir();
            self.add_prop(MODEL_ROCK, p, s, Quat::from_axis_angle(axis, a), 1.35);
        }

        if !is_demo {
            self.push_sfx(SFX_LAUNCH, 0.65, 0.9, 0.0);
            let start_radio = match self.mission {
                0 => RADIO_START_EARTH,
                1 => RADIO_START_MARS,
                2 => RADIO_START_JUPITER,
                3 => RADIO_START_SATURN,
                _ => RADIO_START_AFTERBURN,
            };
            self.say(start_radio, 6.5);
        }
    }

    pub fn skip_intro(&mut self) {
        if self.flight < 0.0 {
            self.flight = 0.0;
            self.units[0].p = self.home;
            self.speed = 152.0;
            self.invinc = 2.0;
            self.boost = 0.0;
            self.ping(NOTICE_WEAPONS_FREE, 1.5);
        } else if self.collapse_view() {
            self.skipped_collapse = true;
        }
    }

    pub fn order_wing(&mut self, n: i32) {
        if n < 1 || n > 3 || !self.active() || self.collapse_view() {
            return;
        }
        self.wing_order = if n == self.wing_order { 0 } else { n };
        self.wing_time = 4.2;
        for id in [2usize, 4usize] {
            if id < self.units.len() {
                self.units[id].decision = 0.0;
            }
        }
        self.push_sfx(SFX_RADIO, 0.28, if self.wing_order > 0 { 1.6 } else { 0.95 }, 0.0);
    }

    pub fn repair_fleet(&mut self) {
        if !self.front() || self.view_mode != VIEW_PLAY || !self.active() || self.phase >= PHASE_RETURN || self.repair_cd > 0.0 {
            return;
        }
        let mut weakest: i32 = -1;
        for j in 0..4 {
            if self.fleet_hp[j] > 0.0 && (weakest < 0 || self.fleet_hp[j] < self.fleet_hp[weakest as usize]) {
                weakest = j as i32;
            }
        }
        if weakest < 0 || self.fleet_hp[weakest as usize] > 98.0 {
            return;
        }
        let wi = weakest as usize;
        self.repairs += 1;
        self.repaired_idx = weakest;
        self.repair_cd = if self.difficulty == 0 { 14.0 } else { 18.0 };
        self.repair_fx = 3.25;
        self.fleet_hp[wi] = (self.fleet_hp[wi] + 39.0).min(100.0);
        let p = self.props[wi].p;
        self.part(p, Vec3::ZERO, Vec3::new(0.22, 1.85, 2.5), 520.0, 0.9, 2);
        self.flash(p, 120.0, false);
        self.push_sfx(SFX_REPAIR, 0.6, 1.28, 0.0);
        self.say(RADIO_REPAIR_SENT, 3.0);
    }

    fn lead(target: &Ship, from: Vec3, proj_speed: f32) -> Vec3 {
        let dp = target.p.sub(from);
        let t1 = dp.len() / proj_speed;
        let t2 = dp.add(target.vel.mul(t1)).len() / proj_speed;
        target.p.add(target.vel.mul(t2))
    }

    fn choose_target(&self, next: bool) -> i32 {
        let n = self.units.len();
        if self.front() && next && self.phase < PHASE_DUEL {
            for k in 1..=n {
                let j = ((self.target.max(0) as usize) + k) % n;
                if self.units[j].live() && self.units[j].team == 1 && self.units[j].marked {
                    return j as i32;
                }
            }
        }
        let me_p = self.units[0].p;
        let d = self.units[0].forward();
        let mut best = -1e9f32;
        let mut best_idx = -1i32;
        for i in 1..n {
            let a = &self.units[i];
            if !a.live() || a.team == 0 || (next && i as i32 == self.target) {
                continue;
            }
            let dp = a.p.sub(me_p);
            let r = dp.len();
            let f = dp.unit(Vec3::FWD).dot(d);
            let mut val = f * 2.9 - (r * 0.00059).min(2.0);
            if a.marked {
                val += 1.25;
            }
            if a.model == MODEL_CORE {
                val += if self.phase == PHASE_DUEL { 2.8 } else { 1.3 };
            }
            if r < 48.0 {
                val -= 1.0;
            }
            if a.marked && !self.run_phase() && !self.is_endless() {
                val += if self.phase == PHASE_SCRAMBLE { 4.4 } else { 8.0 };
            }
            if val > best {
                best = val;
                best_idx = i as i32;
            }
        }
        best_idx
    }

    fn fire_shot(&mut self, owner: i32, to: i32, pos: Vec3, vel: Vec3, power: f32, team: u8, homing: bool) {
        if self.shots.len() >= 1100 {
            return;
        }
        let serial = if self.live(to) { self.units[to as usize].serial } else { 0 };
        self.shots.push(Beam {
            p: pos,
            vel,
            prev: pos,
            age: 0.0,
            ttl: if homing { 4.65 } else { 1.75 },
            power,
            owner,
            to,
            serial,
            team,
            homing,
        });
    }

    fn finish(&mut self, success: bool, reason_id: i32) {
        if self.ended() {
            return;
        }
        self.phase = if success { PHASE_WIN } else { PHASE_LOST };
        self.result_id = reason_id;
        self.fin_time = 0.0;
        self.notice_t = 0.0;
        self.radio_t = 0.0;
        self.push_sfx(if success { SFX_VICTORY } else { SFX_EXPLODE_LG }, 0.85, if success { 1.0 } else { 0.7 }, 0.0);
    }

    fn score_hit(&mut self, is_core: bool, marked: bool, model: usize) {
        if self.ended() {
            return;
        }
        if !is_core {
            self.kills += 1;
            if self.phase == PHASE_SCRAMBLE && (self.is_endless() || self.mission != 1 || marked) {
                self.phase_kills += 1;
            }
        }
        self.combo = if self.combo_t > 0.0 { self.combo + 1 } else { 1 };
        self.combo_t = 5.2;
        if self.combo > self.best_combo {
            self.best_combo = self.combo;
        }
        let base = if is_core {
            800
        } else if marked {
            450
        } else if model == MODEL_GOLIATH {
            240
        } else {
            125
        };
        let mult = self.combo.min(5);
        self.credits = base * mult;
        self.score += self.credits;
        self.blink = 1.45;
        self.shield = (self.shield + if is_core { 31.0 } else { 12.0 }).min(100.0);
        if self.units[0].live() {
            let mhp = self.units[0].max_hp;
            self.units[0].hp = (self.units[0].hp + 3.5).min(mhp);
        }
    }

    fn hurt_pilot(&mut self, mut delta: f32, source: Vec3) {
        if self.ended() || self.collapse_view() || !self.active() || self.invinc > 0.0 || self.roll_t > 0.09 || self.view_mode != VIEW_PLAY {
            return;
        }
        delta *= match self.difficulty {
            0 => 0.49,
            1 => 0.80,
            _ => 1.21,
        };
        let d = self.shield.min(delta);
        self.shield -= d;
        self.units[0].hp -= delta - d;
        if d > 0.5 {
            let p0 = self.units[0].p;
            let q0 = self.units[0].q;
            let contact = q0.conjugate().rot_vec(source.sub(p0)).unit(Vec3::FWD);
            let col = if self.shield < 25.0 { Vec3::new(2.8, 0.45, 0.14) } else { Vec3::new(0.24, 1.55, 3.2) };
            self.add_shield_wave(p0, q0, Vec3::new(9.6, 5.4, 11.4), col, contact, 0.58, 0, 0);
        }
        if self.hurt < 0.32 {
            let pitch = self.rng.f(0.89, 1.13);
            self.push_sfx(SFX_HIT_PLAYER, 0.42, pitch, 0.0);
        }
        if self.last_damage < 0.14 || delta > 16.0 {
            let local = self.view.conjugate().rot_vec(source.sub(self.units[0].p));
            self.damage_dir = local.x.atan2(local.y);
        }
        self.hurt = 0.53;
        self.last_damage = 3.65;
        self.rattle = self.rattle.max(0.24);
        if self.units[0].hp <= 0.0 {
            let p = self.units[0].p;
            let vel = self.units[0].vel;
            self.explode(p, 35.0, vel, false);
            self.units[0].respawn = 2.47;
            self.combo = 0;
            if self.stock == 0 {
                self.finish(false, RESULT_LOST_RESERVES);
                return;
            }
            self.stock -= 1;
            self.say(RADIO_RESPAWN, 2.5);
        }
    }

    fn hurt_npc(&mut self, idx: usize, mut dmg: f32, player: bool, allied_barrage: bool) {
        if !self.units[idx].live() {
            return;
        }
        let is_core = self.units[idx].model == MODEL_CORE;
        if player && is_core && self.units[idx].p.sub(self.units[0].p).len() > 1720.0 {
            if self.notice_t <= 0.0 {
                self.ping(NOTICE_OUT_OF_RANGE, 1.2);
            }
            return;
        }
        if !player && !allied_barrage && (self.units[idx].marked || is_core) {
            dmg = (dmg * 0.25).min((self.units[idx].hp - 21.0).max(0.0));
        }
        self.units[idx].hp -= dmg;
        self.units[idx].hit = 0.16;
        if player && self.units[idx].hp > 0.0 {
            let bp = self.units[idx].p;
            let bq = self.units[idx].q;
            let rad = self.units[idx].radius() * 1.18;
            let contact = bq.conjugate().rot_vec(self.units[0].p.sub(bp)).unit(Vec3::FWD);
            let col = if is_core { Vec3::new(3.1, 0.42, 0.14) } else { Vec3::new(2.2, 0.62, 0.16) };
            self.add_shield_wave(bp, bq, Vec3::splat(rad), col, contact, 0.44, 0, idx as i32);
        }
        if player {
            self.hit = 0.174;
            if self.tag_cd <= 0.0 {
                self.push_sfx(SFX_HIT_ENEMY, 0.22, 1.85, 0.0);
                self.tag_cd = 0.12;
            }
        }
        if self.units[idx].hp <= 0.0 {
            let marked = self.units[idx].marked;
            let model = self.units[idx].model;
            let p = self.units[idx].p;
            let vel = self.units[idx].vel;
            let rad = if is_core { 102.0 } else { self.units[idx].size * 17.0 };
            if player {
                self.score_hit(is_core, marked, model);
            }
            self.explode(p, rad, vel, false);
            self.units[idx].respawn = self.rng.f(1.3, 4.6);
            if is_core || (self.phase == PHASE_SPECIAL && (self.mission == 0 || self.front()) && marked) {
                self.pads -= 1;
            }
        }
    }

    fn take_fleet_damage(&mut self, i: usize, amount: f32) {
        if i >= 4 || self.fleet_hp[i] <= 0.0 || self.view_mode != VIEW_PLAY || self.phase >= PHASE_RETURN {
            return;
        }
        let mult = match self.difficulty {
            0 => 0.61,
            1 => 1.0,
            _ => 1.28,
        };
        self.fleet_hp[i] = (self.fleet_hp[i] - amount * mult).max(0.0);
        if self.fleet_hp[i] <= 0.0 {
            self.fleet_down += 1;
            self.ping(NOTICE_FRIENDLY_LOST, 1.9);
            self.say(RADIO_ESCORT_LOST, 3.4);
        }
    }

    fn capital_hit(&mut self, from: Vec3, to: Vec3, enemy: bool, heavy: bool) {
        if self.traps.len() < 44 {
            self.traps.push(Trap {
                p: from,
                end: to,
                age: 0.0,
                ttl: if heavy { 0.76 } else { 0.44 },
                kind: if enemy { 2 } else { 1 },
                hurt: false,
            });
        }
        self.flash(to, if heavy { 94.0 } else { 54.0 }, enemy);
        let quiet = !heavy && self.fx_rng.usize(4) != 0;
        self.explode(to, if heavy { 42.0 } else { 22.0 }, Vec3::ZERO, quiet);
        let v = to.sub(from).unit(Vec3::FWD).mul(1530.0);
        for j in 0..2 {
            let p = from.add(self.fx_rng.dir().mul(25.0)).sub(v.mul((j as f32) * 0.12));
            let ttl = to.sub(p).len() / 1530.0;
            if self.shots.len() < 1100 {
                self.shots.push(Beam {
                    p,
                    vel: v,
                    prev: p,
                    age: 0.0,
                    ttl,
                    power: 0.0,
                    owner: -1,
                    to: -1,
                    serial: 0,
                    team: if enemy { 1 } else { 0 },
                    homing: false,
                });
            }
        }
    }

    fn next_phase(&mut self) {
        self.phase_time = 0.0;
        self.target = -1;
        self.manual_target = false;
        self.phase_kills = 0;

        if self.is_endless() {
            self.wave += 1;
            self.required = 7 + self.wave * 2;
            if self.wave % 3 == 0 {
                self.stock = (self.stock + 1).min(4);
            }
            self.units[0].hp = self.units[0].max_hp;
            self.shield = 100.0;
            self.ping(NOTICE_WAVE_NEXT, 2.2);
            self.say(RADIO_WAVE_CLEAR, 4.0);
            return;
        }

        if self.phase == PHASE_SCRAMBLE {
            self.phase = PHASE_SPECIAL;
            if self.mission == 0 {
                self.pads = 3;
                self.ping(NOTICE_BLACK_FLIGHT, 2.5);
                for j in 0..3 {
                    let idx = 1 + j * 2;
                    self.spawn(idx, false, true);
                    let u = &mut self.units[idx];
                    u.p = Vec3::new(-945.0 + (j as f32) * 820.0, 440.0 - (j as f32) * 152.0, -1530.0 - (j as f32) * 232.0);
                    u.model = MODEL_WRAITH + j;
                    u.size = 2.6;
                    u.max_hp = 360.0 + (j as f32) * 65.0;
                    u.hp = u.max_hp;
                }
                self.say(RADIO_BLACK_FLIGHT, 5.2);
            } else {
                self.gate_index = 0;
                self.pads = 5;
                for u in &mut self.units {
                    u.marked = false;
                }
                if self.mission == 1 {
                    self.hoops = [
                        Vec3::new(1050.0, 170.0, 1050.0),
                        Vec3::new(1780.0, 150.0, 151.0),
                        Vec3::new(1380.0, -230.0, -721.0),
                        Vec3::new(376.0, -513.0, -1167.0),
                        Vec3::new(-510.0, -123.0, -1286.0),
                    ];
                    self.ping(NOTICE_RESCUE_SIGNAL, 2.6);
                    self.say(RADIO_BEACONS, 6.0);
                } else {
                    self.hoops = [
                        Vec3::new(-1160.0, 426.0, 660.0),
                        Vec3::new(-186.0, -372.0, 1366.0),
                        Vec3::new(518.0, 311.0, 637.0),
                        Vec3::new(612.0, 78.0, -563.0),
                        self.gate,
                    ];
                    self.ping(NOTICE_RUN_THE_GATE, 2.6);
                    self.say(RADIO_GATES, 6.0);
                }
            }
        } else if self.phase == PHASE_SPECIAL {
            self.phase = PHASE_BREACH;
            self.pads = if self.mission == 0 { 3 } else { 4 };
            let n = self.pads as usize;
            for j in 0..n {
                let a = TAU * (j as f32) / (n as f32) + 0.78;
                let p = if self.mission == 2 {
                    self.gate.add(Vec3::new(a.cos() * 654.0, a.sin() * 654.0, 91.0))
                } else if self.mission == 1 {
                    self.boss_point(Vec3::new(
                        if j % 2 == 1 { 212.0 } else { -212.0 },
                        if j < 2 { 191.0 } else { -191.0 },
                        -226.0,
                    ))
                } else if self.front() {
                    self.boss_point(Vec3::new(
                        if j % 2 == 1 { 220.0 } else { -220.0 },
                        if j < 2 { 315.0 } else { -315.0 },
                        -206.0,
                    ))
                } else {
                    self.boss_point(match j {
                        0 => Vec3::new(-291.0, 119.0, -147.0),
                        1 => Vec3::new(291.0, 119.0, -147.0),
                        2 => Vec3::new(0.0, 202.0, 318.0),
                        _ => Vec3::new(0.0, -158.0, 163.0),
                    })
                };
                let hp = if self.front() { 560.0 } else if self.mission == 1 { 350.0 } else { 300.0 };
                let idx = self.npc_count + 1 + j;
                self.objective(idx, p, hp, if self.front() { 1.13 } else { 1.03 });
            }
            self.boss_fire = 3.0;
            self.ping(NOTICE_BREAK_SHIELD, 3.0);
            let r = match self.mission {
                2 => RADIO_BREACH_JUPITER,
                1 => RADIO_BREACH_MARS,
                3 => RADIO_BREACH_SATURN,
                _ => RADIO_BREACH_EARTH,
            };
            self.say(r, 5.2);
        } else if self.phase == PHASE_BREACH {
            self.phase = PHASE_DUEL;
            self.pads = 1;
            self.boss_fire = 2.2;
            let hp = match self.mission {
                0 => 980.0,
                1 => 1260.0,
                3 => 2400.0,
                _ => 1520.0,
            };
            let idx = self.npc_count + 6;
            let bp = self.boss_point(Vec3::new(0.0, 0.0, 4.0));
            self.objective(idx, bp, hp, 1.86);
            self.ping(NOTICE_CORE_EXPOSED, 2.7);
            self.say(RADIO_CORE_EXPOSED, 5.0);
        } else if self.phase == PHASE_DUEL {
            self.phase = PHASE_RETURN;
            self.score += 3000;
            self.boss_fire = 0.0;
            self.traps.clear();
            self.ping(NOTICE_EVACUATE, 2.8);
            self.say(RADIO_EVACUATE, 5.5);
            let b = self.boss;
            self.explode(b, 260.0, Vec3::ZERO, false);
        }
    }

    fn change_front(&mut self) {
        if self.pads > 0 || self.phase >= PHASE_RETURN {
            return;
        }
        if self.phase == PHASE_SCRAMBLE {
            if self.units[0].live() {
                self.shield = 100.0;
            }
            self.phase = PHASE_SPECIAL;
            self.target = -1;
            self.manual_target = false;
            self.phase_time = 0.0;
            self.phase_kills = 0;
            self.pads = 6;
            self.arrival = 3.8;
            self.volley = 6.8;
            for j in 0..6 {
                let idx = 2 * j + 1;
                self.spawn(idx, false, true);
                let a = (j as f32) * TAU / 6.0;
                let u = &mut self.units[idx];
                u.p = self.boss.add(Vec3::new(779.0 * a.cos(), 465.0 * a.sin(), 433.0 + 56.0 * (j as f32)));
                u.size = 2.4;
                u.model = if j % 3 == 0 { MODEL_SCYTHE } else if j % 3 == 1 { MODEL_WRAITH } else { MODEL_GOLIATH };
                u.max_hp = if j % 3 == 2 { 316.0 } else { 245.0 };
                u.hp = u.max_hp;
                u.decision = 0.0;
            }
            self.ping(NOTICE_INBOUND_REGENT, 2.3);
            self.say(RADIO_INBOUND_REGENT, 5.0);
            self.push_sfx(SFX_EXPLODE_LG, 0.55, 0.72, 0.0);
        } else {
            self.next_phase();
            if self.phase == PHASE_BREACH {
                self.arrived = true;
                if self.fleet_down <= 1 {
                    self.stock = (self.stock + 1).min(4);
                    self.say(RADIO_BONUS_STOCK, 5.1);
                }
            }
        }
    }

    fn nearest_hull(&self, p: Vec3, side: usize) -> i32 {
        let mut best_d = 1e10f32;
        let mut who = -1i32;
        for i in (4 * side)..(4 * side + 4) {
            if self.strength(i) > 0.0 {
                let d = self.props[i].p.sub(p).len_sq();
                if d < best_d {
                    best_d = d;
                    who = i as i32;
                }
            }
        }
        who
    }

    fn step_player(&mut self, input: PilotInput, dt: f32) {
        if input.repair {
            self.repair_fleet();
        }
        if self.flight < 0.0 {
            let u = sat((self.flight + 2.4) / 2.4);
            self.units[0].p = self.launch_p.add(Vec3::FWD.mul(265.0 * u * u * u));
            self.speed = 173.0 * u * u;
            self.invinc = 1.7;
            self.boost = ease((u - 0.35) * 1.6);
            if self.flight + dt >= 0.0 {
                self.push_sfx(SFX_BOOST, 0.55, 1.2, 0.0);
                self.ping(NOTICE_WEAPONS_FREE, 1.6);
            }
            return;
        }
        if !self.units[0].live() {
            if self.units[0].respawn <= 0.0 {
                let mhp = self.units[0].max_hp;
                self.units[0].p = self.home;
                self.units[0].q = Quat::IDENTITY;
                self.units[0].hp = mhp;
                self.view = Quat::IDENTITY;
                self.bank = 0.0;
                self.roll_t = 0.0;
                self.speed = 156.0;
                self.shield = 100.0;
                self.invinc = 4.0;
                self.target = -1;
                self.lock = 0.0;
                self.fuel = 1.0;
                self.last_damage = 0.0;
                self.hurt = 0.0;
            }
            return;
        }

        if self.last_damage <= 0.0 {
            self.shield = (self.shield + 12.5 * dt).min(100.0);
        }

        if self.roll_t <= 0.0 && input.evade && self.roll_cd <= 0.0 {
            self.roll_t = 0.69;
            self.roll_cd = if self.craft == 1 { 1.65 } else { 2.73 };
            self.dodge_x = if input.strafe < 0.0 { -1.0 } else { 1.0 };
            self.push_sfx(SFX_EVADE, 0.45, 1.35, 0.0);
        }

        if input.pulse && self.pulse_cd <= 0.0 {
            self.pulse_cd = if self.craft == 2 { 8.5 } else { 11.0 };
            self.push_sfx(SFX_PULSE, 0.85, 1.0, 0.0);
            self.rattle = 0.47;
            self.shock = 0.24;
            self.invinc = self.invinc.max(0.62);
            let me_p = self.units[0].p;
            let me_q = self.units[0].q;
            self.part(me_p, Vec3::ZERO, Vec3::new(0.25, 1.95, 3.6), 540.0, 0.72, 2);
            self.add_shield_wave(me_p, me_q, Vec3::splat(360.0), Vec3::new(0.22, 1.65, 3.6), Vec3::Y, 0.78, 2, -1);
            self.shield = (self.shield + 25.0).min(100.0);
            for s in &mut self.shots {
                if s.team == 1 && s.p.sub(me_p).len_sq() < 600.0 * 600.0 {
                    s.ttl = 0.0;
                }
            }
            let pwr = 27.0 * self.power();
            let n = self.units.len();
            for i in 1..n {
                if self.units[i].team == 1 && self.units[i].live() && self.units[i].p.sub(me_p).len_sq() < 535.0 * 535.0 {
                    self.units[i].stun = 3.0;
                    let bp = self.units[i].p;
                    self.flash(bp, 28.0, false);
                    self.hurt_npc(i, pwr, true, false);
                }
            }
        }

        // Lock-on
        if !self.live(self.target) || self.current_serial != self.units[self.target as usize].serial {
            self.target = -1;
            self.manual_target = false;
        }
        let cand = self.choose_target(input.cycle);
        let switch_auto = if self.target >= 0 {
            let dp = self.units[self.target as usize].p.sub(self.units[0].p);
            dp.unit(Vec3::FWD).dot(self.units[0].forward()) < 0.974
        } else {
            true
        };
        if input.cycle || self.target < 0 || (!self.manual_target && !input.chase && self.hit_lock <= 0.0 && cand >= 0 && cand != self.target && switch_auto) {
            if cand != self.target && cand >= 0 {
                self.target = cand;
                self.current_serial = self.units[cand as usize].serial;
                self.lock = 0.0;
                self.lock_was_ready = false;
                self.hit_lock = 0.14;
            }
            self.manual_target = input.cycle;
        }
        if self.target >= 0 {
            let dp = self.units[self.target as usize].p.sub(self.units[0].p);
            let valid = self.units[0].forward().dot(dp.unit(Vec3::FWD)) > 0.805 && dp.len_sq() < 2450.0 * 2450.0;
            self.lock = sat(self.lock + dt * if valid { 2.67 } else { -2.0 });
            if self.lock >= 0.99 && !self.lock_was_ready {
                self.lock_was_ready = true;
                self.push_sfx(SFX_LOCK, 0.25, 1.5, 0.0);
            } else if self.lock < 0.8 {
                self.lock_was_ready = false;
            }
        } else {
            self.lock = 0.0;
            self.lock_was_ready = false;
        }

        // Boost & cruise speed
        let v_boost = if input.boost && self.fuel > 0.001 { 1.0 } else { 0.0 };
        if v_boost > 0.0 {
            self.fuel = (self.fuel - dt * 0.257).max(0.0);
        } else if !input.boost {
            self.fuel = sat(self.fuel + dt * 0.188);
        }
        if v_boost > 0.0 && self.boost < 0.08 {
            self.push_sfx(SFX_BOOST, 0.45, 1.2, 0.0);
        }
        self.boost = mix(self.boost, v_boost, 1.0 - (-dt * 6.0).exp());

        let mut cruise: f32 = if input.brake { 32.0 } else if input.accel { 233.0 } else { 153.0 };
        if self.craft == 1 {
            cruise *= 1.21;
        } else if self.craft == 2 {
            cruise *= 0.88;
        }

        let seek = input.chase && (self.live(self.target) || self.phase == PHASE_RETURN || self.run_phase());
        self.assist_active = seek;
        let me_p = self.units[0].p;
        let mut wanted = Vec3::FWD;
        if seek {
            let aim = if self.run_phase() {
                self.hoops[self.gate_index.min(4)]
            } else if self.phase == PHASE_RETURN {
                me_p.add(me_p.sub(self.boss).unit(Vec3::Z).mul(4000.0))
            } else {
                Self::lead(&self.units[self.target as usize], me_p, 1790.0)
            };
            wanted = aim.sub(me_p).unit(Vec3::FWD);
            let dist = me_p.sub(aim).len();
            if dist < 550.0 && !input.accel && !self.run_phase() {
                cruise = cruise.min(((dist - 130.0) * 0.47).clamp(16.0, 242.0));
            }
            if dist > 1590.0 && !input.brake {
                cruise = 244.0;
            }
            if !self.run_phase() && self.phase != PHASE_RETURN && self.live(self.target) && self.units[self.target as usize].model == MODEL_CORE && !input.accel && !input.boost {
                let standoff = if self.phase == PHASE_DUEL { 646.0 } else { 478.0 };
                cruise = ((dist - standoff) * 1.06).clamp(0.0, cruise);
            }
            if self.run_phase() {
                cruise = 263.0;
            }
            if self.view.rot_vec(Vec3::FWD).dot(wanted) < 0.28 {
                cruise = cruise.min(83.0);
            }
        }

        let target_spd = mix(cruise, self.max_speed(), self.boost);
        self.speed = mix(self.speed, target_spd, 1.0 - (-dt * 3.77).exp());

        let mut yaw = input.yaw;
        let mut pitch = input.pitch;
        let mx = self.turn_rate() * (1.0 - 0.29 * self.boost) * dt;
        if seek {
            let d = self.view.conjugate().rot_vec(wanted);
            let k = 1.0 - (-dt * 10.5).exp();
            yaw += d.x.atan2(-d.z) * 0.98 * k;
            pitch += d.y.clamp(-1.0, 1.0).asin() * 0.98 * k;
        }
        yaw = yaw.clamp(-mx, mx);
        pitch = pitch.clamp(-mx, mx);

        self.view = self
            .view
            .mul(Quat::from_axis_angle(Vec3::Y, -yaw))
            .mul(Quat::from_axis_angle(Vec3::X, pitch))
            .mul(Quat::from_axis_angle(Vec3::Z, -input.roll * 2.46 * dt))
            .normalize();

        let vx = self.view.rot_vec(Vec3::X);
        let vy = self.view.rot_vec(Vec3::Y);
        let vf = self.view.rot_vec(Vec3::FWD);
        let lean = vx.y.atan2(vy.y);
        if input.roll.abs() < 0.01 && vf.y.abs() < 0.978 && self.roll_t <= 0.0 {
            self.view = self.view.mul(Quat::from_axis_angle(Vec3::Z, -lean * (1.0 - (-1.31 * dt).exp()))).normalize();
        }
        let target_bank = -(yaw / mx.max(1e-4)) * 0.83 - input.strafe * 0.31;
        self.bank = mix(self.bank, target_bank, 1.0 - (-dt * 6.7).exp());
        let roll_ang = if self.roll_t > 0.0 { ease(self.roll_t / 0.69) * TAU * self.dodge_x } else { 0.0 };
        self.units[0].q = self.view.mul(Quat::from_axis_angle(Vec3::Z, self.bank + roll_ang)).normalize();

        let f = self.units[0].forward();
        let right = self.view.rot_vec(Vec3::X);
        let dodge_v = if self.roll_t > 0.0 { self.dodge_x * 335.0 * ((self.roll_t / 0.69) * PI).sin() } else { 0.0 };
        let desired_vel = f.mul(self.speed).add(right.mul(input.strafe * 88.0 + dodge_v));
        self.units[0].vel = self.units[0].vel.lerp(desired_vel, 1.0 - (-dt * if self.roll_t > 0.0 { 13.0 } else { 7.8 }).exp());
        self.units[0].p = self.units[0].p.add(self.units[0].vel.mul(dt));

        // Orbit boundary
        if self.units[0].p.len_sq() > 4870.0 * 4870.0 {
            if self.warning <= 0.0 {
                self.ping(NOTICE_RETURN_ORBIT, 2.5);
                self.warning = 3.0;
            }
            if self.units[0].p.len_sq() > 5580.0 * 5580.0 {
                let p = self.units[0].p;
                self.view = Quat::face(p.neg(), Vec3::Y);
                self.units[0].p = p.unit(Vec3::Z).mul(5360.0);
                self.units[0].vel = self.view.rot_vec(Vec3::FWD).mul(210.0);
            }
        }

        // Primary cannon
        let dot_min = if self.difficulty == 0 { 0.935 } else { 0.968 };
        if input.fire && self.units[0].fire <= 0.0 {
            let proj_v = 1790.0;
            let me_p = self.units[0].p;
            let me_q = self.units[0].q;
            let me_vel = self.units[0].vel;
            let mut to = self.target;
            let mut aim_pt = me_p.add(f.mul(1850.0));
            if self.live(to) {
                let q = Self::lead(&self.units[to as usize], me_p, proj_v);
                let rel = q.sub(me_p);
                if rel.unit(Vec3::FWD).dot(f) > dot_min || rel.len() < 90.0 {
                    aim_pt = q;
                } else {
                    to = -1;
                }
            } else {
                to = -1;
            }
            let cnt = if self.craft == 2 { 4 } else { 2 };
            let dmg = match self.craft {
                1 => 7.2,
                2 => 9.8,
                _ => 9.2,
            };
            for i in 0..cnt {
                let s = if i % 2 == 1 { 1.0 } else { -1.0 };
                let lat = match self.craft {
                    1 => 2.6,
                    0 => 5.24,
                    _ => if i < 2 { 7.96 } else { 3.14 },
                };
                let p = me_p.add(me_q.rot_vec(Vec3::X).mul(s * lat)).add(f.mul(4.7));
                let vel = aim_pt.sub(p).unit(f).mul(proj_v);
                self.fire_shot(0, to, p, vel, dmg, 0, false);
                self.part(p, me_vel, Vec3::new(0.27, 1.35, 2.7), 2.7, 0.065, 0);
            }
            self.units[0].fire = match self.craft {
                2 => 0.219,
                1 => 0.097,
                _ => 0.138,
            };
            let pitch = self.rng.f(0.94, 1.24) * match self.craft { 2 => 0.78, 1 => 1.22, _ => 1.0 };
            self.push_sfx(if self.craft == 2 { SFX_HEAVY_SHOT } else { SFX_SHOT }, 0.30, pitch, 0.0);
            self.hit_lock = 0.19;
        }

        // Secondary homing missiles
        if input.secondary && self.rocket_cd <= 0.0 && self.lock >= 0.99 && self.live(self.target) {
            let count = if self.craft == 2 { 5 } else { 3 };
            let me_p = self.units[0].p;
            let vx = self.view.rot_vec(Vec3::X);
            let vy = self.view.rot_vec(Vec3::Y);
            let to = self.target;
            for n in 0..count {
                let spread = 0.32 * ((n as f32) - ((count - 1) as f32) * 0.5);
                let v = f.add(vx.mul(spread)).add(vy.mul(if n % 2 == 1 { 0.17 } else { -0.18 })).unit(f);
                self.fire_shot(0, to, me_p.add(v.mul(8.0)), v.mul(390.0), 35.0, 0, true);
            }
            self.rocket_cd = if self.craft == 2 { 3.47 } else { 2.71 };
            self.lock = 0.0;
            self.lock_was_ready = false;
            self.push_sfx(SFX_MISSILE, 0.55, 0.9, 0.0);
        }
    }

    fn steer_wing(&mut self, i: usize, dt: f32) {
        let me_p = self.units[0].p;
        let me_vel = self.units[0].vel;
        let me_fwd = self.units[0].forward();
        let formation = self.wing_order == 1;
        let side = if i == 2 { -1.0 } else { 1.0 };
        let mut desired = me_p.add(self.view.rot_vec(self.slot_of(i)));

        self.units[i].decision -= dt;
        if self.wing_order == 2 && self.live(self.target) && !self.run_phase() && self.phase < PHASE_RETURN {
            self.units[i].prey = self.target;
        } else if self.units[i].decision < 0.0 || !self.live(self.units[i].prey) || self.units[self.units[i].prey as usize].model == MODEL_CORE {
            let bp = self.units[i].p;
            let mut best = 1e11f32;
            let mut best_id = -1i32;
            for k in (1..=self.npc_count).step_by(2) {
                let e = &self.units[k];
                if !e.live() {
                    continue;
                }
                let delta = e.p.sub(me_p);
                let mut d = delta.len_sq();
                let tracking = e.forward().dot(delta.neg().unit(Vec3::FWD));
                if self.wing_order == 3 {
                    d *= (if e.prey == 0 { 0.032 } else { 1.0 }) * (1.11 - 0.65 * tracking);
                }
                if formation {
                    d *= 1.12 - delta.unit(Vec3::FWD).dot(me_fwd);
                }
                d += e.p.sub(bp).len_sq() * 0.07;
                if d < best {
                    best = d;
                    best_id = k as i32;
                }
            }
            self.units[i].prey = best_id;
            self.units[i].decision = 0.35;
        }

        let prey = self.units[i].prey;
        let has_enemy = self.live(prey) && self.phase < PHASE_RETURN;
        let bp = self.units[i].p;
        let intercept = if has_enemy {
            Self::lead(&self.units[prey as usize], bp, 1020.0)
        } else {
            desired
        };

        if !formation && has_enemy {
            let mut goal = self.units[prey as usize].p;
            if self.wing_order == 3 && goal.sub(me_p).len_sq() > 1280.0 * 1280.0 {
                goal = me_p.add(me_fwd.mul(334.0));
            }
            let side_axis = Vec3::Y.cross(goal.sub(me_p).unit(Vec3::FWD)).unit(self.view.rot_vec(Vec3::X));
            let chase = goal
                .add(side_axis.mul(side * 126.0))
                .add(me_p.sub(goal).unit(Vec3::Z).mul(263.0))
                .add(Vec3::new(0.0, 26.0 + side * 49.0, 0.0));
            desired = desired.lerp(chase, if self.wing_order == 2 { 0.78 } else { 0.56 });
        }

        let offset = desired.sub(bp);
        let mut v = offset
            .unit(me_fwd)
            .mul((offset.len() * if formation { 5.6 } else { 2.64 }).min(492.0))
            .add(me_vel.mul(if formation { 1.0 } else { 0.71 }));
        let vlen = v.len();
        if vlen > 628.0 {
            v = v.mul(628.0 / vlen);
        }
        let closest = bp.sub(me_p);
        let cl = closest.len();
        if cl < 39.0 {
            v = v.add(closest.unit(self.view.rot_vec(Vec3::X).mul(side)).mul((39.0 - cl) * 12.0));
        }

        let gaze = if !has_enemy {
            v.unit(me_fwd)
        } else if formation {
            me_fwd.lerp(offset.unit(me_fwd), smoothstep(47.0, 280.0, offset.len())).unit(me_fwd)
        } else {
            intercept.sub(bp).unit(me_fwd)
        };

        let u = &mut self.units[i];
        u.vel = u.vel.lerp(v, 1.0 - (-dt * 7.6).exp());
        u.p = u.p.add(u.vel.mul(dt));
        let up = if formation { self.view.rot_vec(Vec3::Y) } else { Vec3::Y };
        let lean = (u.q.rot_vec(Vec3::X).dot(gaze) * -2.0).clamp(-0.95, 0.95);
        u.bank = mix(u.bank, if formation { 0.75 * self.bank + lean * 0.45 } else { lean }, dt * 4.7);
        let wanted_q = Quat::face(gaze, up).mul(Quat::from_axis_angle(Vec3::Z, u.bank));
        u.q = u.q.slerp(wanted_q, 1.0 - (-dt * if formation { 10.0 } else { 6.3 }).exp()).normalize();

        if has_enemy && u.fire <= 0.0 {
            let aim = intercept.sub(u.p);
            if aim.len_sq() < 1590.0 * 1590.0 && aim.unit(Vec3::FWD).dot(u.forward()) > if formation { 0.93 } else { 0.77 } {
                let upos = u.p;
                let uq = u.q;
                let ufwd = u.forward();
                let umodel = u.model;
                u.fire = if umodel == MODEL_NEEDLE { 0.23 } else { 0.34 };
                let dmg = if umodel == MODEL_HARRIER { 8.8 } else { 6.1 };
                for sx in [-1.0f32, 1.0f32] {
                    let p = upos.add(uq.rot_vec(Vec3::X).mul(sx * 4.75)).add(ufwd.mul(3.0));
                    self.fire_shot(i as i32, prey, p, intercept.sub(p).unit(ufwd).mul(1020.0), dmg, 0, false);
                }
            }
        }
    }

    fn step_ai(&mut self, i: usize, dt: f32) {
        if !self.units[i].live() {
            if self.units[i].respawn <= 0.0 {
                self.spawn(i, false, false);
                if self.wing_id(i) && self.wing_order == 2 && self.active() && self.live(self.target) && !self.run_phase() && self.phase < PHASE_RETURN {
                    self.units[i].prey = self.target;
                }
            }
            return;
        }
        self.units[i].life += dt;
        if self.units[i].stun > 0.0 {
            self.units[i].stun -= dt;
            let v = self.units[i].vel;
            self.units[i].p = self.units[i].p.add(v.mul(dt));
            self.units[i].vel = v.mul((-1.4 * dt).exp());
            return;
        }
        if self.wing_id(i) && self.view_mode == VIEW_PLAY && self.active() && self.wing_order > 0 {
            self.steer_wing(i, dt);
            return;
        }

        let team = self.units[i].team;
        let marked = self.units[i].marked;
        let model = self.units[i].model;
        let siege = marked && self.phase == PHASE_SCRAMBLE && self.mission == 1;
        let hunter = team == 1
            && ((i % if self.is_endless() { (24 - 2 * self.wave).max(8) as usize } else if self.front() { 30 } else { 22 }) == 1
                || (self.phase == PHASE_SPECIAL && marked && (!self.front() || model == MODEL_SCYTHE)))
            && self.view_mode == VIEW_PLAY;

        self.units[i].decision -= dt;
        let cur_prey = self.units[i].prey;
        if self.units[i].decision <= 0.0 || !self.live(cur_prey) {
            self.units[i].decision = self.rng.f(0.65, 1.9);
            let ap = self.units[i].p;
            let af = self.units[i].forward();
            let mut best_k = -1i32;
            let mut best_val = 1e12f32;
            // Sample up to 16 opponents for O(1) AI selection even at 205 ships!
            let start_k = 1 + (team as usize);
            let step = if self.npc_count > 64 { 4 } else { 2 };
            let offset = (self.rng.usize(4) * 2) % step;
            let mut k = start_k + offset;
            while k <= self.npc_count {
                let b = &self.units[k];
                if b.live() && b.team != team {
                    let rel = b.p.sub(ap);
                    let dist = rel.len_sq();
                    let val = dist * (1.31 - 0.54 * af.dot(rel.unit(Vec3::FWD)));
                    if val < best_val {
                        best_val = val;
                        best_k = k as i32;
                    }
                }
                k += step;
            }
            if hunter && self.active() && self.units[i].life > 0.6 {
                best_k = 0;
            }
            self.units[i].prey = best_k;
            let mut d = self.rng.dir().mul(self.rng.f(250.0, 1210.0));
            d.y *= 0.37;
            self.units[i].dest = d;
        }

        let ap = self.units[i].p;
        let af = self.units[i].forward();
        let mut wish = self.units[i].dest;
        let mut dist = 1e6f32;
        let mut has = self.live(self.units[i].prey);
        if has {
            let prey = &self.units[self.units[i].prey as usize];
            dist = prey.p.sub(ap).len();
            if dist > 177.0 {
                wish = Self::lead(prey, ap, 690.0);
            } else {
                wish = ap.add(af.mul(428.0)).add(self.units[i].dest.mul(0.4));
            }
        }
        if self.units[i].life < 1.7 {
            wish = ap.add(af.mul(500.0));
        }
        if siege {
            wish = self.port.add(Vec3::new(((i as f32) * 1.82).sin() * 210.0, 78.0, 47.0));
            if ap.sub(wish).len() < 260.0 {
                self.friendly = (self.friendly - if self.difficulty == 0 { 12.0 } else { 19.0 }).max(0.0);
                self.explode(ap, 64.0, Vec3::ZERO, false);
                self.units[i].p.z = -2060.0;
                self.units[i].p.x = self.rng.f(-905.0, 551.0);
                self.units[i].life = 0.0;
                self.say(RADIO_CARRIER_HIT, 2.8);
            }
        }
        if self.front() && self.phase == PHASE_SPECIAL && marked && model != MODEL_SCYTHE {
            let kh = self.nearest_hull(ap, 0);
            if kh >= 0 {
                let hp = self.props[kh as usize].p;
                has = false;
                wish = hp.add(Vec3::new(if i % 4 == 1 { 133.0 } else { -133.0 }, 121.0, -36.0));
                dist = ap.sub(wish).len();
                if dist < 530.0 {
                    wish = hp.add(ap.sub(hp).unit(Vec3::Z).mul(670.0)).add(self.units[i].dest.mul(0.71));
                }
                if dist < 1420.0 && self.units[i].fire <= 0.0 {
                    let target_pt = hp.add(self.fx_rng.dir().mul(80.0));
                    self.capital_hit(ap, target_pt, true, false);
                    self.take_fleet_damage(kh as usize, 1.53);
                    self.units[i].fire = 2.95;
                }
            }
        }

        if ap.len_sq() > 3240.0 * 3240.0 && !hunter {
            wish = Vec3::ZERO;
        }
        let mut goal = wish.sub(ap).unit(af);
        // Avoid major foreground capital ships & boss
        for j in 0..5 {
            let cp = if j == 4 { self.boss } else { self.props[j].p };
            let q = ap.add(af.mul(108.0)).sub(cp);
            let rad = if j == 4 { 358.0 } else { 198.0 };
            if q.len_sq() < rad * rad && !siege {
                goal = goal.add(q.unit(Vec3::Y).mul(1.74)).unit(af);
            }
        }

        let tr = match model {
            MODEL_GOLIATH => 0.97,
            MODEL_SCYTHE => 1.98,
            _ => 1.41,
        };
        let lateral = goal.sub(af.mul(goal.dot(af)));
        let ang = af.dot(goal).clamp(-1.0, 1.0).acos();
        let d = af.add(lateral.unit(self.units[i].q.rot_vec(Vec3::X)).mul((tr * dt).min(ang))).unit(af);
        let bank_t = (self.units[i].q.rot_vec(Vec3::X).dot(goal) * -2.0).clamp(-1.24, 1.24);
        self.units[i].bank = mix(self.units[i].bank, bank_t, dt * 2.7);
        self.units[i].q = Quat::face(d, Vec3::Y).mul(Quat::from_axis_angle(Vec3::Z, self.units[i].bank)).normalize();
        let s = if siege {
            if self.difficulty == 0 { 48.0 } else { 66.0 }
        } else {
            let base = match model { MODEL_GOLIATH => 112.0, MODEL_SCYTHE => 224.0, _ => 163.0 };
            base * if dist < 320.0 { 0.84 } else { 1.13 }
        };
        self.units[i].vel = self.units[i].vel.lerp(d.mul(s), 1.0 - (-dt * 4.4).exp());
        self.units[i].p = self.units[i].p.add(self.units[i].vel.mul(dt));

        // AI Firing
        if has && self.units[i].fire <= 0.0 && dist < 1720.0 {
            let prey_idx = self.units[i].prey as usize;
            let dir = Self::lead(&self.units[prey_idx], self.units[i].p, 810.0).sub(self.units[i].p).unit(af);
            if dir.dot(af) > if siege { -0.1 } else { 0.72 } {
                let spread = if prey_idx == 0 {
                    if self.difficulty == 2 { 0.029 } else { 0.041 }
                } else {
                    0.027
                };
                let up = self.units[i].p;
                let uq = self.units[i].q;
                let usz = self.units[i].size;
                let dmg = if prey_idx == 0 { 6.0 } else { 7.8 };
                for sx in [-1.0f32, 1.0f32] {
                    let jitter = self.rng.dir().mul(self.rng.f(0.004, spread));
                    let p = up.add(uq.rot_vec(Vec3::X).mul(sx * 4.0 * usz));
                    self.fire_shot(i as i32, prey_idx as i32, p, dir.add(jitter).unit(dir).mul(810.0), dmg, team, false);
                }
                self.units[i].fire = self.rng.f(0.28, 0.72) * if prey_idx == 0 { 1.38 } else { 1.0 };
            } else {
                self.units[i].fire = 0.09;
            }
        }

        // Flyby audio
        if self.flyby <= 0.0 && self.view_mode == VIEW_PLAY {
            let rel = self.units[i].p.sub(self.units[0].p);
            let rvel = self.units[i].vel.sub(self.units[0].vel);
            if rel.len_sq() < 165.0 * 165.0 && rvel.dot(rel) < 0.0 && rvel.len_sq() > 138.0 * 138.0 {
                let p = self.units[i].p;
                let pitch = self.rng.f(0.85, 1.24);
                self.emit_sfx(SFX_FLYBY, p, 0.45, pitch, 290.0);
                self.flyby = 1.16;
            }
        }
    }

    fn step_ordnance(&mut self, dt: f32) {
        let mut hits: Vec<(usize, f32, i32, Vec3, Vec3, bool)> = Vec::new();
        let me_p = self.units[0].p;
        for b in &mut self.shots {
            b.age += dt;
            b.prev = b.p;
            let seek = b.to >= 0 && (b.to as usize) < self.units.len()
                && self.units[b.to as usize].live()
                && self.units[b.to as usize].serial == b.serial;
            if b.homing {
                if seek {
                    let next = Self::lead(&self.units[b.to as usize], b.p, 884.0).sub(b.p).unit(b.vel);
                    let v = (b.vel.len() + 1292.0 * dt).min(926.0);
                    let k = 1.0 - (-dt * if b.age < 0.25 { 5.2 } else { 19.0 }).exp();
                    b.vel = b.vel.unit(Vec3::FWD).lerp(next, k).unit(next).mul(v);
                }
                if self.timer % 2 == 0 && self.trails.len() < 750 {
                    self.trails.push(Trail {
                        a: b.prev,
                        b: b.p,
                        c: Vec3::new(1.4, 0.55, 0.18),
                        w: 1.5,
                        life: 0.46,
                        ttl: 0.46,
                    });
                }
            }
            b.p = b.p.add(b.vel.mul(dt));
            if b.ttl <= 0.0 || b.power <= 0.0 {
                continue;
            }

            let mut hit_idx: i32 = -1;
            let test_unit = |k: usize| -> bool {
                let a = &self.units[k];
                if !a.live() || a.team == b.team {
                    return false;
                }
                let r = a.radius() + if b.homing { 14.0 } else if b.owner == 0 { 5.5 } else if k == 0 { 2.2 } else { 1.5 };
                let d = b.p.sub(b.prev);
                let pre = a.p.sub(b.prev);
                let t = sat(d.dot(pre) / d.len_sq().max(0.001));
                let closest = pre.sub(d.mul(t));
                closest.len_sq() <= r * r
            };

            if seek && test_unit(b.to as usize) {
                hit_idx = b.to;
            } else if b.owner == 0 && !b.homing {
                for k in 1..self.units.len() {
                    if test_unit(k) {
                        hit_idx = k as i32;
                        break;
                    }
                }
            } else if b.team == 1 && b.to != 0 && b.p.sub(me_p).len_sq() < 24.0 * 24.0 && test_unit(0) {
                hit_idx = 0;
            }

            if hit_idx >= 0 {
                hits.push((hit_idx as usize, b.power, b.owner, b.p, b.prev, b.homing));
                b.ttl = 0.0;
            }
        }
        self.shots.retain(|b| b.age < b.ttl);

        for (k, power, owner, pos, prev, homing) in hits {
            if k == 0 {
                let mult = if self.is_endless() { 1.0 + 0.067 * self.wave.min(10) as f32 } else { 1.0 };
                self.hurt_pilot(power * mult, prev);
            } else {
                let cover = self.wing_order > 0
                    && (owner == 2 || owner == 4)
                    && !self.units[k].marked
                    && self.units[k].model != MODEL_CORE
                    && self.units[k].team == 1
                    && self.phase < PHASE_RETURN;
                let was_live = self.units[k].live();
                self.hurt_npc(k, power, owner == 0 || cover, false);
                if cover && was_live && !self.units[k].live() {
                    self.wing_assists += 1;
                }
            }
            if owner == 0 || k == 0 || self.rng.usize(3) == 0 {
                let hot = self.units[k].team == 1;
                self.flash(pos, if homing { 38.0 } else { 13.0 }, hot);
            }
        }
    }

    fn step_environment(&mut self, dt: f32) {
        let me_p = self.units[0].p;
        let t = self.time;
        let front = self.front();
        let ended = self.ended();
        for (i, obj) in self.props.iter_mut().enumerate() {
            if obj.kind == MODEL_HALO || (i < 8 && front && ended) {
                continue;
            }
            if obj.kind == MODEL_ROCK {
                if obj.p.sub(me_p).len_sq() < (1460.0 + obj.size * 9.0).powi(2) {
                    let spin = if i % 2 == 1 { -0.045 } else { 0.033 };
                    obj.model = Mat4::pose(obj.p, obj.orient.mul(Quat::from_axis_angle(Vec3::Y, spin * t)), obj.size);
                }
                continue;
            }
            let v = if i == 0 { 0.022 } else if i < 4 { 0.04 } else { 0.024 };
            let k = t * v;
            let dir = if i % 2 == 1 { 1.0 } else { -1.0 };
            let amount = if i == 0 { 177.0 } else if i < 4 { 288.0 } else { 575.0 };
            let delta = Vec3::new((1.0 - k.cos()) * amount * 0.24 * dir, (0.63 * k).sin() * 43.0 * dir, -k.sin() * amount);
            obj.p = obj.origin.add(obj.orient.rot_vec(delta));
            let rot_q = obj
                .orient
                .mul(Quat::from_axis_angle(Vec3::Y, 0.28 * (k * 0.81).sin() * dir))
                .mul(Quat::from_axis_angle(Vec3::Z, 0.084 * k.sin() * dir));
            obj.model = Mat4::pose(obj.p, rot_q, obj.size);
        }
        if !self.props.is_empty() {
            self.port = self.props[0].p;
        }

        // Saturn escort fleet simulation
        if front && self.view_mode == VIEW_PLAY && self.flight >= 0.0 && !ended {
            if self.active() && self.phase < PHASE_RETURN {
                self.shield = (self.shield + ((4 - self.fleet_down) as f32) * dt * 1.085).min(100.0);
            }
            self.repair_cd = (self.repair_cd - dt).max(0.0);
            self.repair_fx = (self.repair_fx - dt).max(0.0);
            if self.cruiser_phase() {
                for k in 0..4 {
                    let idx = self.front_index(k);
                    if self.units[idx].live() {
                        let p = self.relay_point(k);
                        let vel = p.sub(self.units[idx].p).mul(1.0 / dt.max(0.001));
                        self.units[idx].vel = if vel.len_sq() > 106.0 * 106.0 { Vec3::ZERO } else { vel };
                        self.units[idx].p = p;
                    }
                }
            }
            for i in 0..8 {
                let hp = self.strength(i);
                if hp <= 0.0 {
                    if self.fleet_sink[i] == 0.0 {
                        let p = self.props[i].p;
                        self.explode(p, 155.0, Vec3::ZERO, false);
                    }
                    self.fleet_sink[i] += dt;
                    let ts = self.fleet_sink[i];
                    let spin = if i % 2 == 1 { 0.12 } else { -0.18 };
                    self.props[i].p = self.props[i].p.add(Vec3::new(16.0 * ts * spin, -19.0 * ts - 2.0 * ts * ts, 7.0 * ts));
                    let q = self.props[i].orient.mul(Quat::from_axis_angle(Vec3::Z, spin * ts));
                    self.props[i].model = Mat4::pose(self.props[i].p, q, self.props[i].size);
                    if ts >= 9.0 {
                        self.props[i].r = -1.0;
                        self.props[i].p = Vec3::new(0.0, -32000.0, 0.0);
                    }
                    continue;
                }
                if self.phase >= PHASE_RETURN {
                    continue;
                }
                self.fleet_delay[i] -= dt;
                if self.fleet_delay[i] > 0.0 {
                    continue;
                }
                let hostile = i >= 4;
                let from = self.props[i].model.transform_point(Vec3::new(self.fx_rng.f(-48.0, 48.0), 54.0, self.fx_rng.f(-140.0, 95.0)));
                let kh = self.nearest_hull(from, if hostile { 0 } else { 1 });
                if kh >= 0 {
                    let to = self.props[kh as usize].model.transform_point(Vec3::new(self.fx_rng.f(-55.0, 55.0), 27.0, self.fx_rng.f(-180.0, 150.0)));
                    self.capital_hit(from, to, hostile, false);
                    if hostile {
                        self.take_fleet_damage(kh as usize, 5.4);
                    } else {
                        let target_idx = self.front_index((kh as usize) - 4);
                        self.hurt_npc(target_idx, 25.0, false, true);
                    }
                } else if !hostile && (self.phase == PHASE_BREACH || self.phase == PHASE_DUEL) {
                    let mut tk = if self.phase == PHASE_DUEL { self.npc_count + 6 } else { self.front_index(i) };
                    if !self.live(tk as i32) {
                        for j in 0..4 {
                            if self.live(self.front_index(j) as i32) {
                                tk = self.front_index(j);
                                break;
                            }
                        }
                    }
                    if self.live(tk as i32) {
                        let tp = self.units[tk].p;
                        self.capital_hit(from, tp, false, false);
                        self.hurt_npc(tk, 50.0, false, false);
                    }
                }
                self.fleet_delay[i] = 1.7 + 0.12 * ((i % 4) as f32) + self.fx_rng.f(0.04, 0.43);
            }

            if self.phase == PHASE_SPECIAL && self.arrival > 0.0 {
                self.arrival -= dt;
                if !self.arrived && self.arrival < 1.71 {
                    self.arrived = true;
                    let b = self.boss;
                    self.part(b, Vec3::ZERO, Vec3::new(0.28, 3.1, 2.89), 1200.0, 1.4, 2);
                    self.part(b, Vec3::ZERO, Vec3::new(0.64, 1.84, 1.93), 1800.0, 0.7, 5);
                    self.push_sfx(SFX_BOOST, 0.55, 0.65, 0.0);
                    self.rattle = 0.57;
                }
            }
            if self.phase == PHASE_SPECIAL || self.phase == PHASE_BREACH || self.phase == PHASE_DUEL {
                self.volley -= dt;
                if self.volley <= 0.0 {
                    let hi = self.nearest_hull(self.boss, 0);
                    if hi >= 0 {
                        let starboard = self.props[hi as usize].p.x < 0.0;
                        let sy = if self.fx_rng.usize(2) == 1 { 315.0 } else { -315.0 };
                        let from = self.boss_point(Vec3::new(if starboard { 217.0 } else { -217.0 }, sy, -175.0));
                        let to = self.props[hi as usize].model.transform_point(Vec3::new(0.0, 57.0, self.fx_rng.f(-180.0, 120.0)));
                        self.capital_hit(from, to, true, true);
                        let dmg = if self.phase == PHASE_SPECIAL { 4.0 + (self.pads as f32) * 0.75 } else { 8.4 };
                        self.take_fleet_damage(hi as usize, dmg);
                    }
                    self.volley = if self.phase == PHASE_SPECIAL { 3.3 } else if self.phase == PHASE_DUEL { 3.6 } else { 4.4 };
                }
            }
            self.friendly = (self.fleet_hp[0] + self.fleet_hp[1] + self.fleet_hp[2] + self.fleet_hp[3]) * 0.25;
        }

        // Background capital broadside spectacle
        self.large_gun -= dt;
        let max_cap = self.props.len().min(32);
        if self.large_gun <= 0.0 && max_cap >= 4 {
            self.large_gun = self.rng.f(0.07, 0.17);
            let n = if self.rng.usize(6) > 0 { self.rng.usize(4) } else { self.rng.usize(max_cap) };
            let k = if n < 2 { 2 + self.rng.usize(2) } else { self.rng.usize(2) };
            let l_kind = self.props[n].kind;
            let is_ally = l_kind == MODEL_ARK || l_kind == MODEL_TRIDENT || l_kind == MODEL_TENDER;
            let from = self.props[n].model.transform_point(Vec3::new(self.rng.f(-80.0, 80.0), self.rng.f(45.0, 85.0), self.rng.f(-220.0, 180.0)));
            let to = self.props[k].model.transform_point(Vec3::new(self.rng.f(-70.0, 70.0), self.rng.f(40.0, 90.0), self.rng.f(-220.0, 220.0)));
            if self.rng.usize(5) == 0 && self.traps.len() < 44 {
                self.traps.push(Trap { p: from, end: to, age: 0.0, ttl: self.rng.f(0.21, 0.52), kind: if is_ally { 1 } else { 2 }, hurt: false });
            } else if self.shots.len() < 1100 {
                let v = to.sub(from).unit(Vec3::FWD).mul(self.rng.f(1180.0, 2000.0));
                let ttl = to.sub(from).len() / v.len();
                self.shots.push(Beam { p: from, vel: v, prev: from, age: 0.0, ttl, power: 0.0, owner: -1, to: -1, serial: 0, team: if is_ally { 0 } else { 1 }, homing: false });
            }
        }

        // Boss lethal warning beams
        if (self.phase == PHASE_DUEL || self.phase == PHASE_BREACH) && self.active() {
            self.boss_fire -= dt;
            if self.boss_fire <= 0.0 {
                let side = if self.rng.usize(2) == 1 { 1.0 } else { -1.0 };
                let local = match self.zone() {
                    0 => Vec3::new(side * 279.0, 72.0, -283.0),
                    1 => Vec3::new(side * 218.0, 0.0, -194.0),
                    3 => Vec3::new(side * 220.0, 315.0, -183.0),
                    _ => Vec3::new(side * 271.0, 181.0, -143.0),
                };
                let from = self.boss_point(local);
                let to = self.units[0].p.add(self.units[0].vel.mul(0.89));
                self.traps.push(Trap { p: from, end: from.add(to.sub(from).unit(Vec3::Z).mul(6600.0)), age: 0.0, ttl: 2.1, kind: 0, hurt: false });
                self.boss_fire = (if self.phase == PHASE_DUEL { 3.27 } else { 5.6 }) * if self.difficulty == 0 { 1.35 } else { 1.0 };
                if self.zone() == 1 {
                    let alt = self.boss_point(Vec3::new(-side * 218.0, 0.0, -194.0));
                    let q = to.add(self.view.rot_vec(Vec3::X).mul(side * 118.0));
                    self.traps.push(Trap { p: alt, end: alt.add(q.sub(alt).unit(Vec3::Z).mul(6600.0)), age: 0.0, ttl: 2.06, kind: 0, hurt: false });
                } else if self.front() {
                    for h in 1..4 {
                        let sx = if h % 2 == 1 { -side } else { side };
                        let sy = if h == 1 { 315.0 } else { -315.0 };
                        let alt = self.boss_point(Vec3::new(sx * 220.0, sy, -183.0));
                        let ox = if h == 1 { -142.0 } else if h == 2 { 142.0 } else { 0.0 };
                        let oy = if h == 3 { -196.0 } else { 86.0 };
                        let q = to.add(self.view.rot_vec(Vec3::X).mul(ox)).add(self.view.rot_vec(Vec3::Y).mul(oy));
                        self.traps.push(Trap { p: alt, end: alt.add(q.sub(alt).unit(Vec3::Z).mul(6600.0)), age: 0.0, ttl: 2.24, kind: 0, hurt: false });
                    }
                }
                self.warning = 1.42;
                self.push_sfx(SFX_WARN, 0.35, 1.25, 0.0);
            }
        }

        let mut beam_hits: Vec<Vec3> = Vec::new();
        let mut fired_beam = false;
        let me_p2 = self.units[0].p;
        for b in &mut self.traps {
            b.age += dt;
            if b.kind == 0 && b.age >= 1.32 && !b.hurt {
                if b.age - dt < 1.32 {
                    fired_beam = true;
                }
                let dir = b.end.sub(b.p).unit(Vec3::Z);
                let d = me_p2.sub(b.p);
                let proj = d.dot(dir).clamp(0.0, 6600.0);
                let miss = d.sub(dir.mul(proj)).len();
                if miss < 78.0 {
                    beam_hits.push(b.p);
                    b.hurt = true;
                }
            }
        }
        self.traps.retain(|t| t.age <= t.ttl);
        if fired_beam {
            self.push_sfx(SFX_BOSS_BEAM, 0.65, 0.62, 0.0);
        }
        for src in beam_hits {
            self.hurt_pilot(47.0, src);
        }

        // Boss collapse & evacuation
        if self.phase == PHASE_RETURN || self.phase == PHASE_WIN {
            if self.phase_time < 6.1 && self.timer % 13 == 0 {
                let mark = Vec3::new(self.rng.f(-280.0, 280.0), self.rng.f(-85.0, 85.0), self.rng.f(-340.0, 380.0));
                let p = self.boss_point(mark);
                let rad = self.rng.f(64.0, 165.0);
                self.explode(p, rad, Vec3::ZERO, self.timer % 26 != 0);
            }
            if self.phase == PHASE_RETURN && self.phase_time > 3.5 && self.phase_time <= 26.0 && self.units[0].live() && self.units[0].p.sub(self.boss).len() > 1800.0 {
                if self.front() {
                    self.score += (4 - self.fleet_down) * 1200;
                }
                self.finish(true, RESULT_VICTORY_COLLAPSE);
            }
            if self.phase == PHASE_RETURN && self.phase_time > 26.0 {
                self.finish(false, RESULT_LOST_EVAC);
            }
        }
    }

    fn record_replay_frame(&mut self) {
        let mut ships = Vec::with_capacity(self.units.len());
        for u in &self.units {
            ships.push(SnapShip {
                model: u.model as u8,
                team: u.team,
                p: u.p,
                q: u.q,
                size: u.size,
                hit: u.hit,
                live: u.live(),
            });
        }
        let shots = self.shots.iter().take(240).map(|s| (s.p, s.vel, s.team, s.homing, s.owner)).collect();
        let sparks = self.sparks.iter().take(200).map(|p| (p.p, p.c, p.size, p.age / p.ttl.max(0.01), p.kind)).collect();
        let frame = ReplayFrame {
            zone: self.zone() as i32,
            boss_live: self.phase < PHASE_RETURN || self.phase == PHASE_LOST,
            boss_p: self.boss,
            boss_q: self.boss_q,
            ships,
            shots,
            sparks,
        };
        if self.replay_buf.len() < REPLAY_SLOTS {
            self.replay_buf.push(frame);
            self.replay_head = self.replay_buf.len() % REPLAY_SLOTS;
            self.replay_count = self.replay_buf.len();
        } else {
            self.replay_buf[self.replay_head] = frame;
            self.replay_head = (self.replay_head + 1) % REPLAY_SLOTS;
            self.replay_count = REPLAY_SLOTS;
        }
    }

    pub fn replay_horizon(&self) -> f32 {
        if self.replay_count <= 1 {
            0.0
        } else {
            ((self.replay_count - 1) as f32) / 12.0
        }
    }

    pub fn step(&mut self, dt: f32, input: PilotInput) {
        let dt = dt.clamp(0.001, 0.05);
        self.clock += dt;

        if self.view_mode == VIEW_GALLERY {
            if self.gallery_auto {
                self.gallery_yaw += dt * 0.42;
            }
            return;
        }

        if self.view_mode == VIEW_PHOTO {
            if self.replay_playing {
                self.replay_delay -= dt * 0.45;
                if self.replay_delay <= 0.0 {
                    self.replay_delay = 0.0;
                    self.replay_playing = false;
                }
            }
            return;
        }

        if self.view_mode == VIEW_CINEMA {
            self.cinema_time += dt;
            if self.cinema_time >= 8.0 {
                self.cinema_time = 0.0;
                self.cinema_shot = (self.cinema_shot + 1) % 8;
                let next_zone = (self.cinema_shot / 2) % 4;
                if next_zone != self.mission {
                    self.init_battle(next_zone, self.craft, 1, 82, self.livery, true, 1629 + (next_zone as u32) * 31);
                    self.view_mode = VIEW_CINEMA;
                }
            }
        }

        self.timer = self.timer.wrapping_add(1);
        self.time += dt;
        self.phase_time += dt;
        self.flight += dt;
        if self.ended() {
            self.fin_time += dt;
        }

        // Decay timers
        let dec = |v: &mut f32| *v = (*v - dt).max(0.0);
        dec(&mut self.wing_time);
        dec(&mut self.combo_t);
        dec(&mut self.radio_t);
        dec(&mut self.notice_t);
        dec(&mut self.hurt);
        dec(&mut self.invinc);
        dec(&mut self.hit);
        dec(&mut self.hit_lock);
        dec(&mut self.roll_cd);
        dec(&mut self.roll_t);
        dec(&mut self.rocket_cd);
        dec(&mut self.pulse_cd);
        dec(&mut self.last_damage);
        dec(&mut self.blink);
        dec(&mut self.warning);
        dec(&mut self.flyby);
        dec(&mut self.tag_cd);
        self.rattle *= (-dt * 5.6).exp();
        if self.combo_t <= 0.0 {
            self.combo = 0;
        }

        for u in &mut self.units {
            u.hit = (u.hit - dt).max(0.0);
            u.fire -= dt;
            u.respawn -= dt;
        }

        if !self.ended() && self.view_mode == VIEW_PLAY {
            if self.collapse_view() {
                self.units[0].vel = self.units[0].vel.mul((-2.8 * dt).exp());
                let v = self.units[0].vel;
                self.units[0].p = self.units[0].p.add(v.mul(dt));
                self.boost = 0.0;
            } else {
                self.step_player(input, dt);
            }
        }

        if self.flight >= 0.0 || self.view_mode != VIEW_PLAY {
            for i in 1..=self.npc_count {
                self.step_ai(i, dt);
            }
            for i in (self.npc_count + 1)..self.units.len() {
                if self.units[i].live() {
                    self.units[i].q = Quat::from_axis_angle(Vec3::new(0.31, 0.77, 0.12).unit(Vec3::Y), self.time * 0.53);
                }
            }
            self.step_ordnance(dt);

            // Fighter contrails (lightweight ribbons for close fighters)
            if self.timer % 3 == 0 && self.trails.len() < 750 {
                let me_p = self.units[0].p;
                for i in 0..=self.npc_count.min(48) {
                    let u = &self.units[i];
                    if !u.live() {
                        continue;
                    }
                    if i > 0 && u.p.sub(me_p).len_sq() > 1600.0 * 1600.0 {
                        continue;
                    }
                    let back = u.forward().neg();
                    let a = u.p.add(back.mul(4.5 * u.size));
                    let b = a.sub(u.vel.mul(dt * 3.2));
                    let col = if u.team == 1 { Vec3::new(1.5, 0.25, 0.12) } else { Vec3::new(0.18, 0.95, 1.9) };
                    self.trails.push(Trail { a, b, c: col, w: 0.55 * u.size, life: 0.34, ttl: 0.34 });
                }
            }
        }

        self.step_environment(dt);

        // Update particles, trails, debris, shield waves
        self.shock = (self.shock - dt * 1.65).max(0.0);
        for p in &mut self.sparks {
            p.age += dt;
            p.p = p.p.add(p.v.mul(dt));
            if p.kind == 1 || p.kind == 3 || p.kind == 4 {
                p.v = p.v.mul((-dt * 1.2).exp());
            }
        }
        self.sparks.retain(|p| p.age < p.ttl);
        for tr in &mut self.trails {
            tr.life -= dt;
        }
        self.trails.retain(|tr| tr.life > 0.0);
        for d in &mut self.debris {
            d.age += dt;
            d.p = d.p.add(d.v.mul(dt));
        }
        self.debris.retain(|d| d.age < d.ttl);
        for sw in &mut self.shields {
            sw.age += dt;
            if sw.follow_unit >= 0 {
                let ui = sw.follow_unit as usize;
                if ui < self.units.len() && self.units[ui].live() {
                    sw.p = self.units[ui].p;
                    sw.q = self.units[ui].q;
                }
            }
        }
        self.shields.retain(|sw| sw.age < sw.ttl);

        // Objective progress
        if self.view_mode == VIEW_PLAY && !self.ended() {
            if self.run_phase() && self.active() {
                let target_hoop = self.hoops[self.gate_index.min(4)];
                let rad = if self.mission == 1 { 245.0 } else { 195.0 };
                if self.units[0].p.sub(target_hoop).len() < rad {
                    self.part(target_hoop, Vec3::ZERO, Vec3::new(0.18, 1.4, 2.8), 210.0, 0.58, 2);
                    self.gate_index += 1;
                    self.pads -= 1;
                    self.score += 930;
                    self.shield = 100.0;
                    self.fuel = 1.0;
                    self.push_sfx(SFX_BEACON, 0.55, 1.35, 0.0);
                    if self.pads > 0 {
                        self.ping(NOTICE_SIGNAL_COLLECTED, 1.3);
                    }
                }
            }
            if self.friendly <= 0.0 {
                self.finish(false, if self.front() { RESULT_LOST_CONVOY } else { RESULT_LOST_CARRIER });
            } else if self.front() {
                self.change_front();
            } else if (self.phase == PHASE_SCRAMBLE && self.phase_kills >= self.required)
                || ((self.phase == PHASE_BREACH || self.phase == PHASE_DUEL || self.phase == PHASE_SPECIAL) && self.pads <= 0)
            {
                self.next_phase();
            }

            // Record replay snapshots at 12Hz
            self.replay_accum += dt;
            if self.replay_accum >= 1.0 / 12.0 {
                self.replay_accum -= 1.0 / 12.0;
                self.record_replay_frame();
            }
        }
    }

    fn set_camera(&mut self, eye: Vec3, look: Vec3, up: Vec3, fov: f32) {
        self.cam_eye = eye;
        self.cam_fwd = look.sub(eye).unit(Vec3::FWD);
        self.cam_right = self.cam_fwd.cross(up).unit(Vec3::X);
        self.cam_up = self.cam_right.cross(self.cam_fwd);
        self.cam_fov = fov;
        self.cam_view = Mat4::look_at(eye, eye.add(self.cam_fwd), self.cam_up);
        self.cam_proj = if self.use_wgpu_proj {
            Mat4::perspective_wgpu(fov, self.aspect, 0.35, 85000.0)
        } else {
            Mat4::perspective_gl(fov, self.aspect, 0.35, 85000.0)
        };
        self.cam_vp = self.cam_proj.mul(self.cam_view);

        // Build ray-reconstruction matrix for fullscreen sky shader:
        // maps screen NDC (x, y) to world ray direction = fwd + right * x * tan(fov/2) * aspect + up * y * tan(fov/2)
        let half_h = (fov.to_radians() * 0.5).tan();
        let half_w = half_h * self.aspect;
        let rx = self.cam_right.mul(half_w);
        let ry = self.cam_up.mul(half_h);
        let rf = self.cam_fwd;
        self.cam_inv_vp_rot = Mat4 {
            m: [
                rx.x, rx.y, rx.z, 0.0,
                ry.x, ry.y, ry.z, 0.0,
                rf.x, rf.y, rf.z, 0.0,
                0.0, 0.0, 0.0, 1.0,
            ],
        };
    }

    #[inline]
    fn add_light(&mut self, pos: Vec3, col: Vec3, radius: f32) {
        if self.light_count >= 8 || radius <= 0.01 {
            return;
        }
        let i = self.light_count;
        self.lamps[i] = [pos.x, pos.y, pos.z, 1.0 / radius];
        self.flare[i] = [col.x, col.y, col.z, 1.0];
        self.light_count += 1;
    }

    #[inline]
    fn push_instance(&mut self, model: usize, mat: Mat4, heat: f32, livery_code: f32, glow: f32, flash: f32) {
        if model >= MODEL_COUNT {
            return;
        }
        let b = &mut self.inst_buckets[model];
        if b.len() >= 450 * INSTANCE_FLOATS {
            return;
        }
        b.extend_from_slice(&mat.m);
        b.extend_from_slice(&[heat, livery_code, glow, flash]);
    }

    #[inline]
    fn push_fx_ex(
        &mut self,
        p0: Vec3,
        width: f32,
        p1: Vec3,
        kind: f32,
        r: f32,
        g: f32,
        b: f32,
        a: f32,
        u: f32,
        seed: f32,
        ratio: f32,
        alpha_pass: bool,
    ) {
        let buf = if alpha_pass { &mut self.fx_alpha_data } else { &mut self.fx_data };
        let limit = if alpha_pass { 900 } else { 3800 };
        if buf.len() >= limit * FX_FLOATS {
            return;
        }
        buf.extend_from_slice(&[p0.x, p0.y, p0.z, width, p1.x, p1.y, p1.z, kind, r, g, b, a, u, seed, ratio, 0.0]);
    }

    #[inline]
    fn push_fx(&mut self, p0: Vec3, width: f32, p1: Vec3, kind: f32, r: f32, g: f32, b: f32, a: f32) {
        self.push_fx_ex(p0, width, p1, kind, r, g, b, a, 0.0, 0.0, 1.0, false);
    }

    fn push_deflector(&mut self, p: Vec3, q: Quat, scale: Vec3, col: Vec3, contact: Vec3, age_k: f32, kind: f32) {
        if self.deflector_data.len() >= 40 * DEFLECTOR_FLOATS {
            return;
        }
        let mut m = Mat4::from_quat(q);
        for i in 0..3 {
            m.m[i] *= scale.x;
            m.m[4 + i] *= scale.y;
            m.m[8 + i] *= scale.z;
        }
        m.m[12] = p.x;
        m.m[13] = p.y;
        m.m[14] = p.z;
        let inv_rel = q.conjugate().rot_vec(self.cam_eye.sub(p));
        let local_obs = Vec3::new(
            inv_rel.x / scale.x.max(0.01),
            inv_rel.y / scale.y.max(0.01),
            inv_rel.z / scale.z.max(0.01),
        );
        self.deflector_data.extend_from_slice(&m.m);
        self.deflector_data.extend_from_slice(&[col.x, col.y, col.z, age_k]);
        self.deflector_data.extend_from_slice(&[contact.x, contact.y, contact.z, kind]);
        self.deflector_data.extend_from_slice(&[local_obs.x, local_obs.y, local_obs.z, 0.0]);
    }

    fn emit_ship_with_nozzles(&mut self, model: usize, mat: Mat4, size: f32, throttle: f32, heat: f32, flash: f32, hero: bool, livery_idx: i32) {
        let big = model >= MODEL_ARK;
        let livery_val = if hero {
            if livery_idx > 0 {
                0.375 + (livery_idx.clamp(1, 3) as f32) * 0.125
            } else {
                0.0
            }
        } else {
            ((((size * 157.41) as i32 + model as i32).rem_euclid(4)) as f32) * 0.125
        };
        let encoded_model = if model == MODEL_REGENT { 14 } else { model };
        let code = 10.0 + (encoded_model as f32) + livery_val;
        self.push_instance(model, mat, heat, code, 1.0, flash);

        let ship_pos = Vec3::new(mat.m[12], mat.m[13], mat.m[14]);
        let distance = ship_pos.sub(self.cam_eye).len();
        let d_norm = distance / size.max(0.01);
        let close = hero || d_norm < if big { 2400.0 } else { 220.0 };
        let clk = self.clock;

        // Articulated sub-models matching upstream renderer.h
        if model == MODEL_WRAITH && close {
            let m0 = mat.mul(Mat4::translate(Vec3::new(0.0, 0.0, -1.78))).mul(Mat4::rot_z(-1.21 * clk));
            let m1 = mat.mul(Mat4::translate(Vec3::new(0.0, 0.0, 1.57))).mul(Mat4::rot_z(0.82 * clk + 0.588)).mul(Mat4::rot_x(PI));
            self.push_instance(MODEL_PUPIL, m0, heat, 0.088, 1.0, flash);
            self.push_instance(MODEL_PUPIL, m1, heat, 0.088, 1.0, flash);
        }
        if model == MODEL_ARK && d_norm < 4200.0 {
            let dm = mat.mul(Mat4::translate(Vec3::new(-69.0, 156.0, 66.0))).mul(Mat4::rot_y(clk * 0.434));
            self.push_instance(MODEL_UPLINK, dm, heat, 0.027, 1.0, flash);
        }
        if model == MODEL_TRIDENT && d_norm < 4200.0 {
            let dm = mat.mul(Mat4::translate(Vec3::new(0.0, 118.0, 111.0))).mul(Mat4::rot_y(clk * 0.38 + 2.15)).mul(Mat4::scale(Vec3::splat(0.81)));
            self.push_instance(MODEL_UPLINK, dm, heat, 0.027, 1.0, flash);
        }
        if model == MODEL_TENDER && d_norm < 4200.0 {
            let dm = mat.mul(Mat4::translate(Vec3::new(0.0, 119.0, -163.0))).mul(Mat4::rot_y(clk * 0.253)).mul(Mat4::scale(Vec3::splat(0.72)));
            self.push_instance(MODEL_UPLINK, dm, heat, 0.027, 1.0, flash);
        }
        if model == MODEL_REGENT {
            let g0 = mat.mul(Mat4::rot_z(clk * 0.26)).mul(Mat4::rot_x(1.3 + clk * 0.56));
            let g1 = mat.mul(Mat4::rot_z(-clk * 0.71)).mul(Mat4::rot_y(0.74)).mul(Mat4::rot_x(1.16)).mul(Mat4::scale(Vec3::splat(0.78)));
            self.push_instance(MODEL_GIMBAL, g0, 0.0, 0.014, 1.0, 0.0);
            self.push_instance(MODEL_GIMBAL, g1, 0.0, 0.016, 1.0, 0.0);
        }
        if model == MODEL_ORACLE {
            let open = (0.5 + 0.5 * (clk * 1.68).sin()) * 0.32;
            for k in 0..12 {
                let u = clk * 0.31 + (k as f32) * TAU / 12.0;
                let pm = mat.mul(Mat4::rot_z(u)).mul(Mat4::translate(Vec3::new(0.0, open * 40.0, -58.0))).mul(Mat4::rot_x(-open));
                self.push_instance(MODEL_IRIS, pm, 0.0, 0.0063, 1.0, 0.0);
            }
        }

        // Capital ship blinking navigation strobes + horizontal anamorphic lens flares
        if big && d_norm < 4500.0 {
            let mut emit_signal = |loc: Vec3, rate: f32, shift: f32, warm: bool| {
                let pulse = fract(clk * rate + shift);
                let d0 = (pulse - 0.27) * 22.0;
                let d1 = (pulse - 0.412) * 32.0;
                let strength = (-d0 * d0).exp() + (-d1 * d1).exp() * 0.57;
                if strength < 0.03 {
                    return;
                }
                let src = mat.transform_point(loc);
                let col = if warm { Vec3::new(4.8, 0.159, 0.044) } else { Vec3::new(0.052, 2.4, 2.56) };
                self.push_fx_ex(src, size * 18.7, src, 0.0, col.x * strength, col.y * strength, col.z * strength, 1.0, 0.0, 0.0, 1.0, false);
                self.push_fx_ex(src, size * 61.0, src, 6.0, col.x * 0.7 * strength, col.y * 0.7 * strength, col.z * 0.7 * strength, 1.0, 0.0, 0.0, 0.05, false);
            };
            if model == MODEL_ARK {
                emit_signal(Vec3::new(-74.0, 181.0, 50.0), 0.512, 0.3, true);
                emit_signal(Vec3::new(41.0, 66.0, -96.0), 0.68, 0.64, false);
            } else if model == MODEL_TRIDENT {
                emit_signal(Vec3::new(0.0, 148.0, -31.0), 0.39, 0.416, false);
            } else if model == MODEL_REAVER {
                emit_signal(Vec3::new(0.0, 202.0, 117.0), 0.54, 0.193, true);
            } else if model == MODEL_CROWN {
                emit_signal(Vec3::new(0.0, 167.0, 357.0), 0.61, 0.8, true);
            }
        }

        if throttle <= 0.05 {
            return;
        }
        let enemy = (model >= MODEL_WRAITH && model <= MODEL_GOLIATH)
            || model == MODEL_REAVER
            || model == MODEL_ECLIPSE
            || model == MODEL_CROWN
            || model == MODEL_BASTION
            || model == MODEL_ORACLE
            || model == MODEL_REGENT;
        let col = if enemy { Vec3::new(1.0, 0.096, 0.018) } else { Vec3::new(0.046, 0.396, 1.0) };
        let z_dir = Vec3::new(mat.m[8], mat.m[9], mat.m[10]).unit(Vec3::Z);
        let nozzle_count = self.meshes.nozzles[model].len();
        for ni in 0..nozzle_count {
            let nz = self.meshes.nozzles[model][ni];
            let p = mat.transform_point(nz.pos);
            let f = sat(self.cam_eye.sub(p).unit(Vec3::Z).dot(z_dir) * 1.25 + 0.1);
            let r = nz.r * size;
            let k = throttle * (0.94 + 0.067 * (clk * 67.0 + p.x * 0.8).sin());
            let fac = (distance * 0.0028 / r.max(0.01)).max(1.0);
            let glow_s = (0.49 + 0.57 * k) * f / fac.sqrt();
            let p_glow = p.add(z_dir.mul(r * 0.44));
            // Nozzle core glow (k = 0)
            self.push_fx_ex(p_glow, 3.39 * r * fac, p_glow, 0.0, col.x * glow_s, col.y * glow_s, col.z * glow_s, 1.0, 0.0, 0.0, 1.0, false);
            // Horizontal anamorphic flare on close/hero nozzles (k = 6)
            if close && f > 0.05 {
                let p_fl = p.add(z_dir.mul(r * 0.43));
                self.push_fx_ex(p_fl, r * 6.2, p_fl, 6.0, col.x * f * 0.56, col.y * f * 0.56, col.z * f * 0.56, 1.0, 0.0, 0.0, 0.091, false);
            }
            // Supersonic Mach-diamond afterburner plume (k = 2)
            let tail = p.add(z_dir.mul(r * (1.16 + k * 3.71)));
            let p_amp = 1.4 + 0.68 * k;
            self.push_fx_ex(p, r * 1.48, tail, 2.0, col.x * p_amp, col.y * p_amp, col.z * p_amp, 1.0, clk * 2.0, nz.pos.x, 1.0, false);
            // Real-time dynamic point light from hero engines illuminating fuselage & wings
            if hero && f > 0.08 {
                self.add_light(p.add(z_dir.mul(r * 0.83)), col.mul(1.82 * throttle), 3.65 * r);
            }
        }
    }

    fn project_hud(&self, p: Vec3, edge: f32) -> (f32, f32, bool) {
        let q = self.cam_vp.project(p);
        let w = q[3].abs().max(0.001);
        let mut x = q[0] / w;
        let mut y = q[1] / w;
        let seen = q[3] > 0.01 && x.abs() < 1.0 - edge && y.abs() < 1.0 - edge;
        if !seen {
            if q[3] < 0.0 {
                x = -x;
                y = -y;
            }
            let lim = (x.abs() / (1.0 - edge)).max(y.abs() / (1.0 - edge)).max(0.0001);
            x /= lim;
            y /= lim;
        }
        (x, y, seen)
    }

    fn push_marker(&mut self, kind: f32, sx: f32, sy: f32, vis: f32, dist: f32, hp: f32, rad: f32, subtype: f32, flag: f32, model: f32) {
        if self.hud_markers.len() < MAX_MARKERS * MARKER_FLOATS {
            self.hud_markers.extend_from_slice(&[kind, sx, sy, vis, dist, hp, rad, subtype, flag, model]);
        }
    }

    pub fn build_render_lists(&mut self) {
        for b in &mut self.inst_buckets {
            b.clear();
        }
        self.instance_data.clear();
        self.draw_calls.clear();
        self.fx_data.clear();
        self.fx_alpha_data.clear();
        self.deflector_data.clear();
        self.hud_markers.clear();
        self.light_count = 0;
        self.lamps = [[0.0; 4]; 8];
        self.flare = [[0.0; 4]; 8];
        self.slip = 0.0;
        self.exposure = 1.0;

        let sector = match self.view_mode {
            VIEW_GALLERY => self.gallery_sector,
            VIEW_PHOTO => {
                if self.replay_count > 0 {
                    let idx = self.replay_sample_index();
                    self.replay_buf[idx].zone
                } else {
                    self.zone() as i32
                }
            }
            _ => self.zone() as i32,
        };

        // 1. Setup Camera & Populate Scene Instances based on View Mode
        match self.view_mode {
            VIEW_GALLERY => {
                let m = self.gallery_model.min(MODEL_COUNT - 1);
                let bound = self.meshes.ranges[m].bound_radius.max(8.0);
                let dist = self.gallery_dist.clamp(bound * 1.4, bound * 6.5);
                let cp = self.gallery_pitch.cos();
                let eye = Vec3::new(
                    self.gallery_yaw.sin() * cp * dist,
                    self.gallery_pitch.sin() * dist,
                    self.gallery_yaw.cos() * cp * dist,
                );
                self.shadow_focus = Vec3::ZERO;
                self.set_camera(eye, Vec3::ZERO, Vec3::Y, 44.0);
                self.emit_ship_with_nozzles(m, Mat4::IDENTITY, 1.0, 0.92, 0.0, 0.0, m < 3, self.livery);
            }
            VIEW_MENU => {
                let p = Vec3::new(0.0, 146.0, 1335.0);
                let t = self.clock;
                let angle = 0.76 + (t * 0.14).sin() * 0.24;
                let elev = 0.18 + 0.055 * (t * 0.21).cos();
                // Frame hero craft cleanly in the open right 62% viewport on desktop,
                // or centered above the bottom action dock on portrait mobile.
                let (eye, look, fov) = if self.aspect > 1.15 {
                    let shift = if self.aspect > 1.45 { -4.4 } else { -3.3 };
                    (
                        p.add(Vec3::new(-4.5, 2.7, 26.2)),
                        p.add(Vec3::new(shift, -0.55, 0.0)),
                        40.0,
                    )
                } else {
                    (
                        p.add(Vec3::new(-2.2, 3.8, 28.5)),
                        p.add(Vec3::new(0.0, -2.4, 0.0)),
                        44.0,
                    )
                };
                self.shadow_focus = p;
                self.set_camera(eye, look, Vec3::Y, fov);

                let q = Quat::from_axis_angle(Vec3::Y, angle)
                    .mul(Quat::from_axis_angle(Vec3::X, elev))
                    .mul(Quat::from_axis_angle(Vec3::Z, 0.30 + 0.07 * (t * 0.22).sin()));
                self.emit_ship_with_nozzles(self.craft as usize, Mat4::pose(p, q, 0.96), 0.96, 0.95, 0.0, 0.0, true, self.livery);
                self.emit_live_world(false);
            }
            VIEW_CINEMA => {
                let t = self.cinema_time;
                let ang = t * 0.18 + (self.cinema_shot as f32) * 1.2;
                let focus = if self.cinema_shot % 2 == 0 { self.boss } else { self.port };
                let dist = if self.cinema_shot % 2 == 0 { 950.0 } else { 780.0 };
                let eye = focus.add(Vec3::new(ang.cos() * dist, 180.0 + (t * 0.3).sin() * 110.0, ang.sin() * dist));
                self.shadow_focus = focus;
                self.set_camera(eye, focus, Vec3::Y, 50.0);
                self.emit_live_world(false);
            }
            VIEW_PHOTO => {
                if self.replay_count > 0 {
                    let idx = self.replay_sample_index();
                    let snap = self.replay_buf[idx].clone();
                    let focus = match self.photo_subject {
                        1 if snap.ships.len() > 2 && snap.ships[2].live => snap.ships[2].p,
                        2 if snap.ships.len() > 4 && snap.ships[4].live => snap.ships[4].p,
                        3 => snap.ships.iter().skip(1).find(|s| s.live && s.team == 1).map(|s| s.p).unwrap_or(snap.ships[0].p),
                        4 if snap.boss_live => snap.boss_p,
                        _ => snap.ships[0].p,
                    };
                    let cp = self.photo_pitch.cos();
                    let eye = focus.add(Vec3::new(
                        self.photo_yaw.sin() * cp * self.photo_dist,
                        self.photo_pitch.sin() * self.photo_dist,
                        self.photo_yaw.cos() * cp * self.photo_dist,
                    ));
                    self.shadow_focus = focus;
                    self.set_camera(eye, focus, Vec3::Y, self.photo_fov);
                    if snap.boss_live {
                        let bm = BOSS_MODELS[(snap.zone.clamp(0, 3)) as usize];
                        self.emit_ship_with_nozzles(bm, Mat4::pose(snap.boss_p, snap.boss_q, 1.0), 1.0, 1.0, 0.0, 0.0, false, 0);
                    }
                    for (si, s) in snap.ships.iter().enumerate() {
                        if !s.live {
                            continue;
                        }
                        self.emit_ship_with_nozzles(s.model as usize, Mat4::pose(s.p, s.q, s.size), s.size, 1.0, 0.0, s.hit * 4.0, si == 0, self.livery);
                    }
                    for (p, vel, team, homing, owner) in &snap.shots {
                        let dir = vel.unit(Vec3::FWD);
                        let tail = p.sub(dir.mul(if *owner < 0 { 140.0 } else { 44.0 }));
                        let c = if *homing { Vec3::new(4.0, 1.7, 0.4) } else if *team == 1 { Vec3::new(5.0, 0.25, 0.07) } else { Vec3::new(0.2, 3.6, 5.8) };
                        self.push_fx(tail, if *owner < 0 { 4.2 } else { 1.4 }, *p, 1.0, c.x, c.y, c.z, 1.0);
                    }
                    for (idx_sp, (p, c, sz, k, kind)) in snap.sparks.iter().enumerate() {
                        let fade = (1.0 - k).max(0.0);
                        let seed = (idx_sp as f32) * 1.73;
                        if *kind == 3 || *kind == 4 {
                            self.push_fx_ex(*p, *sz * (0.28 + k.sqrt() * 0.95), *p, *kind as f32, 1.0, 1.0, 1.0, 0.92, *k, seed, 1.0, true);
                        } else {
                            let fk = if *kind == 2 { 5.0 } else if *kind == 5 { 6.0 } else { *kind as f32 };
                            let ratio = if *kind == 5 { 0.08 } else { 1.0 };
                            self.push_fx_ex(*p, *sz * (0.4 + k), *p, fk, c.x * fade, c.y * fade, c.z * fade, fade, *k, seed, ratio, false);
                        }
                    }
                } else {
                    self.shadow_focus = self.units[0].p;
                    self.setup_play_camera();
                    self.emit_live_world(true);
                }
            }
            _ => {
                // VIEW_PLAY
                self.shadow_focus = if self.collapse_view() { self.boss } else { self.units[0].p };
                self.setup_play_camera();
                self.emit_live_world(true);
                self.build_hud_data();
            }
        }

        // 2. Flatten instanced draw buckets
        let mut cursor = 0u32;
        for m in 0..MODEL_COUNT {
            let count = (self.inst_buckets[m].len() / INSTANCE_FLOATS) as u32;
            if count > 0 {
                self.instance_data.extend_from_slice(&self.inst_buckets[m]);
                self.draw_calls.extend_from_slice(&[m as u32, cursor, count]);
                cursor += count;
            }
        }

        // 3. Sector celestial & lighting configuration (exact upstream renderer.h lines 106-118)
        let (sun, planet_dir, moon_dir, key_col, fill_col, tint) = match sector {
            1 => (
                Vec3::new(0.79, 0.36, -0.60).unit(Vec3::Y),
                Vec3::new(-0.92, -0.71, -0.70).unit(Vec3::FWD).mul(1.33),
                Vec3::new(0.91, 0.56, -1.0).unit(Vec3::FWD).mul(5.9),
                Vec3::new(2.82, 1.72, 0.94),
                Vec3::new(0.41, 0.176, 0.107),
                Vec3::new(1.04, 0.24, 0.048),
            ),
            2 => (
                Vec3::new(-0.81, 0.21, -0.46).unit(Vec3::Y),
                Vec3::new(0.97, 0.45, -1.21).unit(Vec3::FWD).mul(1.42),
                Vec3::new(-0.4, -1.0, -0.46).unit(Vec3::FWD).mul(1.15),
                Vec3::new(2.86, 2.31, 1.67),
                Vec3::new(0.165, 0.21, 0.43),
                Vec3::new(0.42, 0.21, 0.84),
            ),
            3 => (
                Vec3::new(0.781, 0.338, 0.445).unit(Vec3::Y),
                Vec3::new(-0.498, 0.26, -1.92).unit(Vec3::FWD).mul(2.749),
                Vec3::new(0.86, -0.56, -1.0).unit(Vec3::FWD).mul(6.56),
                Vec3::new(2.471, 2.136, 1.604),
                Vec3::new(0.142, 0.287, 0.391),
                Vec3::new(0.29, 0.81, 0.754),
            ),
            _ => (
                Vec3::new(-0.61, 0.48, -0.66).unit(Vec3::Y),
                Vec3::new(-0.22, -1.0, -0.323).unit(Vec3::FWD).mul(1.054),
                Vec3::new(0.61, 0.33, -1.0).unit(Vec3::FWD).mul(8.9),
                Vec3::new(2.51, 2.05, 1.57),
                Vec3::new(0.134, 0.233, 0.394),
                Vec3::new(0.64, 0.25, 0.137),
            ),
        };

        // 4. Dual Cascaded Shadow Map Matrices (near r=44 around hero/focus, far r=1360 ahead of camera)
        let make_shadow = |center: Vec3, r: f32| -> Mat4 {
            let light_eye = center.add(sun.mul(r * 2.5));
            let view = Mat4::look_at(light_eye, center, Vec3::Y);
            let proj = if self.use_wgpu_proj {
                Mat4::ortho_wgpu(-r, r, -r, r, 0.1, r * 5.0)
            } else {
                Mat4::ortho_gl(-r, r, -r, r, 0.1, r * 5.0)
            };
            proj.mul(view)
        };
        let near_r = if self.view_mode == VIEW_GALLERY {
            self.meshes.ranges[self.gallery_model.min(MODEL_COUNT - 1)].bound_radius.max(18.0) * 1.45
        } else {
            44.0
        };
        let shadow1 = make_shadow(self.shadow_focus, near_r);
        let shadow2 = make_shadow(self.cam_eye.add(self.cam_fwd.mul(511.0)), 1360.0);

        // 5. Project Solar Disk to NDC for depth-masked volumetric god rays & lens optics
        // Directional projection: vp * vec4(sun, 0.0)
        let lamp = [
            self.cam_vp.m[0] * sun.x + self.cam_vp.m[4] * sun.y + self.cam_vp.m[8] * sun.z,
            self.cam_vp.m[1] * sun.x + self.cam_vp.m[5] * sun.y + self.cam_vp.m[9] * sun.z,
            self.cam_vp.m[2] * sun.x + self.cam_vp.m[6] * sun.y + self.cam_vp.m[10] * sun.z,
            self.cam_vp.m[3] * sun.x + self.cam_vp.m[7] * sun.y + self.cam_vp.m[11] * sun.z,
        ];
        let sun_vis = lamp[3] > 0.001 && lamp[0].abs().max(lamp[1].abs()) < lamp[3] * 1.05;
        let (sun_ndc_x, sun_ndc_y) = if lamp[3] > 0.001 {
            (lamp[0] / lamp[3], lamp[1] / lamp[3])
        } else {
            (2.0, 2.0)
        };
        let film = if self.view_mode == VIEW_CINEMA || self.collapse_view() { 1.0 } else { 0.0 };

        // 6. Pack 176 floats (704 bytes = 44 x vec4) into uniform_buf
        self.uniform_buf[0..16].copy_from_slice(&self.cam_vp.m);
        self.uniform_buf[16..32].copy_from_slice(&self.cam_inv_vp_rot.m);
        self.uniform_buf[32..48].copy_from_slice(&shadow1.m);
        self.uniform_buf[48..64].copy_from_slice(&shadow2.m);
        self.uniform_buf[64..68].copy_from_slice(&[self.cam_eye.x, self.cam_eye.y, self.cam_eye.z, self.clock]);
        self.uniform_buf[68..72].copy_from_slice(&[sun.x, sun.y, sun.z, sector as f32]);
        self.uniform_buf[72..76].copy_from_slice(&[planet_dir.x, planet_dir.y, planet_dir.z, self.slip]);
        self.uniform_buf[76..80].copy_from_slice(&[moon_dir.x, moon_dir.y, moon_dir.z, self.exposure]);
        self.uniform_buf[80..84].copy_from_slice(&[key_col.x, key_col.y, key_col.z, self.hurt * if self.shield > 0.0 { 0.45 } else { 1.0 }]);
        self.uniform_buf[84..88].copy_from_slice(&[fill_col.x, fill_col.y, fill_col.z, self.boost * 0.72]);
        self.uniform_buf[88..92].copy_from_slice(&[tint.x, tint.y, tint.z, self.shock]);
        self.uniform_buf[92..96].copy_from_slice(&[self.cam_right.x, self.cam_right.y, self.cam_right.z, self.aspect]);
        self.uniform_buf[96..100].copy_from_slice(&[self.cam_up.x, self.cam_up.y, self.cam_up.z, 0.35]);
        self.uniform_buf[100..104].copy_from_slice(&[sun_ndc_x, sun_ndc_y, if sun_vis { 1.0 } else { 0.0 }, self.light_count as f32]);
        self.uniform_buf[104..108].copy_from_slice(&[1.0, film, self.cam_fov.to_radians(), 0.0]);
        for i in 0..8 {
            self.uniform_buf[108 + i * 4..112 + i * 4].copy_from_slice(&self.lamps[i]);
            self.uniform_buf[140 + i * 4..144 + i * 4].copy_from_slice(&self.flare[i]);
        }
        self.uniform_buf[172..176].copy_from_slice(&[self.view_mode as f32, 0.0, 0.0, 0.0]);
    }

    fn replay_sample_index(&self) -> usize {
        let steps_back = (self.replay_delay * 12.0).round() as usize;
        let clamped = steps_back.min(self.replay_count.saturating_sub(1));
        (self.replay_head + self.replay_buf.len() - 1 - clamped) % self.replay_buf.len()
    }

    fn setup_play_camera(&mut self) {
        let a = &self.units[0];
        let f = self.view.rot_vec(Vec3::FWD);
        let u = self.view.rot_vec(Vec3::Y);
        let r = self.view.rot_vec(Vec3::X);
        let sx = (self.time * 112.4).sin() + (self.time * 71.18).sin();
        let sy = (self.time * 115.7).cos();
        let raw = r.mul(sx).add(u.mul(sy)).mul(self.shake_scale * (0.52 * self.rattle + self.boost * 0.052));

        if self.collapse_view() {
            let k = ease(self.phase_time / 2.35);
            let off = match self.zone() {
                0 => Vec3::new(704.0 - 391.0 * k, 291.0 + k * 72.0, 1288.0 + k * 396.0),
                1 => Vec3::new(-732.0 + 431.0 * k, 169.0 - 230.0 * k, 966.0 + k * 259.0),
                _ => Vec3::new(461.0 - 621.0 * k, 257.0 - 411.0 * k, 1186.0 + k * 163.0),
            };
            self.set_camera(
                self.boss.add(off).add(raw.mul(4.0)),
                self.boss.add(Vec3::Y.mul(34.0 - 91.0 * k)),
                Vec3::Y.add(Vec3::X.mul(0.136 - 0.27 * k)).unit(Vec3::Y),
                52.0 + k * 11.0,
            );
            return;
        }
        if !a.live() {
            let eye = a.p.add(Vec3::new(33.0, 19.0, 64.0)).add(f.mul(a.respawn * 15.0));
            self.set_camera(eye, a.p, Vec3::Y, 62.0);
            return;
        }
        if self.cam_mode == 1 {
            let eye = a.p.add(f.mul(1.8)).add(u.mul(1.85)).add(raw.mul(0.04));
            let look = a.p.add(f.mul(120.0)).add(u.mul(1.85));
            self.set_camera(eye, look, u.add(r.mul(self.bank * 0.35)).unit(Vec3::Y), 72.0 + self.boost * 14.0);
            return;
        }
        let dolly = if self.cam_mode == 2 { 48.0 } else { 35.6 };
        let lift = if self.cam_mode == 2 { 11.1 } else { 8.7 };
        let launch = if self.flight < 0.0 { ease(-self.flight / 2.4) } else { 0.0 };
        if self.front() && self.flight < 0.0 {
            self.slip = 1.0 - ease((self.flight + 1.4) / 0.6);
        }
        let eye = a
            .p
            .sub(f.mul(dolly + self.boost * 3.5 - launch * 6.0))
            .add(u.mul(lift - launch * 3.4))
            .sub(r.mul(self.bank * 1.71))
            .add(raw);
        let look = a.p.add(f.mul(430.0)).add(r.mul(self.bank * 6.0)).add(u.mul(launch * 12.0));
        self.set_camera(eye, look, u.add(r.mul(self.bank * 0.177)).unit(Vec3::Y), 59.0 + self.boost * 14.0 - launch * 10.0);
    }

    fn emit_live_world(&mut self, include_player: bool) {
        if include_player && self.units[0].live() && self.cam_mode != 1 && !self.collapse_view() {
            let p = self.units[0].p;
            let q = self.units[0].q;
            self.emit_ship_with_nozzles(self.craft as usize, Mat4::pose(p, q, 1.0), 1.0, 0.72 + self.boost * 1.5, 0.0, self.hurt * 0.35, true, self.livery);
        }

        // Boss fortress
        if (!self.front() || self.arrived) && (self.phase < PHASE_RETURN || self.phase == PHASE_LOST || self.phase_time < 0.5) {
            let t = if self.phase == PHASE_RETURN || self.phase == PHASE_WIN { self.phase_time } else { 0.0 };
            let bm = BOSS_MODELS[self.zone()];
            let p = self.boss.sub(Vec3::Y.mul(t * t * 10.0));
            let q = self.boss_q.mul(Quat::from_axis_angle(Vec3::Z, t * 0.086));
            self.emit_ship_with_nozzles(bm, Mat4::pose(p, q, 1.0), 1.0, 1.0, (t * 0.33).min(1.0), 0.0, false, 0);
            if !self.is_endless() && self.phase < PHASE_DUEL && !self.front() {
                let cp = self.boss_point(Vec3::new(0.0, 4.0, 4.0));
                self.push_fx(cp, 195.0, cp, 0.0, 0.95, 0.12, 0.05, 0.85);
                self.push_deflector(cp, q, Vec3::splat(255.0), Vec3::new(2.1, 0.24, 0.08), Vec3::Y, self.clock, 3.0);
            }
        }

        // Capital ships, HALO ring, and asteroids
        let props_len = self.props.len();
        for idx in 0..props_len {
            let kind = self.props[idx].kind;
            let r = self.props[idx].r;
            if r <= 0.0 {
                continue;
            }
            let p = self.props[idx].p;
            let sz = self.props[idx].size;
            let mat = self.props[idx].model;
            let dist = p.sub(self.cam_eye).len();
            if kind == MODEL_ROCK {
                if dist / sz > 240.0 {
                    continue;
                }
                self.push_instance(MODEL_ROCK, mat, 0.0, 0.048, 0.0, 0.0);
            } else if kind == MODEL_HALO {
                self.push_instance(MODEL_HALO, mat, 0.0, 10.0 + MODEL_HALO as f32, 1.0, 0.0);
            } else {
                let hp_s = if self.front() && idx < 8 { self.strength(idx) } else { 1.0 };
                let burn = if self.front() && idx < 8 { sat(1.0 - hp_s * 1.4) * 0.5 } else { 0.0 };
                self.emit_ship_with_nozzles(kind, mat, sz, 0.65 * hp_s, burn, 0.0, false, 0);
            }
        }

        // Fighter units & cores
        let n_units = self.units.len();
        for i in 1..n_units {
            if !self.units[i].live() {
                continue;
            }
            let model = self.units[i].model;
            let p = self.units[i].p;
            let q = self.units[i].q;
            let sz = self.units[i].size;
            let hit = self.units[i].hit;
            let stun = self.units[i].stun;
            let marked = self.units[i].marked;
            let hp = self.units[i].hp;
            let max_hp = self.units[i].max_hp;
            if model == MODEL_CORE {
                self.push_instance(MODEL_CORE, Mat4::pose(p, q, sz), 0.15, 10.0 + MODEL_CORE as f32, 1.2, hit * 5.0);
                self.push_fx(p, 118.0 * sz, p, 0.0, 2.2, 0.32, 0.06, 0.95);
            } else {
                let thr = if stun > 0.0 { 0.15 } else { 1.0 };
                let burn = if hp < max_hp * 0.3 { 0.38 } else { 0.0 };
                self.emit_ship_with_nozzles(model, Mat4::pose(p, q, sz), sz, thr, burn, hit * 4.5, false, 0);
                if marked || stun > 0.0 {
                    let c = if stun > 0.0 { Vec3::new(0.18, 1.6, 3.6) } else { Vec3::new(1.3, 0.12, 0.04) };
                    self.push_fx(p, self.units[i].radius() * 3.1, p, 0.0, c.x, c.y, c.z, 0.8);
                }
            }
        }

        // Beacons / Hoops
        if self.run_phase() {
            for j in self.gate_index..5 {
                let p = self.hoops[j];
                let active_hoop = j == self.gate_index;
                let r = if self.mission == 1 { 205.0 } else { 176.0 };
                let mult = if active_hoop { 1.0 } else { 0.22 };
                self.push_fx(p, r, p, 5.0, 0.12 * mult, 2.6 * mult, 4.1 * mult, 0.95 * mult);
                if self.mission == 1 {
                    self.push_instance(MODEL_CORE, Mat4::pose(p, Quat::from_axis_angle(Vec3::Y, self.clock * 1.1), 0.55), 0.0, 10.0 + MODEL_CORE as f32, 1.0, 0.0);
                }
            }
        }

        // Debris
        for idx in 0..self.debris.len() {
            let d = &self.debris[idx];
            let mat = Mat4::pose(d.p, Quat::from_axis_angle(d.axis, d.age * 4.0), d.size);
            let heat = sat(1.0 - d.age);
            self.push_instance(MODEL_DEBRIS, mat, heat, 0.08, 0.0, 0.0);
        }

        // Shots (laser bolts & homing missiles)
        for idx in 0..self.shots.len() {
            let bp = self.shots[idx].p;
            let bvel = self.shots[idx].vel;
            let bage = self.shots[idx].age;
            let bowner = self.shots[idx].owner;
            let bteam = self.shots[idx].team;
            let bhoming = self.shots[idx].homing;
            let large = bowner < 0;
            let dist = bp.sub(self.cam_eye).len();
            let c = if bhoming {
                Vec3::new(4.0, 1.7, 0.39)
            } else if bteam == 1 {
                Vec3::new(5.2, 0.25, 0.07)
            } else if bowner == 0 {
                Vec3::new(0.22, 3.8, 6.2)
            } else {
                Vec3::new(0.18, 1.9, 4.1)
            };
            let vlen = bvel.len().max(1.0);
            let tlen = (bage * vlen).min(if large { 165.0 } else if bowner == 0 { 46.0 } else { 50.0 });
            let tail = bp.sub(bvel.mul(tlen / vlen));
            let base_w: f32 = if large { 4.5 } else if bowner == 0 { 1.1 } else { 1.7 };
            let w = base_w.max(dist * 0.0017);
            self.push_fx(tail, w, bp, 1.0, c.x * 1.4, c.y * 1.4, c.z * 1.4, 1.0);
            if bhoming {
                self.push_fx(bp, 10.5, bp, 0.0, c.x, c.y, c.z, 1.0);
            }
        }

        // Capital & Boss Beams (Traps)
        for idx in 0..self.traps.len() {
            let ep = self.traps[idx].p;
            let eend = self.traps[idx].end;
            let eage = self.traps[idx].age;
            let ekind = self.traps[idx].kind;
            let c = if ekind == 1 { Vec3::new(0.14, 1.9, 4.4) } else { Vec3::new(5.4, 0.28, 0.08) };
            let charging = ekind == 0 && eage < 1.32;
            let power = if charging { 0.24 } else { 1.45 };
            let w = if charging { 6.5 } else if ekind > 0 { 15.0 } else { 52.0 };
            self.push_fx(ep, w, eend, 1.0, c.x * power, c.y * power, c.z * power, 1.0);
            self.push_fx(ep, if ekind > 0 { 48.0 } else { 130.0 }, ep, 0.0, c.x * power, c.y * power, c.z * power, 0.9);
        }

        // Contrails (ribbon kind = 9)
        for idx in 0..self.trails.len() {
            let tr = &self.trails[idx];
            let k = sat(tr.life / tr.ttl.max(0.01));
            self.push_fx(tr.a, tr.w * k, tr.b, 9.0, tr.c.x * k, tr.c.y * k, tr.c.z * k, k * 0.72);
        }

        // Particles: split into ALPHA fire+soot/smoke (k=3,4) & ADDITIVE glows/sparks/rings/flares
        let n_sparks = self.sparks.len();
        for idx in 0..n_sparks {
            let ep = self.sparks[idx].p;
            let ev = self.sparks[idx].v;
            let ec = self.sparks[idx].c;
            let esz = self.sparks[idx].size;
            let eage = self.sparks[idx].age;
            let ettl = self.sparks[idx].ttl;
            let eseed = self.sparks[idx].seed;
            let ekind = self.sparks[idx].kind;
            let k = sat(eage / ettl.max(0.01));
            let inv = 1.0 - k;
            match ekind {
                0 => {
                    let s2 = inv * inv;
                    self.push_fx_ex(ep, esz * (0.45 + k), ep, 0.0, ec.x * s2, ec.y * s2, ec.z * s2, 1.0, k, eseed, 1.0, false);
                    if esz > 24.0 && s2 > 0.2 && ep.sub(self.cam_eye).len_sq() < 1600.0 * 1600.0 {
                        self.add_light(ep, ec.mul(0.55 * s2), esz * 4.5);
                    }
                }
                1 => {
                    let tail = ep.sub(ev.mul(0.068));
                    let w = esz.max(ep.sub(self.cam_eye).len() * 0.0017);
                    self.push_fx_ex(tail, w, ep, 1.0, ec.x * inv, ec.y * inv, ec.z * inv, inv, k, eseed, 1.0, false);
                }
                2 => {
                    // Expanding thin shockwave ring (upstream k = 5)
                    let s2 = inv * inv;
                    self.push_fx_ex(ep, esz * (0.18 + k.sqrt()), ep, 5.0, ec.x * s2, ec.y * s2, ec.z * s2, 1.0, k, eseed, 1.0, false);
                }
                3 => {
                    // Alpha-blended turbulent billowing fire + soot (upstream k = 3)
                    self.push_fx_ex(ep, esz * (0.32 + k.sqrt() * 1.15), ep, 3.0, ec.x, ec.y, ec.z, 0.96, k, eseed, 1.0, true);
                }
                4 => {
                    // Alpha-blended dark trailing soot smoke (upstream k = 4)
                    self.push_fx_ex(ep, esz * (0.42 + k.sqrt() * 1.35), ep, 4.0, ec.x, ec.y, ec.z, 0.72 * inv, k, eseed, 1.0, true);
                }
                _ => {
                    // Horizontal anamorphic explosion flare (upstream k = 6, ratio = 0.075)
                    let s2 = inv * inv;
                    self.push_fx_ex(ep, esz, ep, 6.0, ec.x * s2, ec.y * s2, ec.z * s2, 1.0, k, eseed, 0.075, false);
                }
            }
        }

        // Active deflector shield ripples & EMP pulse spheres
        let n_sh = self.shields.len();
        for idx in 0..n_sh {
            let sw = self.shields[idx].clone();
            let k = sat(sw.age / sw.ttl.max(0.01));
            let scale = if sw.kind == 2 {
                sw.scale.mul(0.08 + 0.92 * k.sqrt())
            } else {
                sw.scale
            };
            self.push_deflector(sw.p, sw.q, scale, sw.color, sw.contact, k, sw.kind as f32);
        }

        // Boost speed lines
        if include_player && self.boost > 0.12 {
            for i in 0..48 {
                let fi = i as f32;
                let z = fract(fi * 0.071 - self.time * 2.8);
                let side = self.cam_up.mul((61.0 * fi).cos()).add(self.cam_right.mul((61.0 * fi).sin()));
                let p = self.cam_eye.add(self.cam_fwd.mul(z * 140.0 + 12.0)).add(side.mul(18.0 + fract(0.343 * fi) * 32.0));
                let q = p.add(self.cam_fwd.mul(16.0));
                self.push_fx(p, 0.16, q, 1.0, 0.45 * self.boost, 0.72 * self.boost, 1.1 * self.boost, 0.75 * self.boost);
            }
        }
    }

    fn build_hud_data(&mut self) {
        let me_p = self.units[0].p;
        let me_fwd = self.units[0].forward();
        let me_hp = self.units[0].hp.max(0.0);
        let me_max_hp = self.units[0].max_hp;
        let me_live = self.units[0].live();
        let me_respawn = self.units[0].respawn.max(0.0);
        let (rx, ry, _) = self.project_hud(me_p.add(me_fwd.mul(1400.0)), 0.04);

        let boss_hp_ratio = if self.phase == PHASE_DUEL && self.pads > 0 {
            let b = &self.units[self.npc_count + 6];
            sat(b.hp / b.max_hp.max(1.0))
        } else {
            0.0
        };

        let (kite_hp_val, kite_dist) = if self.units.len() > 2 {
            let k = &self.units[2];
            (if k.live() { k.hp / k.max_hp.max(1.0) } else { -k.respawn }, k.p.sub(me_p).len())
        } else {
            (1.0, 0.0)
        };
        let (rook_hp_val, rook_dist) = if self.units.len() > 4 {
            let r = &self.units[4];
            (if r.live() { r.hp / r.max_hp.max(1.0) } else { -r.respawn }, r.p.sub(me_p).len())
        } else {
            (1.0, 0.0)
        };

        let max_spd = self.max_speed();
        let is_ended = if self.ended() { 1.0 } else { 0.0 };
        let horizon = self.replay_horizon();
        let is_collapse = if self.collapse_view() { 1.0 } else { 0.0 };
        let boss_dist = me_p.sub(self.boss).len();

        let t = &mut self.hud_telemetry;
        t[0] = self.phase as f32;
        t[1] = self.score as f32;
        t[2] = self.kills as f32;
        t[3] = self.combo as f32;
        t[4] = self.best_combo as f32;
        t[5] = self.stock as f32;
        t[6] = self.wave as f32;
        t[7] = self.phase_kills as f32;
        t[8] = self.required as f32;
        t[9] = self.pads as f32;
        t[10] = self.gate_index as f32;
        t[11] = self.time;
        t[12] = self.phase_time;
        t[13] = self.flight;
        t[14] = self.shield;
        t[15] = me_hp;
        t[16] = me_max_hp;
        t[17] = self.speed;
        t[18] = max_spd;
        t[19] = self.fuel;
        t[20] = self.boost;
        t[21] = self.lock;
        t[22] = self.roll_cd;
        t[23] = if self.craft == 1 { 1.65 } else { 2.73 };
        t[24] = self.pulse_cd;
        t[25] = if self.craft == 2 { 8.5 } else { 11.0 };
        t[26] = self.rocket_cd;
        t[27] = if self.craft == 2 { 3.47 } else { 2.71 };
        t[28] = self.repair_cd;
        t[29] = if self.difficulty == 0 { 14.0 } else { 18.0 };
        t[30] = self.friendly;
        t[31] = self.fleet_hp[0];
        t[32] = self.fleet_hp[1];
        t[33] = self.fleet_hp[2];
        t[34] = self.fleet_hp[3];
        t[35] = self.fleet_down as f32;
        t[36] = self.repairs as f32;
        t[37] = self.wing_order as f32;
        t[38] = self.wing_assists as f32;
        t[39] = kite_hp_val;
        t[40] = kite_dist;
        t[41] = rook_hp_val;
        t[42] = rook_dist;
        t[43] = self.hurt;
        t[44] = self.damage_dir;
        t[45] = self.hit;
        t[46] = self.warning;
        t[47] = self.credits as f32;
        t[48] = self.blink;
        t[49] = self.radio_id as f32;
        t[50] = self.radio_t;
        t[51] = self.notice_id as f32;
        t[52] = self.notice_t;
        t[53] = self.result_id as f32;
        t[54] = is_ended;
        t[55] = boss_hp_ratio;
        t[56] = rx;
        t[57] = ry;
        t[58] = if self.assist_active { 1.0 } else { 0.0 };
        t[59] = horizon;
        t[60] = is_collapse;
        t[61] = if me_live { 1.0 } else { 0.0 };
        t[62] = me_respawn;
        t[63] = boss_dist;

        // Projected markers & radar blips
        let inv_v = self.view.conjugate();
        let mut reg_enemies = 0usize;
        let mut radar_cnt = 0usize;
        let n_units = self.units.len();

        for i in 1..n_units {
            if !self.units[i].live() {
                continue;
            }
            let bp = self.units[i].p;
            let b_marked = self.units[i].marked;
            let b_team = self.units[i].team;
            let b_model = self.units[i].model;
            let b_radius = self.units[i].radius();
            let hp_r = sat(self.units[i].hp / self.units[i].max_hp.max(1.0));
            let chosen = self.target == i as i32 && !self.run_phase() && self.phase < PHASE_RETURN;
            let rel = inv_v.rot_vec(bp.sub(me_p));
            let dist = rel.len();

            // Radar blip (kind = 7)
            if radar_cnt < 90 && (dist < 2200.0 || chosen || b_marked) {
                let qx = rel.x / 1800.0;
                let qy = (rel.z - 0.24 * rel.y) / 1800.0;
                let ql = (qx * qx + qy * qy).sqrt();
                let (rx_r, ry_r) = if ql > 0.94 { (qx / ql * 0.94, qy / ql * 0.94) } else { (qx, qy) };
                let subtype = if b_team == 0 { 0.0 } else if b_marked { 2.0 } else { 1.0 };
                self.push_marker(7.0, rx_r, ry_r, 1.0, dist, hp_r, 0.0, subtype, if chosen { 1.0 } else { 0.0 }, b_model as f32);
                radar_cnt += 1;
            }

            // Wingmen badges (kind = 4 KITE, 5 ROOK)
            if self.wing_order > 0 && self.wing_id(i) && dist < 1660.0 {
                let (sx, sy, seen) = self.project_hud(bp, 0.08);
                if seen {
                    self.push_marker(if i == 2 { 4.0 } else { 5.0 }, sx, sy, 1.0, dist, hp_r, 0.0, 0.0, 0.0, b_model as f32);
                }
            }

            if !chosen && !b_marked && (dist > 1160.0 || b_team == 0 || reg_enemies >= 12) {
                continue;
            }
            let (sx, sy, seen) = self.project_hud(bp, 0.07);
            if chosen {
                let rad_px = (b_radius * 970.0 / dist.max(1.0) + 13.0).clamp(26.0, 96.0);
                let lk = self.lock;
                self.push_marker(0.0, sx, sy, if seen { 1.0 } else { 0.0 }, dist, hp_r, rad_px, b_team as f32, lk, b_model as f32);
                if seen && b_model != MODEL_CORE {
                    let lead_p = Self::lead(&self.units[i], me_p, 1790.0);
                    let (lx, ly, lseen) = self.project_hud(lead_p, 0.04);
                    if lseen {
                        self.push_marker(1.0, lx, ly, 1.0, dist, hp_r, 0.0, 0.0, lk, b_model as f32);
                    }
                }
            } else if seen {
                if b_marked {
                    self.push_marker(2.0, sx, sy, 1.0, dist, hp_r, 14.0, 1.0, 0.0, b_model as f32);
                } else {
                    self.push_marker(3.0, sx, sy, 1.0, dist, hp_r, 8.0, 1.0, 0.0, b_model as f32);
                    reg_enemies += 1;
                }
            }
        }

        // Waypoint for Beacons / Gates / Evacuation (kind = 6)
        if self.run_phase() || self.phase == PHASE_RETURN {
            let dest = if self.run_phase() {
                self.hoops[self.gate_index.min(4)]
            } else {
                me_p.add(me_p.sub(self.boss).unit(Vec3::Z).mul(2000.0))
            };
            let (sx, sy, seen) = self.project_hud(dest, 0.08);
            let d = if self.run_phase() { dest.sub(me_p).len() } else { self.boss.sub(me_p).len() };
            let is_evac = if self.phase == PHASE_RETURN { 1.0 } else { 0.0 };
            self.push_marker(6.0, sx, sy, if seen { 1.0 } else { 0.0 }, d, 1.0, 22.0, is_evac, 0.0, 0.0);
        }
    }
}
