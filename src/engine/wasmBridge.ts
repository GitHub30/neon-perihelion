export const PHASE_SCRAMBLE = 0;
export const PHASE_SPECIAL = 1;
export const PHASE_BREACH = 2;
export const PHASE_DUEL = 3;
export const PHASE_RETURN = 4;
export const PHASE_WIN = 5;
export const PHASE_LOST = 6;

export const VIEW_MENU = 0;
export const VIEW_PLAY = 1;
export const VIEW_PHOTO = 2;
export const VIEW_GALLERY = 3;
export const VIEW_CINEMA = 4;

export const INSTANCE_FLOATS = 20;
export const FX_FLOATS = 16;
export const DEFLECTOR_FLOATS = 28;
export const UNIFORM_FLOATS = 176;
export const HUD_TELEMETRY_LEN = 64;
export const MARKER_FLOATS = 10;

export const BTN_FIRE = 1 << 0;
export const BTN_SECONDARY = 1 << 1;
export const BTN_CHASE = 1 << 2;
export const BTN_ACCEL = 1 << 3;
export const BTN_BRAKE = 1 << 4;
export const BTN_BOOST = 1 << 5;
export const BTN_EVADE = 1 << 6;
export const BTN_PULSE = 1 << 7;
export const BTN_CYCLE = 1 << 8;
export const BTN_REPAIR = 1 << 9;

export interface ModelRange {
  vertexStart: number;
  vertexCount: number;
}

interface PerihelionExports {
  memory: WebAssembly.Memory;
  init_engine(useWgpuProj: number): void;
  set_viewport(aspect: number): void;
  set_settings(camMode: number, shakeScale: number): void;
  set_menu_preview(mission: number, craft: number, livery: number): void;
  start_sortie(mission: number, craft: number, difficulty: number, npcCount: number, livery: number, seed: number): void;
  enter_gallery(model: number, sector: number, livery: number): void;
  control_gallery(dyaw: number, dpitch: number, zoomMult: number, toggleAuto: number): void;
  enter_cinema(mission: number): void;
  cinema_next_sector(): void;
  enter_photo(fromDebrief: number): void;
  exit_photo(): void;
  control_photo(
    dyaw: number,
    dpitch: number,
    zoomMult: number,
    delaySet: number,
    subjectDelta: number,
    togglePlay: number,
    fovSet: number,
  ): void;
  skip_intro(): void;
  order_wing(order: number): void;
  trigger_repair(): void;
  step_frame(dt: number, yaw: number, pitch: number, strafe: number, roll: number, buttonsMask: number): void;
  mesh_vertices_ptr(): number;
  mesh_vertices_float_len(): number;
  mesh_vertex_floats(): number;
  mesh_model_count(): number;
  mesh_model_vertex_start(model: number): number;
  mesh_model_vertex_count(model: number): number;
  uniforms_ptr(): number;
  uniforms_float_len(): number;
  instances_ptr(): number;
  instances_float_len(): number;
  draw_calls_ptr(): number;
  draw_calls_len(): number;
  fx_ptr(): number;
  fx_float_len(): number;
  fx_alpha_ptr(): number;
  fx_alpha_float_len(): number;
  deflectors_ptr(): number;
  deflectors_float_len(): number;
  hud_telemetry_ptr(): number;
  hud_markers_ptr(): number;
  hud_markers_float_len(): number;
  sfx_ptr(): number;
  sfx_float_len(): number;
  clear_sfx(): void;
  get_replay_delay(): number;
  get_replay_horizon(): number;
}

export class WasmBridge {
  private ex: PerihelionExports;
  public readonly modelRanges: ModelRange[] = [];
  public readonly vertexFloats: number;

  private constructor(exports: PerihelionExports, useWgpuProj: boolean) {
    this.ex = exports;
    this.ex.init_engine(useWgpuProj ? 1 : 0);
    this.vertexFloats = this.ex.mesh_vertex_floats();
    const count = this.ex.mesh_model_count();
    for (let i = 0; i < count; i++) {
      this.modelRanges.push({
        vertexStart: this.ex.mesh_model_vertex_start(i),
        vertexCount: this.ex.mesh_model_vertex_count(i),
      });
    }
  }

