# PERIHELION — WebGPU & Rust/WebAssembly 3D Orbital Fleet Combat

A high-performance browser edition of [ruminotai/perihelion](https://github.com/ruminotai/perihelion), re-engineered with **Rust/WebAssembly**, **WebGPU (WGSL)** + **WebGL2** fallback, **Cloudflare Workers + D1** global rankings, **Fullscreen PWA**, **Light/Dark themes**, **5-language i18n**, and **responsive Mobile/Tablet/PC touch controls**.

- **Play Online (GitHub Pages)**: https://github30.github.io/neon-perihelion/
- **Global Ranking API (Cloudflare Workers + D1)**: https://neon-perihelion-ranking.6j.workers.dev/api/rankings

## Highlights

- **Rust/WASM Core (`crates/perihelion-core`)**: 205-ship orbital fleet combat AI, flight physics, wingmen (`KITE` & `ROOK`), all 5 operations (`BLUE HOUR`, `RED SHIFT`, `LAST LIGHT`, `SABLE LINE`, `AFTERBURN`), 3 playable spacecraft (`KESTREL`, `NEEDLE`, `HARRIER`) with 4 liveries, 19 procedural 3D meshes, and a 10-second rewind replay ring buffer (~85 KB gzipped).
- **WebGPU & WebGL2 Renderers (`src/engine/`)**: Fullscreen procedural planetary shaders (Earth, Mars, Jupiter, Saturn with Cassini rings), instanced PBR hulls, and single-draw-call additive FX.
- **Cloudflare D1 Global Rankings (`worker/`)**: HMAC-SHA256 signed sortie tokens, single-use run IDs, wall-clock duration & score plausibility checks, callsign sanitization, and per-IP rate limiting.
- **Mobile / Tablet / PC Ready**: Multi-touch virtual analog stick + arced combat controls shown automatically on touch devices, zero-break responsive layouts, Light & Dark modes, and Fullscreen PWA offline caching.
- **5 Languages**: Japanese, English, Chinese, Korean, and Vietnamese dropdown with flag icons, auto-detecting browser language.
- **SEO / OGP / AIO / AEO / GEO / LLMO**: Full Open Graph & Twitter Cards, JSON-LD (`VideoGame`, `WebApplication`, `FAQPage`, `HowTo`), `robots.txt`, `sitemap.xml`, `llms.txt`, and `llms-full.txt`.

## Local Development

```bash
rustup target add wasm32-unknown-unknown
npm install
npm run build:wasm
npm run dev
```

## Build Production Bundle

```bash
npm run build
```

## License

MIT License — see [LICENSE](./LICENSE) and [NOTICE.txt](./NOTICE.txt).
