mod math;
mod mesh;
mod sim;

use crate::mesh::{MODEL_COUNT, VERTEX_FLOATS};
use crate::sim::{Engine, PilotInput, VIEW_CINEMA, VIEW_GALLERY, VIEW_MENU, VIEW_PHOTO, VIEW_PLAY};
use core::cell::UnsafeCell;

struct GlobalEngine(UnsafeCell<Option<Engine>>);
unsafe impl Sync for GlobalEngine {}

static ENGINE: GlobalEngine = GlobalEngine(UnsafeCell::new(None));

#[inline]
fn eng() -> &'static mut Engine {
    unsafe {
        let slot = &mut *ENGINE.0.get();
        if slot.is_none() {
            *slot = Some(Engine::new());
        }
        slot.as_mut().unwrap()
    }
}

#[no_mangle]
pub extern "C" fn init_engine(use_wgpu_proj: i32) {
    let e = eng();
    e.use_wgpu_proj = use_wgpu_proj != 0;
}

#[no_mangle]
pub extern "C" fn set_viewport(aspect: f32) {
    eng().aspect = aspect.clamp(0.3, 4.0);
}

#[no_mangle]
pub extern "C" fn set_settings(cam_mode: i32, shake_scale: f32) {
    let e = eng();
    e.cam_mode = cam_mode.clamp(0, 2);
    e.shake_scale = shake_scale.clamp(0.0, 1.5);
}

#[no_mangle]
pub extern "C" fn set_menu_preview(mission: i32, craft: i32, livery: i32) {
    let e = eng();
    let changed_zone = e.mission != mission || e.view_mode != VIEW_MENU;
    e.craft = craft.clamp(0, 2);
    e.livery = livery.clamp(0, 3);
    if changed_zone {
        e.init_battle(mission, craft, 1, 36, livery, true, 1629 + (mission as u32) * 19);
    }
    e.view_mode = VIEW_MENU;
}

#[no_mangle]
pub extern "C" fn start_sortie(mission: i32, craft: i32, difficulty: i32, npc_count: i32, livery: i32, seed: u32) {
    eng().init_battle(mission, craft, difficulty, npc_count as usize, livery, false, seed);
}

#[no_mangle]
pub extern "C" fn enter_gallery(model: i32, sector: i32, livery: i32) {
    let e = eng();
    e.view_mode = VIEW_GALLERY;
    e.gallery_model = (model.clamp(0, (MODEL_COUNT as i32) - 1)) as usize;
    e.gallery_sector = sector.clamp(0, 3);
    e.livery = livery.clamp(0, 3);
    let b = e.meshes.ranges[e.gallery_model].bound_radius.max(8.0);
    e.gallery_dist = b * 2.55;
    e.gallery_yaw = 0.68;
    e.gallery_pitch = 0.24;
    e.gallery_auto = true;
}

#[no_mangle]
pub extern "C" fn control_gallery(dyaw: f32, dpitch: f32, zoom_mult: f32, toggle_auto: i32) {
    let e = eng();
    e.gallery_yaw += dyaw;
    e.gallery_pitch = (e.gallery_pitch + dpitch).clamp(-1.35, 1.35);
    if zoom_mult > 0.0 {
        let b = e.meshes.ranges[e.gallery_model].bound_radius.max(8.0);
        e.gallery_dist = (e.gallery_dist * zoom_mult).clamp(b * 1.35, b * 6.5);
    }
    if toggle_auto != 0 {
        e.gallery_auto = !e.gallery_auto;
    }
}

#[no_mangle]
pub extern "C" fn enter_cinema(mission: i32) {
    let e = eng();
    let z = mission.clamp(0, 3);
    e.init_battle(z, e.craft, 1, 96, e.livery, true, 1629 + (z as u32) * 31);
    e.view_mode = VIEW_CINEMA;
    e.cinema_time = 0.0;
    e.cinema_shot = z * 2;
}

#[no_mangle]
pub extern "C" fn cinema_next_sector() {
    let e = eng();
    let next_z = (e.mission + 1) % 4;
    e.init_battle(next_z, e.craft, 1, 96, e.livery, true, 1629 + (next_z as u32) * 31);
    e.view_mode = VIEW_CINEMA;
    e.cinema_time = 0.0;
    e.cinema_shot = next_z * 2;
}

#[no_mangle]
pub extern "C" fn enter_photo(from_debrief: i32) {
    let e = eng();
    e.view_mode = VIEW_PHOTO;
    e.photo_yaw = 0.65;
    e.photo_pitch = 0.25;
    e.photo_dist = 34.0;
    e.photo_fov = 48.0;
    e.photo_subject = 0;
    let h = e.replay_horizon();
    e.replay_delay = if from_debrief != 0 { h } else { 0.0 };
    e.replay_playing = from_debrief != 0 && h > 0.1;
}

#[no_mangle]
pub extern "C" fn exit_photo() {
    eng().view_mode = VIEW_PLAY;
}

