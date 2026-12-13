import { FX_FLOATS, INSTANCE_FLOATS, ModelRange, RendererBackend } from './wasmBridge';

/** Ultra-safe Canvas2D projected renderer used only if both WebGPU and WebGL2 are disabled. */
export class Canvas2DRenderer implements RendererBackend {
  public readonly backendName = 'Canvas2D' as const;
  public readonly useWgpuProjection = false;

  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;

  public constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
  }

  public uploadMeshes(_vertices: Float32Array, _ranges: ModelRange[]): void {
    // Wireframe projection uses instance positions directly
  }

  public resize(width: number, height: number): void {
    this.w = Math.max(1, Math.floor(width));
    this.h = Math.max(1, Math.floor(height));
  }

  public render(
    uniforms: Float32Array,
    instances: Float32Array,
    _drawCalls: Uint32Array,
    fx: Float32Array,
    _fxAlpha?: Float32Array,
    _deflectors?: Float32Array,
  ): void {
    const ctx = this.ctx;
    const sector = Math.round(uniforms[71] ?? 0);
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    if (sector === 1) {
      grad.addColorStop(0, '#070912');
      grad.addColorStop(1, '#26100b');
    } else if (sector === 2) {
      grad.addColorStop(0, '#070a14');
      grad.addColorStop(1, '#1d1812');
    } else if (sector === 3) {
      grad.addColorStop(0, '#060c14');
      grad.addColorStop(1, '#102124');
    } else {
      grad.addColorStop(0, '#040812');
      grad.addColorStop(1, '#0b1e38');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);

    const project = (x: number, y: number, z: number): [number, number, number] | null => {
      const cx = uniforms[0] * x + uniforms[4] * y + uniforms[8] * z + uniforms[12];
      const cy = uniforms[1] * x + uniforms[5] * y + uniforms[9] * z + uniforms[13];
      const cw = uniforms[3] * x + uniforms[7] * y + uniforms[11] * z + uniforms[15];
      if (cw <= 0.5) return null;
      return [(cx / cw * 0.5 + 0.5) * this.w, (0.5 - cy / cw * 0.5) * this.h, cw];
    };

    const instCount = Math.floor(instances.length / INSTANCE_FLOATS);
    for (let i = 0; i < instCount; i++) {
      const o = i * INSTANCE_FLOATS;
      const p = project(instances[o + 12], instances[o + 13], instances[o + 14]);
      if (!p) continue;
      const model = Math.floor(instances[o + 17]) - 10;
      const r = Math.max(2, Math.min(36, (model >= 6 ? 1200 : 120) / p[2]));
      ctx.fillStyle = model >= 3 && model <= 5 ? '#f87171' : model === 15 ? '#fb923c' : '#93c5fd';
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fill();
    }

    const fxCount = Math.floor(fx.length / FX_FLOATS);
    ctx.lineWidth = 2;
    for (let i = 0; i < fxCount; i++) {
      const o = i * FX_FLOATS;
      const p0 = project(fx[o], fx[o + 1], fx[o + 2]);
      if (!p0) continue;
      const r = Math.min(255, Math.floor(fx[o + 8] * 180));
      const g = Math.min(255, Math.floor(fx[o + 9] * 180));
      const b = Math.min(255, Math.floor(fx[o + 10] * 180));
      ctx.strokeStyle = `rgba(${r},${g},${b},0.85)`;
      if (Math.abs(fx[o + 7] - 1.0) < 0.25) {
        const p1 = project(fx[o + 4], fx[o + 5], fx[o + 6]);
        if (p1) {
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.stroke();
        }
      }
    }
  }

  public dispose(): void {
    // Nothing to release
  }
}