  public static async load(useWgpuProj: boolean): Promise<WasmBridge> {
    const url = './perihelion_core.wasm';
    let instance: WebAssembly.Instance;
    try {
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        try {
          const out = await WebAssembly.instantiateStreaming(res.clone(), {});
          instance = out.instance;
        } catch {
          const buf = await res.arrayBuffer();
          const out = await WebAssembly.instantiate(buf, {});
          instance = out.instance;
        }
      } else {
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        const out = await WebAssembly.instantiate(buf, {});
        instance = out.instance;
      }
    } catch (err) {
      throw new Error(`Failed to instantiate perihelion_core.wasm: ${String(err)}`);
    }
    return new WasmBridge(instance.exports as unknown as PerihelionExports, useWgpuProj);
  }

  public getMeshVerticesCopy(): Float32Array {
    const ptr = this.ex.mesh_vertices_ptr();
    const len = this.ex.mesh_vertices_float_len();
    return new Float32Array(this.ex.memory.buffer, ptr, len).slice();
  }

  public setViewport(aspect: number): void {
    this.ex.set_viewport(aspect);
  }

  public setSettings(camMode: number, shakeScale: number): void {
    this.ex.set_settings(camMode, shakeScale);
  }

  public setMenuPreview(mission: number, craft: number, livery: number): void {
    this.ex.set_menu_preview(mission, craft, livery);
  }

  public startSortie(mission: number, craft: number, difficulty: number, npcCount: number, livery: number): void {
    const seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
    this.ex.start_sortie(mission, craft, difficulty, npcCount, livery, seed);
  }

  public enterGallery(model: number, sector: number, livery: number): void {
    this.ex.enter_gallery(model, sector, livery);
  }

  public controlGallery(dyaw: number, dpitch: number, zoomMult: number, toggleAuto: boolean): void {
    this.ex.control_gallery(dyaw, dpitch, zoomMult, toggleAuto ? 1 : 0);
  }

  public enterCinema(mission: number): void {
    this.ex.enter_cinema(mission);
  }

  public cinemaNextSector(): void {
    this.ex.cinema_next_sector();
  }

  public enterPhoto(fromDebrief: boolean): void {
    this.ex.enter_photo(fromDebrief ? 1 : 0);
  }

  public exitPhoto(): void {
    this.ex.exit_photo();
  }

  public controlPhoto(
    dyaw: number,
    dpitch: number,
    zoomMult: number,
    delaySet = -1,
    subjectDelta = 0,
    togglePlay = false,
    fovSet = 0,
  ): void {
    this.ex.control_photo(dyaw, dpitch, zoomMult, delaySet, subjectDelta, togglePlay ? 1 : 0, fovSet);
  }

  public skipIntro(): void {
    this.ex.skip_intro();
  }

  public orderWing(order: number): void {
    this.ex.order_wing(order);
  }

  public triggerRepair(): void {
    this.ex.trigger_repair();
  }

  public step(dt: number, yaw: number, pitch: number, strafe: number, roll: number, buttonsMask: number): void {
    this.ex.step_frame(dt, yaw, pitch, strafe, roll, buttonsMask >>> 0);
  }

  public getUniforms(): Float32Array {
    const len = this.ex.uniforms_float_len ? this.ex.uniforms_float_len() : UNIFORM_FLOATS;
    return new Float32Array(this.ex.memory.buffer, this.ex.uniforms_ptr(), len);
  }

  public getInstances(): Float32Array {
    const len = this.ex.instances_float_len();
    return len > 0 ? new Float32Array(this.ex.memory.buffer, this.ex.instances_ptr(), len) : new Float32Array(0);
  }

  public getDrawCalls(): Uint32Array {
    const len = this.ex.draw_calls_len();
    return len > 0 ? new Uint32Array(this.ex.memory.buffer, this.ex.draw_calls_ptr(), len) : new Uint32Array(0);
  }

  public getFx(): Float32Array {
    const len = this.ex.fx_float_len();
    return len > 0 ? new Float32Array(this.ex.memory.buffer, this.ex.fx_ptr(), len) : new Float32Array(0);
  }

  public getFxAlpha(): Float32Array {
    const len = this.ex.fx_alpha_float_len();
    return len > 0 ? new Float32Array(this.ex.memory.buffer, this.ex.fx_alpha_ptr(), len) : new Float32Array(0);
  }

  public getDeflectors(): Float32Array {
    const len = this.ex.deflectors_float_len();
    return len > 0 ? new Float32Array(this.ex.memory.buffer, this.ex.deflectors_ptr(), len) : new Float32Array(0);
  }

  public getHudTelemetry(): Float32Array {
    return new Float32Array(this.ex.memory.buffer, this.ex.hud_telemetry_ptr(), HUD_TELEMETRY_LEN);
  }

  public getHudMarkers(): Float32Array {
    const len = this.ex.hud_markers_float_len();
    return len > 0 ? new Float32Array(this.ex.memory.buffer, this.ex.hud_markers_ptr(), len) : new Float32Array(0);
  }

  public drainSfxEvents(): Float32Array {
    const len = this.ex.sfx_float_len();
    if (len === 0) return new Float32Array(0);
    const copy = new Float32Array(this.ex.memory.buffer, this.ex.sfx_ptr(), len).slice();
    this.ex.clear_sfx();
    return copy;
  }

  public getReplayDelay(): number {
    return this.ex.get_replay_delay();
  }

  public getReplayHorizon(): number {
    return this.ex.get_replay_horizon();
  }
}

export interface RendererBackend {
  readonly backendName: 'WebGPU' | 'WebGL2' | 'Canvas2D';
  readonly useWgpuProjection: boolean;
  readonly isSoftwareGpu?: boolean;
  onTextureUpdated?: () => void;
  uploadMeshes(vertices: Float32Array, ranges: ModelRange[]): void;
  resize(width: number, height: number): void;
  render(
    uniforms: Float32Array,
    instances: Float32Array,
    drawCalls: Uint32Array,
    fxAdd: Float32Array,
    fxAlpha?: Float32Array,
    deflectors?: Float32Array,
  ): void;
  dispose(): void;
}