#[no_mangle]
pub extern "C" fn control_photo(dyaw: f32, dpitch: f32, zoom_mult: f32, delay_set: f32, subject_delta: i32, toggle_play: i32, fov_set: f32) {
    let e = eng();
    e.photo_yaw += dyaw;
    e.photo_pitch = (e.photo_pitch + dpitch).clamp(-1.38, 1.38);
    if zoom_mult > 0.0 {
        e.photo_dist = (e.photo_dist * zoom_mult).clamp(11.0, 520.0);
    }
    let h = e.replay_horizon();
    if delay_set >= 0.0 {
        e.replay_delay = delay_set.clamp(0.0, h);
    }
    if subject_delta != 0 {
        e.photo_subject = (e.photo_subject + subject_delta + 5) % 5;
        e.photo_dist = if e.photo_subject == 4 { 420.0 } else { 34.0 };
    }
    if toggle_play != 0 {
        if !e.replay_playing && e.replay_delay <= 0.05 {
            e.replay_delay = h;
        }
        e.replay_playing = !e.replay_playing;
    }
    if fov_set > 10.0 {
        e.photo_fov = fov_set.clamp(22.0, 75.0);
    }
}

#[no_mangle]
pub extern "C" fn skip_intro() {
    eng().skip_intro();
}

#[no_mangle]
pub extern "C" fn order_wing(order: i32) {
    eng().order_wing(order);
}

#[no_mangle]
pub extern "C" fn trigger_repair() {
    eng().repair_fleet();
}

#[no_mangle]
pub extern "C" fn step_frame(
    dt: f32,
    yaw: f32,
    pitch: f32,
    strafe: f32,
    roll: f32,
    buttons_mask: u32,
) {
    let e = eng();
    let input = PilotInput {
        yaw,
        pitch,
        strafe,
        roll,
        fire: (buttons_mask & 1) != 0,
        secondary: (buttons_mask & 2) != 0,
        chase: (buttons_mask & 4) != 0,
        accel: (buttons_mask & 8) != 0,
        brake: (buttons_mask & 16) != 0,
        boost: (buttons_mask & 32) != 0,
        evade: (buttons_mask & 64) != 0,
        pulse: (buttons_mask & 128) != 0,
        cycle: (buttons_mask & 256) != 0,
        repair: (buttons_mask & 512) != 0,
    };
    e.step(dt, input);
    e.build_render_lists();
}

// Mesh geometry pointers (uploaded once to GPU)
#[no_mangle]
pub extern "C" fn mesh_vertices_ptr() -> *const f32 {
    eng().meshes.vertices.as_ptr()
}

#[no_mangle]
pub extern "C" fn mesh_vertices_float_len() -> usize {
    eng().meshes.vertices.len()
}

#[no_mangle]
pub extern "C" fn mesh_vertex_floats() -> usize {
    VERTEX_FLOATS
}

#[no_mangle]
pub extern "C" fn mesh_model_count() -> usize {
    MODEL_COUNT
}

#[no_mangle]
pub extern "C" fn mesh_model_vertex_start(model: usize) -> u32 {
    eng().meshes.ranges.get(model).map(|r| r.vertex_start).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn mesh_model_vertex_count(model: usize) -> u32 {
    eng().meshes.ranges.get(model).map(|r| r.vertex_count).unwrap_or(0)
}

// Per-frame render buffer pointers
#[no_mangle]
pub extern "C" fn uniforms_ptr() -> *const f32 {
    eng().uniform_buf.as_ptr()
}

#[no_mangle]
pub extern "C" fn uniforms_float_len() -> usize {
    eng().uniform_buf.len()
}

#[no_mangle]
pub extern "C" fn instances_ptr() -> *const f32 {
    eng().instance_data.as_ptr()
}

#[no_mangle]
pub extern "C" fn instances_float_len() -> usize {
    eng().instance_data.len()
}

#[no_mangle]
pub extern "C" fn draw_calls_ptr() -> *const u32 {
    eng().draw_calls.as_ptr()
}

#[no_mangle]
pub extern "C" fn draw_calls_len() -> usize {
    eng().draw_calls.len()
}

#[no_mangle]
pub extern "C" fn fx_ptr() -> *const f32 {
    eng().fx_data.as_ptr()
}

#[no_mangle]
pub extern "C" fn fx_float_len() -> usize {
    eng().fx_data.len()
}

#[no_mangle]
pub extern "C" fn fx_alpha_ptr() -> *const f32 {
    eng().fx_alpha_data.as_ptr()
}

#[no_mangle]
pub extern "C" fn fx_alpha_float_len() -> usize {
    eng().fx_alpha_data.len()
}

#[no_mangle]
pub extern "C" fn deflectors_ptr() -> *const f32 {
    eng().deflector_data.as_ptr()
}

#[no_mangle]
pub extern "C" fn deflectors_float_len() -> usize {
    eng().deflector_data.len()
}

#[no_mangle]
pub extern "C" fn hud_telemetry_ptr() -> *const f32 {
    eng().hud_telemetry.as_ptr()
}

#[no_mangle]
pub extern "C" fn hud_markers_ptr() -> *const f32 {
    eng().hud_markers.as_ptr()
}

#[no_mangle]
pub extern "C" fn hud_markers_float_len() -> usize {
    eng().hud_markers.len()
}

#[no_mangle]
pub extern "C" fn sfx_ptr() -> *const f32 {
    eng().sfx_events.as_ptr()
}

#[no_mangle]
pub extern "C" fn sfx_float_len() -> usize {
    eng().sfx_events.len()
}

#[no_mangle]
pub extern "C" fn clear_sfx() {
    eng().sfx_events.clear();
}

#[no_mangle]
pub extern "C" fn get_replay_delay() -> f32 {
    eng().replay_delay
}

#[no_mangle]
pub extern "C" fn get_replay_horizon() -> f32 {
    eng().replay_horizon()
}
