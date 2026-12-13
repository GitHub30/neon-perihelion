export type TextureKey =
  | 'plates'
  | 'stencils'
  | 'field'
  | 'stars'
  | 'moon'
  | 'earth_day'
  | 'earth_clouds'
  | 'earth_night'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'saturn_ring';

export const TEXTURE_URLS: Record<TextureKey, string> = {
  plates: './textures/plates.webp',
  stencils: './textures/stencils.webp',
  field: './textures/field.webp',
  stars: './textures/stars_milky_way.webp',
  moon: './textures/moon.webp',
  earth_day: './textures/earth_day.webp',
  earth_clouds: './textures/earth_clouds.webp',
  earth_night: './textures/earth_night.webp',
  mars: './textures/mars.webp',
  jupiter: './textures/jupiter.webp',
  saturn: './textures/saturn.webp',
  saturn_ring: './textures/saturn_ring.webp',
};

const CORE_KEYS: TextureKey[] = ['plates', 'field', 'stencils', 'stars', 'moon'];

const SECTOR_KEYS: Record<number, TextureKey[]> = {
  0: ['earth_day', 'earth_clouds', 'earth_night'],
  1: ['mars'],
  2: ['jupiter'],
  3: ['saturn', 'saturn_ring'],
};

/**
 * Generates a unit UV sphere (56x28 segments, 3 floats per vertex) for hexagonal deflector shields.
 */
export function buildDeflectorSphereVertices(): Float32Array {
  const latSegs = 28;
  const lonSegs = 56;
  const out = new Float32Array(latSegs * lonSegs * 6 * 3);
  const pt = (i: number, j: number): [number, number, number] => {
    const lat = (j / latSegs - 0.5) * Math.PI;
    const lon = (i / lonSegs) * Math.PI * 2;
    const cl = Math.cos(lat);
    return [Math.cos(lon) * cl, Math.sin(lat), Math.sin(lon) * cl];
  };
  let o = 0;
  for (let j = 0; j < latSegs; j++) {
    for (let i = 0; i < lonSegs; i++) {
      const a = pt(i, j);
      const b = pt(i + 1, j);
      const c = pt(i + 1, j + 1);
      const d = pt(i, j + 1);
      out.set(a, o); o += 3;
      out.set(b, o); o += 3;
      out.set(c, o); o += 3;
      out.set(a, o); o += 3;
      out.set(c, o); o += 3;
      out.set(d, o); o += 3;
    }
  }
  return out;
}

/**
 * Progressive, lazy texture streamer.
 * Fetches 0 bytes before engine boot (preserving Lighthouse 100/100/100/100).
 * Streams core PBR/starfield maps and active sector planet maps asynchronously
 * using raw ImageBitmap decode (no premultiplied alpha / no vertical flip) to match
 * upstream stbi_load + equirectangular polar UV conventions identically on WebGPU and WebGL2.
 */
export class TextureStreamer {
  private readonly loaded = new Set<TextureKey>();
  private readonly inflight = new Set<TextureKey>();
  private disposed = false;
  private readonly onBitmap: (key: TextureKey, bitmap: ImageBitmap) => void;

  constructor(onBitmap: (key: TextureKey, bitmap: ImageBitmap) => void) {
    this.onBitmap = onBitmap;
  }

  public requestCoreAndSector(sector: number): void {
    const s = Math.max(0, Math.min(3, sector | 0));
    const keys = [...CORE_KEYS, ...(SECTOR_KEYS[s] ?? SECTOR_KEYS[0])];
    for (const k of keys) {
      this.requestKey(k);
    }
  }

  public requestSector(sector: number): void {
    const s = Math.max(0, Math.min(3, sector | 0));
    const keys = SECTOR_KEYS[s] ?? SECTOR_KEYS[0];
    for (const k of keys) {
      this.requestKey(k);
    }
  }

  private requestKey(key: TextureKey): void {
    if (this.disposed || this.loaded.has(key) || this.inflight.has(key)) return;
    this.inflight.add(key);
    const url = TEXTURE_URLS[key];
    void (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok || this.disposed) return;
        const blob = await res.blob();
        if (this.disposed) return;
        let bmp: ImageBitmap;
        try {
          bmp = await createImageBitmap(blob, {
            imageOrientation: 'none',
            premultiplyAlpha: 'none',
            colorSpaceConversion: 'none',
          });
        } catch {
          bmp = await createImageBitmap(blob);
        }
        if (this.disposed) {
          bmp.close();
          return;
        }
        this.loaded.add(key);
        this.onBitmap(key, bmp);
        bmp.close();
      } catch {
        // Silently keep placeholder texture if offline/unavailable
      } finally {
        this.inflight.delete(key);
      }
    })();
  }

  public dispose(): void {
    this.disposed = true;
  }
}
