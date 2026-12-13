import {
  fetchRankings,
  RankingEntry,
  SessionToken,
  startRankingSession,
  submitRankingScore,
} from '../api/rankingClient';
import { AudioSynth } from '../engine/audioSynth';
import { HudLabels, HudOverlay } from '../engine/hudOverlay';
import {
  BTN_ACCEL,
  BTN_BOOST,
  BTN_BRAKE,
  BTN_CHASE,
  BTN_CYCLE,
  BTN_EVADE,
  BTN_FIRE,
  BTN_PULSE,
  BTN_REPAIR,
  BTN_SECONDARY,
  PHASE_BREACH,
  PHASE_DUEL,
  PHASE_RETURN,
  PHASE_SCRAMBLE,
  PHASE_SPECIAL,
  PHASE_WIN,
  RendererBackend,
  WasmBridge,
} from '../engine/wasmBridge';
import { EN } from '../i18n/locales/en';
import {
  detectBrowserLang,
  LANG_OPTIONS,
  LangCode,
  loadTranslation,
  TranslationPack,
} from '../i18n/types';
import { MobileControls } from './mobileControls';

type AppPage = 'menu' | 'play' | 'pause' | 'debrief' | 'photo' | 'gallery' | 'cinema';

interface PersistedState {
  mission: number;
  craft: number;
  difficulty: number;
  densityIdx: number;
  liveries: [number, number, number];
  highScores: [number, number, number, number, number];
  clears: number;
  sensitivity: number;
  invertY: boolean;
  shake: number;
  volume: number;
  muted: boolean;
  hints: boolean;
  showFps: boolean;
  touchMode: 'auto' | 'on' | 'off';
  callsign: string;
}

const POPULATIONS = [82, 132, 204];
const CRAFT_STATS: [number, number, number][] = [
  [77, 76, 65],
  [100, 100, 46],
  [64, 59, 100],
];
const BOSS_NAMES = ['CROWN', 'BASTION', 'ORACLE', 'REGENT'];
const SHIP_NAMES = ['KESTREL', 'NEEDLE', 'HARRIER', 'WRAITH', 'SCYTHE', 'GOLIATH'];
const STORAGE_KEY = 'perihelion_web_v1';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function defaultPersisted(): PersistedState {
  return {
    mission: 0,
    craft: 0,
    difficulty: 0,
    densityIdx: 2,
    liveries: [0, 0, 0],
    highScores: [0, 0, 0, 0, 0],
    clears: 0,
    sensitivity: 8,
    invertY: false,
    shake: 7,
    volume: 68,
    muted: false,
    hints: true,
    showFps: false,
    touchMode: 'auto',
    callsign: '',
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(min, Math.min(max, n));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class PerihelionApp {
  private lang: LangCode = detectBrowserLang();
  private pack: TranslationPack = EN;
  private theme: 'dark' | 'light' = 'dark';
  private state: PersistedState = defaultPersisted();
  private page: AppPage = 'menu';
  private prevPage: AppPage = 'menu';
  private lastFocusedEl: HTMLElement | null = null;

  private glCanvas: HTMLCanvasElement;
  private hudCanvas: HTMLCanvasElement;
  private hud: HudOverlay;
  private audio = new AudioSynth();
  private mobileControls: MobileControls;

  private wasm: WasmBridge | null = null;
  private renderer: RendererBackend | null = null;
  private engineBootPromise: Promise<void> | null = null;
  private lastMenuRenderMs = 0;
  private menuDirty = true;

  // Input tracking
  private keys = new Set<string>();
  private mouseButtons = new Set<number>();
  private pendingYaw = 0;
  private pendingPitch = 0;
  private oneShotEvade = false;
  private oneShotPulse = false;
  private oneShotCycle = false;
  private oneShotRepair = false;
  private camMode = 0;
  private galleryModel = 0;
  private gallerySector = 0;
  private photoHudVisible = true;
  private photoDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Sortie & Ranking session
  private activeSession: SessionToken | null = null;
  private sortieStartPerf = 0;
  private debriefSubmitted = false;
  private lastSubmittedId: number | null = null;
  private lastSubmittedRank: number | null = null;
  private deferredInstall: BeforeInstallPromptEvent | null = null;

  // Loop & FPS
  private lastFrameMs = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private reducedMotion = false;
  private userExitedFullscreen = false;
  private wasFullscreen = false;
  private orientationLockBlocked = false;
  private landscapeHintDismissed = false;

  public constructor() {
    this.loadPersisted();
    this.theme = this.detectInitialTheme();
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.glCanvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
    this.hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement;
    this.hud = new HudOverlay(this.hudCanvas);
    this.mobileControls = new MobileControls(document.getElementById('mobile-controls')!);

    this.bindUiEvents();
    this.bindFlightInput();
    this.bindPwaEvents();

    if (this.lang === 'en') {
      this.applyTheme(this.theme, false);
      this.syncHangarValues();
      this.updateFullscreenBtn();
    } else {
      this.applyTheme(this.theme, false);
      void this.switchLanguage(this.lang, false);
    }

    // Boot WebGPU/WebGL2 + Rust/WASM seamlessly on first interaction so initial load achieves 0ms TBT
    const onFirstGesture = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('pointermove', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('wheel', onFirstGesture, true);
      void this.bootEngine();
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('pointermove', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('wheel', onFirstGesture, { capture: true, passive: true });

    // Auto-enter landscape fullscreen on the first qualifying user tap/key activation
    const onFirstFullscreenGesture = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('#fullscreen-toggle, #lang-trigger, #lang-dropdown, #theme-toggle, #landscape-hint-close')) {
        return;
      }
      if (e instanceof KeyboardEvent && (e.key === 'Escape' || e.key === 'Tab')) {
        return;
      }
      window.removeEventListener('pointerdown', onFirstFullscreenGesture, true);
      window.removeEventListener('keydown', onFirstFullscreenGesture, true);
      void this.enterLandscapeFullscreen(false);
    };
    window.addEventListener('pointerdown', onFirstFullscreenGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstFullscreenGesture, { capture: true, passive: true });

    // If launched as an installed fullscreen/standalone PWA, lock landscape immediately
    if (window.matchMedia?.('(display-mode: fullscreen), (display-mode: standalone)').matches) {
      void this.lockLandscapeOrientation();
    }
  }

  private get t(): TranslationPack {
    return this.pack;
  }

  private isTouchDevice(): boolean {
    if (this.state.touchMode === 'on') return true;
    if (this.state.touchMode === 'off') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const compactTouch =
      window.innerWidth <= 1024 && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    return coarse || compactTouch;
  }

  private loadPersisted(): void {
    const def = defaultPersisted();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        this.state = def;
        return;
      }
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const livs = Array.isArray(parsed.liveries) && parsed.liveries.length === 3 ? parsed.liveries : def.liveries;
      const scores = Array.isArray(parsed.highScores) && parsed.highScores.length === 5 ? parsed.highScores : def.highScores;
      const touchMode = parsed.touchMode === 'on' || parsed.touchMode === 'off' || parsed.touchMode === 'auto' ? parsed.touchMode : 'auto';
      this.state = {
        mission: clampInt(parsed.mission, 0, 4, def.mission),
        craft: clampInt(parsed.craft, 0, 2, def.craft),
        difficulty: clampInt(parsed.difficulty, 0, 2, def.difficulty),
        densityIdx: clampInt(parsed.densityIdx, 0, 2, def.densityIdx),
        liveries: [
          clampInt(livs[0], 0, 3, 0),
          clampInt(livs[1], 0, 3, 0),
          clampInt(livs[2], 0, 3, 0),
        ],
        highScores: [
          clampInt(scores[0], 0, 9999999, 0),
          clampInt(scores[1], 0, 9999999, 0),
          clampInt(scores[2], 0, 9999999, 0),
          clampInt(scores[3], 0, 9999999, 0),
          clampInt(scores[4], 0, 9999999, 0),
        ],
        clears: clampInt(parsed.clears, 0, 31, 0),
        sensitivity: clampInt(parsed.sensitivity, 1, 20, def.sensitivity),
        invertY: Boolean(parsed.invertY),
        shake: clampInt(parsed.shake, 0, 10, def.shake),
        volume: clampInt(parsed.volume, 0, 100, def.volume),
        muted: Boolean(parsed.muted),
        hints: parsed.hints === undefined ? def.hints : Boolean(parsed.hints),
        showFps: Boolean(parsed.showFps),
        touchMode,
        callsign: typeof parsed.callsign === 'string' ? parsed.callsign.slice(0, 20) : '',
      };
    } catch {
      this.state = def;
    }
  }

  private savePersisted(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors
    }
  }

  private detectInitialTheme(): 'dark' | 'light' {
    try {
      const saved = localStorage.getItem('perihelion_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore
    }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  private applyTheme(next: 'dark' | 'light', save = true): void {
    this.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'dark' ? '#060b14' : '#eef2f7');
    }
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      const label = next === 'dark' ? this.t.themeLight : this.t.themeDark;
      btn.setAttribute('aria-label', label);
      btn.title = label;
      btn.innerHTML =
        next === 'dark'
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
    if (save) {
      try {
        localStorage.setItem('perihelion_theme', next);
      } catch {
        // Ignore
      }
    }
  }

  private async switchLanguage(code: LangCode, save = true): Promise<void> {
    const loaded = await loadTranslation(code);
    this.lang = code;
    this.pack = loaded;
    this.applyLanguageDom(code, save);
  }

  private applyLanguageDom(code: LangCode, save: boolean): void {
    document.documentElement.lang = code;
    document.title = this.t.docTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', this.t.docDesc);

    if (save) {
      try {
        localStorage.setItem('perihelion_lang', code);
      } catch {
        // Ignore
      }
    }

    // Update language dropdown trigger & options
    const opt = LANG_OPTIONS.find((o) => o.code === code) || LANG_OPTIONS[0];
    const trigger = document.getElementById('lang-trigger');
    if (trigger) {
      trigger.setAttribute('aria-label', `${this.t.langLabel}: ${opt.nativeName}`);
      trigger.innerHTML = `${opt.flagSvg}<span>${opt.nativeName}</span><svg class="lang-chevron" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd"/></svg>`;
    }
    document.querySelectorAll<HTMLButtonElement>('.lang-option').forEach((el) => {
      el.setAttribute('aria-selected', el.dataset.lang === code ? 'true' : 'false');
    });

    // Update static localized DOM bindings
    const setTxt = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('hero-kicker-text', this.t.subtitle);
    setTxt('hero-desc', this.t.heroDesc);
    setTxt('lbl-operation', this.t.operationLabel);
    setTxt('lbl-craft', this.t.craftLabel);
    setTxt('lbl-difficulty', this.t.difficultyLabel);
    setTxt('lbl-fleet', this.t.fleetScaleLabel);
    setTxt('lbl-livery', this.t.liveryLabel);
    setTxt('btn-launch-text', this.t.launchSortie);
    setTxt('btn-rank-hangar', this.t.ranking);
    setTxt('btn-rank-top-label', this.t.ranking);
    setTxt('btn-cinema', this.t.cinema);
    setTxt('btn-archive', this.t.archive);
    setTxt('btn-manual', this.t.manual);
    setTxt('btn-options', this.t.options);
    setTxt('btn-install-label', this.t.installPwa);
    setTxt('lbl-stat-speed', this.t.statSpeed);
    setTxt('lbl-stat-turn', this.t.statTurn);
    setTxt('lbl-stat-armor', this.t.statArmor);
    setTxt('fq-cam', this.t.flightBar.camera);
    setTxt('fq-photo', this.t.flightBar.photo);
    setTxt('fq-pause', this.t.flightBar.pause);
    setTxt('fq-skip', this.t.flightBar.skip);

    // Update fleet scale unit labels in place
    document.querySelectorAll<HTMLButtonElement>('#fleet-selector [data-pop]').forEach((b) => {
      const idx = Number(b.dataset.pop);
      const span = b.querySelector('span');
      if (span && POPULATIONS[idx] !== undefined) {
        span.textContent = `${POPULATIONS[idx] + 1} ${this.t.shipsUnit}`;
      }
    });

    this.mobileControls.setLabels(this.t.mobile);
    this.applyTheme(this.theme, false);
    this.syncHangarValues();
    this.updateFullscreenBtn();

    // Update below-the-fold info section asynchronously so it never blocks interactive frames
    const scheduleInfo = () => this.renderInfoSection();
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (typeof ric === 'function') {
      ric(scheduleInfo);
    } else {
      globalThis.setTimeout(scheduleInfo, 0);
    }
  }

  private bootEngine(): Promise<void> {
    if (this.engineBootPromise) return this.engineBootPromise;
    const yieldSlice = () => new Promise<void>((r) => window.setTimeout(r, 0));
    this.engineBootPromise = (async () => {
      let backend: RendererBackend | null = null;
      if (typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu) {
        const { WebGpuRenderer } = await import('../engine/webgpuRenderer');
        backend = await WebGpuRenderer.create(this.glCanvas);
      }
      if (!backend) {
        const { WebGl2Renderer } = await import('../engine/webgl2Renderer');
        backend = WebGl2Renderer.create(this.glCanvas);
      }
      if (!backend) {
        const { Canvas2DRenderer } = await import('../engine/canvas2dFallback');
        backend = new Canvas2DRenderer(this.glCanvas);
      }
      this.renderer = backend;
      backend.onTextureUpdated = () => {
        this.menuDirty = true;
      };
      document.body.classList.toggle('is-soft-gpu', Boolean(backend.isSoftwareGpu));

      const badge = document.getElementById('engine-badge');
      if (badge) {
        badge.textContent = `${backend.backendName} HDR · Rust/WASM`;
      }

      await yieldSlice();
      try {
        this.wasm = await WasmBridge.load(backend.useWgpuProjection);
        await yieldSlice();
        const verts = this.wasm.getMeshVerticesCopy();
        backend.uploadMeshes(verts, this.wasm.modelRanges);
        this.wasm.setSettings(this.camMode, this.state.shake * 0.1);
        this.wasm.setMenuPreview(this.state.mission, this.state.craft, this.state.liveries[this.state.craft]);
        this.menuDirty = true;
        this.handleResize();
        this.lastFrameMs = performance.now();
        requestAnimationFrame((now) => this.tickLoop(now));
      } catch {
        if (badge) badge.textContent = 'Engine Ready';
      }
    })();
    return this.engineBootPromise;
  }

  private handleResize(): void {
    const stage = document.getElementById('viewport-stage');
    const cssW = stage ? stage.clientWidth : window.innerWidth;
    const cssH = this.page === 'menu' ? Math.max(window.innerHeight, stage?.clientHeight || window.innerHeight) : window.innerHeight;
    const rawDpr = window.devicePixelRatio || 1;
    const soft = Boolean(this.renderer?.isSoftwareGpu);
    let dpr = Math.min(rawDpr, 2.0);
    if (soft) {
      const capW = this.page === 'play' ? 1024 : 1280;
      dpr = Math.min(1.0, capW / Math.max(1, cssW));
    } else if (cssW * dpr > 3840) {
      dpr = 3840 / cssW;
    }
    const pw = Math.max(1, Math.floor(cssW * dpr));
    const ph = Math.max(1, Math.floor(cssH * dpr));

    if (this.glCanvas.width !== pw || this.glCanvas.height !== ph) {
      this.glCanvas.width = pw;
      this.glCanvas.height = ph;
    }
    this.renderer?.resize(pw, ph);
    this.hud.resize(cssW, cssH, Math.min(rawDpr, 2));
    this.wasm?.setViewport(cssW / Math.max(1, cssH));
    this.menuDirty = true;
  }

  private bindUiEvents(): void {
    window.addEventListener('resize', () => this.handleResize());

    // Language Dropdown (Accessible ARIA listbox + keyboard nav)
    const langTrigger = document.getElementById('lang-trigger')!;
    const langMenu = document.getElementById('lang-dropdown')!;
    langMenu.innerHTML = LANG_OPTIONS.map(
      (o) =>
        `<button type="button" class="lang-option" role="option" data-lang="${o.code}" aria-selected="${o.code === this.lang}">${o.flagSvg}<span>${o.nativeName}</span></button>`,
    ).join('');

    const closeLang = () => {
      langMenu.hidden = true;
      langTrigger.setAttribute('aria-expanded', 'false');
    };

    langTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = langMenu.hidden;
      langMenu.hidden = !open;
      langTrigger.setAttribute('aria-expanded', String(open));
      if (open) {
        const active = langMenu.querySelector<HTMLButtonElement>('[aria-selected="true"]');
        active?.focus();
      }
    });

    langMenu.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.lang-option');
      if (!btn || !btn.dataset.lang) return;
      void this.switchLanguage(btn.dataset.lang as LangCode, true);
      closeLang();
      langTrigger.focus();
    });

    langMenu.addEventListener('keydown', (e) => {
      const items = Array.from(langMenu.querySelectorAll<HTMLButtonElement>('.lang-option'));
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') {
        closeLang();
        langTrigger.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      }
    });

    document.addEventListener('click', (e) => {
      if (!langMenu.hidden && !langMenu.contains(e.target as Node) && !langTrigger.contains(e.target as Node)) {
        closeLang();
      }
    });

    // Event delegation for Hangar configuration selectors (avoids innerHTML rebuilds)
    document.getElementById('op-selector')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-op]');
      if (!btn) return;
      this.state.mission = clampInt(Number(btn.dataset.op), 0, 4, 0);
      this.savePersisted();
      this.syncHangarValues();
      this.wasm?.setMenuPreview(this.state.mission, this.state.craft, this.state.liveries[this.state.craft]);
      this.menuDirty = true;
    });

    document.getElementById('craft-selector')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-craft]');
      if (!btn) return;
      this.state.craft = clampInt(Number(btn.dataset.craft), 0, 2, 0);
      this.savePersisted();
      this.syncHangarValues();
      this.wasm?.setMenuPreview(this.state.mission, this.state.craft, this.state.liveries[this.state.craft]);
      this.menuDirty = true;
    });

    document.getElementById('diff-selector')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-diff]');
      if (!btn) return;
      this.state.difficulty = clampInt(Number(btn.dataset.diff), 0, 2, 0);
      this.savePersisted();
      this.syncHangarValues();
    });

    document.getElementById('fleet-selector')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pop]');
      if (!btn) return;
      this.state.densityIdx = clampInt(Number(btn.dataset.pop), 0, 2, 2);
      this.savePersisted();
      this.syncHangarValues();
    });

    document.getElementById('livery-swatches')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-liv]');
      if (!btn) return;
      this.state.liveries[this.state.craft] = clampInt(Number(btn.dataset.liv), 0, 3, 0);
      this.savePersisted();
      this.syncHangarValues();
      this.wasm?.setMenuPreview(this.state.mission, this.state.craft, this.state.liveries[this.state.craft]);
      this.menuDirty = true;
    });

    // Theme toggle
    document.getElementById('theme-toggle')?.addEventListener('click', () => {
      this.applyTheme(this.theme === 'dark' ? 'light' : 'dark', true);
    });

    // Fullscreen & screen orientation handlers
    document.getElementById('fullscreen-toggle')?.addEventListener('click', () => {
      this.toggleFullscreen();
    });
    document.getElementById('landscape-hint-fs')?.addEventListener('click', () => {
      void this.enterLandscapeFullscreen(true);
    });
    document.getElementById('landscape-hint-close')?.addEventListener('click', () => {
      this.landscapeHintDismissed = true;
      this.updateOrientationHint();
    });

    const onFullscreenOrOrient = () => {
      const isFs = this.isFullscreenActive();
      if (this.wasFullscreen && !isFs) {
        this.userExitedFullscreen = true;
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Ignore unlock errors on unsupported browsers
        }
      }
      this.wasFullscreen = isFs;
      this.updateFullscreenBtn();
      this.updateOrientationHint();
      this.handleResize();
      window.setTimeout(() => {
        this.updateOrientationHint();
        this.handleResize();
      }, 160);
    };
    document.addEventListener('fullscreenchange', onFullscreenOrOrient);
    document.addEventListener('webkitfullscreenchange', onFullscreenOrOrient);
    window.addEventListener('orientationchange', onFullscreenOrOrient);
    screen.orientation?.addEventListener?.('change', onFullscreenOrOrient);

    // Top Ranking & Hangar Ranking buttons
    document.getElementById('btn-rank-top')?.addEventListener('click', () => this.openLeaderboardModal());
    document.getElementById('btn-rank-hangar')?.addEventListener('click', () => this.openLeaderboardModal());

    // Hangar primary actions
    document.getElementById('btn-launch')?.addEventListener('click', () => this.startSortie());
    document.getElementById('btn-cinema')?.addEventListener('click', () => this.enterCinemaMode());
    document.getElementById('btn-archive')?.addEventListener('click', () => this.enterGalleryMode());
    document.getElementById('btn-manual')?.addEventListener('click', () => this.openGuideModal());
    document.getElementById('btn-options')?.addEventListener('click', () => this.openOptionsModal());

    // Active flight quick bar
    document.getElementById('fq-cam')?.addEventListener('click', () => {
      this.camMode = (this.camMode + 1) % 3;
      this.wasm?.setSettings(this.camMode, this.state.shake * 0.1);
    });
    document.getElementById('fq-photo')?.addEventListener('click', () => this.enterPhotoMode(false));
    document.getElementById('fq-pause')?.addEventListener('click', () => this.pauseSortie());
    document.getElementById('fq-skip')?.addEventListener('click', () => this.wasm?.skipIntro());

    // Brand link returns to hangar if in gallery/cinema
    document.getElementById('brand-link')?.addEventListener('click', (e) => {
      if (this.page !== 'menu') {
        e.preventDefault();
        if (this.page === 'play') {
          this.pauseSortie();
        } else {
          this.returnToMenu();
        }
      }
    });
  }

  private bindPwaEvents(): void {
    const installBtn = document.getElementById('btn-install-pwa');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstall = e as BeforeInstallPromptEvent;
      if (installBtn) installBtn.hidden = false;
    });
    installBtn?.addEventListener('click', async () => {
      if (!this.deferredInstall) return;
      await this.deferredInstall.prompt();
      await this.deferredInstall.userChoice;
      this.deferredInstall = null;
      installBtn.hidden = true;
    });
  }

  private isFullscreenActive(): boolean {
    const doc = document as Document & { webkitFullscreenElement?: Element; msFullscreenElement?: Element };
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
  }

  private async lockLandscapeOrientation(): Promise<void> {
    const orient = screen.orientation as (ScreenOrientation & { lock?: (mode: string) => Promise<void> }) | undefined;
    if (!orient || typeof orient.lock !== 'function') {
      this.orientationLockBlocked = true;
      this.updateOrientationHint();
      return;
    }
    try {
      await orient.lock('landscape');
      this.orientationLockBlocked = false;
    } catch {
      try {
        await orient.lock('landscape-primary');
        this.orientationLockBlocked = false;
      } catch {
        this.orientationLockBlocked = true;
      }
    }
    this.updateOrientationHint();
  }

  private async enterLandscapeFullscreen(force = false): Promise<void> {
    if (!force && this.userExitedFullscreen) return;
    if (force) {
      this.userExitedFullscreen = false;
      this.landscapeHintDismissed = false;
    }
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!this.isFullscreenActive()) {
      try {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen({ navigationUI: 'hide' });
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
      } catch {
        // Ignore browser-blocked fullscreen (e.g. iOS Safari non-PWA or restricted frame)
      }
    }
    await this.lockLandscapeOrientation();
    this.wasFullscreen = this.isFullscreenActive();
    this.updateFullscreenBtn();
    this.updateOrientationHint();
    this.handleResize();
    window.setTimeout(() => {
      this.updateOrientationHint();
      this.handleResize();
    }, 160);
  }

  private toggleFullscreen(): void {
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> };
    if (!this.isFullscreenActive()) {
      void this.enterLandscapeFullscreen(true);
    } else {
      this.userExitedFullscreen = true;
      try {
        screen.orientation?.unlock?.();
      } catch {
        // Ignore unlock errors on unsupported browsers
      }
      void (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.())?.catch(() => {});
    }
  }

  private updateFullscreenBtn(): void {
    const btn = document.getElementById('fullscreen-toggle');
    if (btn) {
      const isFs = this.isFullscreenActive();
      const label = isFs ? this.t.exitFullscreen : this.t.fullscreen;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    const hintText = document.getElementById('landscape-hint-text');
    if (hintText) hintText.textContent = this.t.rotateLandscape;
    const hintFs = document.getElementById('landscape-hint-fs');
    if (hintFs) hintFs.textContent = this.t.fullscreen;
  }

  private updateOrientationHint(): void {
    const hint = document.getElementById('landscape-hint');
    if (!hint) return;
    const isPortrait = window.innerHeight > window.innerWidth + 10;
    const isImmersive = this.page !== 'menu';
    const shouldShow =
      isImmersive &&
      this.isTouchDevice() &&
      isPortrait &&
      !this.landscapeHintDismissed &&
      (!this.isFullscreenActive() || this.orientationLockBlocked);
    hint.hidden = !shouldShow;
  }

  private syncHangarValues(): void {
    document.querySelectorAll<HTMLButtonElement>('#op-selector [data-op]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.op) === this.state.mission));
    });
    document.querySelectorAll<HTMLButtonElement>('#craft-selector [data-craft]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.craft) === this.state.craft));
    });
    document.querySelectorAll<HTMLButtonElement>('#diff-selector [data-diff]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.diff) === this.state.difficulty));
    });
    document.querySelectorAll<HTMLButtonElement>('#fleet-selector [data-pop]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.pop) === this.state.densityIdx));
    });
    const curLiv = this.state.liveries[this.state.craft];
    document.querySelectorAll<HTMLButtonElement>('#livery-swatches [data-liv]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.liv) === curLiv));
    });

    const m = this.t.missions[this.state.mission];
    const sectorEl = document.getElementById('mission-sector');
    const briefEl = document.getElementById('mission-brief');
    const bestEl = document.getElementById('mission-best');
    if (sectorEl) sectorEl.textContent = `${m.code} ${m.name} — ${m.sector}`;
    if (briefEl) briefEl.textContent = m.brief;
    if (bestEl) {
      const best = this.state.highScores[this.state.mission];
      const cleared = (this.state.clears & (1 << this.state.mission)) !== 0;
      bestEl.innerHTML = `${escapeHtml(this.t.bestScore)}: ${String(best).padStart(7, '0')}${cleared ? `<span class="cleared-pill">${escapeHtml(this.t.clearedBadge)}</span>` : ''}`;
    }

    const c = this.t.crafts[this.state.craft];
    const stats = CRAFT_STATS[this.state.craft];
    const setTxt = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('craft-spec-name', c.name);
    setTxt('craft-spec-code', `A-0${this.state.craft + 1}`);
    setTxt('craft-spec-role', c.role);
    setTxt('craft-spec-desc', c.desc);
    const setBar = (barId: string, valId: string, pct: number) => {
      const bar = document.getElementById(barId);
      const val = document.getElementById(valId);
      if (bar) bar.style.width = `${pct}%`;
      if (val) val.textContent = `${pct}`;
    };
    setBar('bar-speed', 'val-speed', stats[0]);
    setBar('bar-turn', 'val-turn', stats[1]);
    setBar('bar-armor', 'val-armor', stats[2]);
  }

  private renderInfoSection(): void {
    const el = document.getElementById('info-section');
    if (!el) return;
    const info = this.t.info;
    el.innerHTML = `
      <div class="info-container">
        <h2 class="info-heading">${escapeHtml(info.heading)}</h2>
        <div>
          <h3 class="info-subhead">${escapeHtml(info.opsHeading)}</h3>
          <div class="info-cards-grid">
            ${this.t.missions
              .map(
                (m) => `
              <article class="info-card">
                <h3>${escapeHtml(m.code)} ${escapeHtml(m.name)}</h3>
                <div class="card-meta">${escapeHtml(m.sector)}</div>
                <p>${escapeHtml(m.brief)}</p>
              </article>`,
              )
              .join('')}
          </div>
        </div>
        <div>
          <h3 class="info-subhead">${escapeHtml(info.craftsHeading)}</h3>
          <div class="info-cards-grid">
            ${this.t.crafts
              .map(
                (c, i) => `
              <article class="info-card">
                <h3>A-0${i + 1} ${escapeHtml(c.name)}</h3>
                <div class="card-meta">${escapeHtml(c.role)}</div>
                <p>${escapeHtml(c.desc)}</p>
              </article>`,
              )
              .join('')}
          </div>
        </div>
        <div>
          <h3 class="info-subhead">${escapeHtml(info.techHeading)}</h3>
          <article class="info-card"><p>${escapeHtml(info.techBody)}</p></article>
        </div>
        <div>
          <h3 class="info-subhead">${escapeHtml(info.faqHeading)}</h3>
          <div class="faq-list">
            ${info.faqs
              .map(
                (f) => `
              <details class="faq-item">
                <summary>${escapeHtml(f.q)}</summary>
                <p>${escapeHtml(f.a)}</p>
              </details>`,
              )
              .join('')}
          </div>
        </div>
        <footer class="site-footer">
          <div>
            <strong>${escapeHtml(info.creditsHeading)}:</strong> ${escapeHtml(info.creditsBody)}
          </div>
          <div>
            <a href="https://github.com/ruminotai/perihelion" target="_blank" rel="noopener noreferrer">ruminotai/perihelion</a> ·
            <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener noreferrer">Solar System Scope (CC BY 4.0)</a> ·
            <a href="https://github.com/GitHub30/neon-perihelion" target="_blank" rel="noopener noreferrer">GitHub30/neon-perihelion</a> ·
            <a href="./llms.txt">llms.txt</a>
          </div>
        </footer>
      </div>
    `;
  }

  private setPageVisibility(next: AppPage): void {
    this.page = next;
    const isImmersive = next !== 'menu';
    document.body.classList.toggle('is-immersive', isImmersive);
    document.body.classList.toggle('is-playing', next === 'play');

    document.getElementById('hangar-overlay')!.hidden = next !== 'menu';
    document.getElementById('info-section')!.hidden = next !== 'menu';
    document.getElementById('flight-quick-bar')!.hidden = next !== 'play';
    document.getElementById('mobile-controls')!.hidden = next !== 'play' || !this.isTouchDevice();
    document.getElementById('mode-toolbar')!.hidden = !(next === 'photo' || next === 'gallery' || next === 'cinema');

    if (next !== 'play') {
      this.hud.clear();
      this.mobileControls.reset();
      if (document.pointerLockElement === this.glCanvas) {
        document.exitPointerLock?.();
      }
      this.audio.updateEngine(0, 0, false);
    }
    this.updateOrientationHint();
    this.handleResize();
  }

  private startSortie(): void {
    void this.enterLandscapeFullscreen(true);
    this.audio.unlock();
    this.audio.setVolume(this.state.volume * 0.01, this.state.muted);
    this.closeModal();
    this.debriefSubmitted = false;
    this.lastSubmittedRank = null;
    this.activeSession = null;
    this.sortieStartPerf = performance.now();

    const fleetCount = POPULATIONS[this.state.densityIdx];
    const startNow = () => {
      if (!this.wasm) return;
      this.wasm.startSortie(
        this.state.mission,
        this.state.craft,
        this.state.difficulty,
        fleetCount,
        this.state.liveries[this.state.craft],
      );
      this.setPageVisibility('play');
      // Request Cloudflare HMAC-signed run session asynchronously
      void startRankingSession(this.state.mission, this.state.craft, this.state.difficulty, fleetCount + 1).then(
        (tok) => {
          this.activeSession = tok;
        },
      );
    };

    if (this.wasm) {
      startNow();
    } else {
      void this.bootEngine().then(startNow);
    }
  }

  private pauseSortie(): void {
    if (this.page !== 'play') return;
    this.setPageVisibility('pause');
    this.openModal(`
      <div class="modal-card modal-sm" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <div class="modal-head">
          <div>
            <h2 id="pause-title" class="modal-title">${escapeHtml(this.t.pause.title)}</h2>
            <p class="modal-subtitle">${escapeHtml(this.t.missions[this.state.mission].code)} ${escapeHtml(this.t.missions[this.state.mission].name)}</p>
          </div>
        </div>
        <div class="setting-list">
          <button type="button" class="btn-primary" id="pm-resume">${escapeHtml(this.t.pause.resume)}</button>
          <button type="button" class="btn-secondary" id="pm-photo">${escapeHtml(this.t.pause.photoMode)}</button>
          <button type="button" class="btn-secondary" id="pm-manual">${escapeHtml(this.t.manual)}</button>
          <button type="button" class="btn-secondary" id="pm-options">${escapeHtml(this.t.options)}</button>
          <button type="button" class="btn-secondary" id="pm-restart">${escapeHtml(this.t.pause.restart)}</button>
          <button type="button" class="btn-secondary" id="pm-exit">${escapeHtml(this.t.pause.exitToHangar)}</button>
        </div>
      </div>
    `);
    document.getElementById('pm-resume')?.addEventListener('click', () => {
      this.closeModal();
      this.setPageVisibility('play');
    });
    document.getElementById('pm-photo')?.addEventListener('click', () => {
      this.closeModal();
      this.enterPhotoMode(false);
    });
    document.getElementById('pm-manual')?.addEventListener('click', () => this.openGuideModal());
    document.getElementById('pm-options')?.addEventListener('click', () => this.openOptionsModal());
    document.getElementById('pm-restart')?.addEventListener('click', () => this.startSortie());
    document.getElementById('pm-exit')?.addEventListener('click', () => this.returnToMenu());
  }

  private returnToMenu(): void {
    this.closeModal();
    this.setPageVisibility('menu');
    this.wasm?.setMenuPreview(this.state.mission, this.state.craft, this.state.liveries[this.state.craft]);
    this.syncHangarValues();
  }

  private enterGalleryMode(): void {
    void this.enterLandscapeFullscreen(true);
    this.audio.unlock();
    this.closeModal();
    this.galleryModel = this.state.craft;
    this.gallerySector = Math.min(3, this.state.mission);
    const go = () => {
      this.wasm?.enterGallery(this.galleryModel, this.gallerySector, this.state.liveries[this.state.craft]);
      this.setPageVisibility('gallery');
      this.renderGalleryToolbar();
    };
    if (this.wasm) go();
    else void this.bootEngine().then(go);
  }

  private renderGalleryToolbar(): void {
    const bar = document.getElementById('mode-toolbar')!;
    const models = this.t.gallery.models;
    const sectors = this.t.missions.slice(0, 4);
    bar.innerHTML = `
      <div class="mode-toolbar-row">
        <span class="mode-title">${escapeHtml(this.t.gallery.title)}</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <select id="gal-model" class="select-input" aria-label="${escapeHtml(this.t.gallery.title)}">
            ${models.map((n, i) => `<option value="${i}" ${i === this.galleryModel ? 'selected' : ''}>${String(i + 1).padStart(2, '0')} ${escapeHtml(n)}</option>`).join('')}
          </select>
          <select id="gal-sector" class="select-input" aria-label="${escapeHtml(this.t.gallery.sector)}">
            ${sectors.map((s, i) => `<option value="${i}" ${i === this.gallerySector ? 'selected' : ''}>${escapeHtml(s.sector)}</option>`).join('')}
          </select>
          <button type="button" class="btn-secondary" id="gal-rot">${escapeHtml(this.t.gallery.autoRotate)}</button>
          <button type="button" class="btn-secondary" id="gal-back">${escapeHtml(this.t.gallery.back)}</button>
        </div>
      </div>
    `;
    document.getElementById('gal-model')?.addEventListener('change', (e) => {
      this.galleryModel = Number((e.target as HTMLSelectElement).value);
      this.wasm?.enterGallery(this.galleryModel, this.gallerySector, this.state.liveries[Math.min(2, this.galleryModel)]);
    });
    document.getElementById('gal-sector')?.addEventListener('change', (e) => {
      this.gallerySector = Number((e.target as HTMLSelectElement).value);
      this.wasm?.enterGallery(this.galleryModel, this.gallerySector, this.state.liveries[Math.min(2, this.galleryModel)]);
    });
    document.getElementById('gal-rot')?.addEventListener('click', () => {
      this.wasm?.controlGallery(0, 0, 0, true);
    });
    document.getElementById('gal-back')?.addEventListener('click', () => this.returnToMenu());
  }

  private enterCinemaMode(): void {
    void this.enterLandscapeFullscreen(true);
    this.audio.unlock();
    this.closeModal();
    const go = () => {
      this.wasm?.enterCinema(Math.min(3, this.state.mission));
      this.setPageVisibility('cinema');
      const bar = document.getElementById('mode-toolbar')!;
      bar.innerHTML = `
        <div class="mode-toolbar-row">
          <span class="mode-title">${escapeHtml(this.t.cinemaMode.title)}</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-secondary" id="cin-next">${escapeHtml(this.t.cinemaMode.nextSector)}</button>
            <button type="button" class="btn-secondary" id="cin-back">${escapeHtml(this.t.cinemaMode.back)}</button>
          </div>
        </div>
      `;
      document.getElementById('cin-next')?.addEventListener('click', () => this.wasm?.cinemaNextSector());
      document.getElementById('cin-back')?.addEventListener('click', () => this.returnToMenu());
    };
    if (this.wasm) go();
    else void this.bootEngine().then(go);
  }

  private enterPhotoMode(fromDebrief: boolean): void {
    void this.enterLandscapeFullscreen(true);
    this.prevPage = fromDebrief ? 'debrief' : 'play';
    this.photoHudVisible = true;
    this.closeModal();
    this.wasm?.enterPhoto(fromDebrief);
    this.setPageVisibility('photo');
    this.renderPhotoToolbar();
  }

  private renderPhotoToolbar(): void {
    const bar = document.getElementById('mode-toolbar')!;
    const horizon = this.wasm?.getReplayHorizon() ?? 0;
    const delay = this.wasm?.getReplayDelay() ?? 0;
    bar.innerHTML = `
      <div class="mode-toolbar-row">
        <span class="mode-title">${escapeHtml(this.t.photo.title)}</span>
        <div class="slider-group">
          <label for="ph-time">${escapeHtml(this.t.photo.rewind)}</label>
          <input id="ph-time" type="range" min="0" max="${Math.max(0.1, horizon).toFixed(2)}" step="0.05" value="${(horizon - delay).toFixed(2)}">
          <span id="ph-time-val">-${delay.toFixed(1)}s</span>
        </div>
        <div class="slider-group" style="max-width:190px">
          <label for="ph-fov">${escapeHtml(this.t.photo.fov)}</label>
          <input id="ph-fov" type="range" min="24" max="72" step="1" value="48">
        </div>
      </div>
      <div class="mode-toolbar-row">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-secondary" id="ph-play">${escapeHtml(this.t.photo.playPause)}</button>
          <button type="button" class="btn-secondary" id="ph-subj">${escapeHtml(this.t.photo.subject)}</button>
          <button type="button" class="btn-secondary" id="ph-hide">${escapeHtml(this.t.photo.hideUi)}</button>
          <button type="button" class="btn-primary" id="ph-cap">${escapeHtml(this.t.photo.capture)}</button>
        </div>
        <button type="button" class="btn-secondary" id="ph-back">${escapeHtml(this.t.photo.back)}</button>
      </div>
    `;
    const timeSlider = document.getElementById('ph-time') as HTMLInputElement;
    const timeVal = document.getElementById('ph-time-val')!;
    timeSlider.addEventListener('input', () => {
      const h = this.wasm?.getReplayHorizon() ?? 0;
      const d = Math.max(0, h - Number(timeSlider.value));
      this.wasm?.controlPhoto(0, 0, 0, d, 0, false, 0);
      timeVal.textContent = `-${d.toFixed(1)}s`;
    });
    document.getElementById('ph-fov')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.wasm?.controlPhoto(0, 0, 0, -1, 0, false, v);
    });
    document.getElementById('ph-play')?.addEventListener('click', () => {
      this.wasm?.controlPhoto(0, 0, 0, -1, 0, true, 0);
    });
    document.getElementById('ph-subj')?.addEventListener('click', () => {
      this.wasm?.controlPhoto(0, 0, 0, -1, 1, false, 0);
    });
    document.getElementById('ph-hide')?.addEventListener('click', () => {
      this.photoHudVisible = !this.photoHudVisible;
      bar.style.opacity = this.photoHudVisible ? '1' : '0.18';
    });
    document.getElementById('ph-cap')?.addEventListener('click', () => {
      this.captureScreenshot();
    });
    document.getElementById('ph-back')?.addEventListener('click', () => {
      this.wasm?.exitPhoto();
      if (this.prevPage === 'debrief') {
        this.openDebriefModal();
      } else {
        this.setPageVisibility('play');
      }
    });
  }

  private captureScreenshot(): void {
    try {
      if (this.wasm && this.renderer) {
        this.renderer.render(
          this.wasm.getUniforms(),
          this.wasm.getInstances(),
          this.wasm.getDrawCalls(),
          this.wasm.getFx(),
        );
      }
      const url = this.glCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `perihelion_${Date.now()}.png`;
      a.click();
    } catch {
      // Ignore canvas export errors if blocked
    }
  }

  private openDebriefModal(): void {
    if (!this.wasm) return;
    const tel = this.wasm.getHudTelemetry();
    const phase = Math.round(tel[0]);
    const score = Math.round(tel[1]);
    const kills = Math.round(tel[2]);
    const bestCombo = Math.round(tel[4]);
    const wave = Math.max(1, Math.round(tel[6]));
    const timeSec = Math.max(5, Math.round(tel[11]));
    const fleetDown = Math.round(tel[35]);
    const wingAssists = Math.round(tel[38]);
    const resultId = Math.round(tel[53]);
    const won = phase === PHASE_WIN;

    if (score > this.state.highScores[this.state.mission]) {
      this.state.highScores[this.state.mission] = score;
    }
    if (won) {
      this.state.clears |= 1 << this.state.mission;
    }
    this.savePersisted();
    this.setPageVisibility('debrief');

    const bannerText = won ? this.t.debrief.victory : this.state.mission === 4 ? this.t.debrief.survival : this.t.debrief.signalLost;
    const reasonText = this.t.results[resultId] || '';
    const min = Math.floor(timeSec / 60);
    const sec = timeSec % 60;
    const timeStr = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    const canSubmit = Boolean(this.activeSession) && score > 0 && !this.debriefSubmitted;

    this.openModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="debrief-title">
        <div class="modal-head">
          <div>
            <p class="modal-subtitle">${escapeHtml(this.t.debrief.title)} · ${escapeHtml(this.t.missions[this.state.mission].code)} ${escapeHtml(this.t.missions[this.state.mission].name)}</p>
            <h2 id="debrief-title" class="debrief-banner ${won ? 'is-win' : 'is-loss'}">${escapeHtml(bannerText)}</h2>
            ${reasonText ? `<p class="modal-subtitle">${escapeHtml(reasonText)}</p>` : ''}
          </div>
        </div>

        <div class="debrief-stats">
          <div class="stat-tile"><span class="stat-tile-label">${escapeHtml(this.t.debrief.score)}</span><span class="stat-tile-val">${score.toLocaleString()}</span></div>
          <div class="stat-tile"><span class="stat-tile-label">${escapeHtml(this.t.debrief.kills)}</span><span class="stat-tile-val">${kills}</span></div>
          <div class="stat-tile"><span class="stat-tile-label">${escapeHtml(this.t.debrief.maxCombo)}</span><span class="stat-tile-val">x${Math.min(5, Math.max(1, bestCombo))} (${bestCombo})</span></div>
          <div class="stat-tile"><span class="stat-tile-label">${escapeHtml(this.t.debrief.time)}</span><span class="stat-tile-val">${timeStr}</span></div>
        </div>

        ${
          this.state.mission === 3 || wingAssists > 0
            ? `<p class="modal-subtitle">${this.state.mission === 3 ? `${escapeHtml(this.t.debrief.escortsSaved)}: ${4 - fleetDown} / 4 · ` : ''}${escapeHtml(this.t.debrief.wingAssists)}: ${wingAssists}</p>`
            : ''
        }

        <div class="rank-submit-box">
          <h3 class="rank-submit-title">${escapeHtml(this.t.debrief.submitTitle)}</h3>
          ${
            this.debriefSubmitted
              ? `<p class="form-status is-ok">${escapeHtml(this.t.debrief.submitted)}${this.lastSubmittedRank ?? 1}</p>`
              : canSubmit
                ? `<form id="rank-submit-form" class="rank-form-row">
                    <input id="rank-callsign" class="text-input" type="text" maxlength="20" required value="${escapeHtml(this.state.callsign)}" placeholder="${escapeHtml(this.t.debrief.callsignPlaceholder)}" aria-label="${escapeHtml(this.t.debrief.callsignPlaceholder)}" />
                    <button type="submit" class="btn-primary" id="rank-submit-btn">${escapeHtml(this.t.debrief.submitBtn)}</button>
                  </form>
                  <p id="rank-submit-status" class="form-status" aria-live="polite"></p>`
                : `<p class="modal-subtitle">${escapeHtml(this.t.debrief.noTokenNote)}</p>`
          }
        </div>

        <div class="modal-actions">
          ${won && this.state.mission < 3 ? `<button type="button" class="btn-primary" id="db-next">${escapeHtml(this.t.debrief.nextOp)}</button>` : `<button type="button" class="btn-primary" id="db-retry">${escapeHtml(this.t.debrief.retry)}</button>`}
          <button type="button" class="btn-secondary" id="db-ranking">${escapeHtml(this.t.ranking)}</button>
          <button type="button" class="btn-secondary" id="db-photo">${escapeHtml(this.t.debrief.replayPhoto)}</button>
          <button type="button" class="btn-secondary" id="db-hangar">${escapeHtml(this.t.debrief.hangar)}</button>
        </div>
      </div>
    `);

    const form = document.getElementById('rank-submit-form') as HTMLFormElement | null;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.activeSession) return;
      const input = document.getElementById('rank-callsign') as HTMLInputElement;
      const btn = document.getElementById('rank-submit-btn') as HTMLButtonElement;
      const status = document.getElementById('rank-submit-status')!;
      const callsign = input.value.trim();
      if (!callsign) return;
      this.state.callsign = callsign;
      this.savePersisted();

      btn.disabled = true;
      btn.textContent = this.t.debrief.submitting;
      status.textContent = '';
      status.className = 'form-status';

      const wallSec = Math.max(5, Math.round((performance.now() - this.sortieStartPerf) / 1000));
      const elapsedSec = Math.min(timeSec, wallSec);
      const res = await submitRankingScore({
        token: this.activeSession.token,
        callsign,
        score,
        kills,
        bestCombo,
        wave,
        elapsedSec,
        cleared: won,
        lang: this.lang,
      });

      if (res.ok) {
        this.debriefSubmitted = true;
        this.lastSubmittedId = res.id ?? null;
        this.lastSubmittedRank = res.rank ?? 1;
        status.className = 'form-status is-ok';
        status.textContent = `${this.t.debrief.submitted}${this.lastSubmittedRank}`;
        btn.hidden = true;
      } else {
        btn.disabled = false;
        btn.textContent = this.t.debrief.submitBtn;
        status.className = 'form-status is-err';
        status.textContent = `${this.t.debrief.submitError}${res.error || ''}`;
      }
    });

    document.getElementById('db-next')?.addEventListener('click', () => {
      this.state.mission = Math.min(4, this.state.mission + 1);
      this.savePersisted();
      this.startSortie();
    });
    document.getElementById('db-retry')?.addEventListener('click', () => this.startSortie());
    document.getElementById('db-ranking')?.addEventListener('click', () => this.openLeaderboardModal());
    document.getElementById('db-photo')?.addEventListener('click', () => this.enterPhotoMode(true));
    document.getElementById('db-hangar')?.addEventListener('click', () => this.returnToMenu());
  }

  private openLeaderboardModal(): void {
    const lb = this.t.leaderboard;
    let opFilter: number | 'all' = 'all';
    let diffFilter: number | 'all' = 'all';

    this.openModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="lb-title">
        <div class="modal-head">
          <div>
            <h2 id="lb-title" class="modal-title">${escapeHtml(lb.title)}</h2>
            <p class="modal-subtitle">${escapeHtml(lb.subtitle)}</p>
          </div>
          <button type="button" class="btn-secondary" id="lb-close">${escapeHtml(lb.close)}</button>
        </div>
        <div class="lb-filters">
          <select id="lb-op" class="select-input" aria-label="${escapeHtml(this.t.operationLabel)}">
            <option value="all">${escapeHtml(lb.allOps)}</option>
            ${this.t.missions.map((m, i) => `<option value="${i}">${escapeHtml(m.code)} ${escapeHtml(m.name)}</option>`).join('')}
          </select>
          <select id="lb-diff" class="select-input" aria-label="${escapeHtml(this.t.difficultyLabel)}">
            <option value="all">${escapeHtml(lb.allDiffs)}</option>
            ${this.t.difficulties.map((d, i) => `<option value="${i}">${escapeHtml(d)}</option>`).join('')}
          </select>
          <button type="button" class="btn-secondary" id="lb-refresh">${escapeHtml(lb.refresh)}</button>
        </div>
        <div id="lb-body" class="lb-table-wrap" aria-live="polite">
          <div style="padding:24px;text-align:center;color:var(--text-muted)">${escapeHtml(lb.loading)}</div>
        </div>
      </div>
    `);

    const load = async () => {
      const body = document.getElementById('lb-body');
      if (!body) return;
      body.innerHTML = `<div style="padding:24px;text-align:center;color:var(--text-muted)">${escapeHtml(lb.loading)}</div>`;
      const res = await fetchRankings(opFilter, diffFilter, 50);
      if (!res.ok) {
        body.innerHTML = `<div style="padding:24px;text-align:center;color:var(--accent-danger)">${escapeHtml(lb.error)}</div>`;
        return;
      }
      if (res.entries.length === 0) {
        body.innerHTML = `<div style="padding:28px;text-align:center;color:var(--text-muted)">${escapeHtml(lb.empty)}</div>`;
        return;
      }
      const rows = res.entries
        .map((e: RankingEntry) => {
          const m = this.t.missions[e.operation] || this.t.missions[0];
          const craft = SHIP_NAMES[e.craft] || 'KESTREL';
          const diff = this.t.difficulties[e.difficulty] || 'PILOT';
          const min = Math.floor(e.elapsedSec / 60);
          const sec = e.elapsedSec % 60;
          const timeStr = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
          const mine = this.lastSubmittedId === e.id;
          return `
            <tr class="${mine ? 'is-mine' : ''}">
              <td class="lb-rank-num">#${e.rank}</td>
              <td><strong>${escapeHtml(e.callsign)}</strong>${e.cleared ? ' ★' : ''}</td>
              <td>${escapeHtml(m.code)} ${escapeHtml(m.name)} <span style="opacity:0.7">(${escapeHtml(diff)})</span></td>
              <td>${escapeHtml(craft)}</td>
              <td class="lb-score-cell">${e.score.toLocaleString()}</td>
              <td>${e.kills}</td>
              <td>${timeStr}</td>
            </tr>
          `;
        })
        .join('');
      body.innerHTML = `
        <table class="lb-table">
          <thead>
            <tr>
              <th>${escapeHtml(lb.colRank)}</th>
              <th>${escapeHtml(lb.colPilot)}</th>
              <th>${escapeHtml(lb.colOp)}</th>
              <th>${escapeHtml(lb.colCraft)}</th>
              <th>${escapeHtml(lb.colScore)}</th>
              <th>${escapeHtml(lb.colKills)}</th>
              <th>${escapeHtml(lb.colTime)}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    };

    document.getElementById('lb-op')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      opFilter = v === 'all' ? 'all' : Number(v);
      void load();
    });
    document.getElementById('lb-diff')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      diffFilter = v === 'all' ? 'all' : Number(v);
      void load();
    });
    document.getElementById('lb-refresh')?.addEventListener('click', () => void load());
    document.getElementById('lb-close')?.addEventListener('click', () => {
      if (this.page === 'debrief') {
        this.openDebriefModal();
      } else {
        this.closeModal();
      }
    });
    void load();
  }

  private openGuideModal(): void {
    const g = this.t.guide;
    this.openModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <div class="modal-head">
          <h2 id="guide-title" class="modal-title">${escapeHtml(g.title)}</h2>
          <button type="button" class="btn-secondary" id="guide-close">${escapeHtml(g.close)}</button>
        </div>
        <div class="guide-grid">
          ${g.rows.map(([k, desc]) => `<div class="guide-item"><span class="guide-kbd">${escapeHtml(k)}</span><span>${escapeHtml(desc)}</span></div>`).join('')}
        </div>
        <p class="guide-note">${escapeHtml(g.wingNote)}</p>
      </div>
    `);
    document.getElementById('guide-close')?.addEventListener('click', () => {
      if (this.page === 'pause') this.pauseSortie();
      else this.closeModal();
    });
  }

  private openOptionsModal(): void {
    const s = this.t.settings;
    this.openModal(`
      <div class="modal-card modal-sm" role="dialog" aria-modal="true" aria-labelledby="opt-title">
        <div class="modal-head">
          <h2 id="opt-title" class="modal-title">${escapeHtml(s.title)}</h2>
          <button type="button" class="btn-secondary" id="opt-close">${escapeHtml(s.close)}</button>
        </div>
        <div class="setting-list">
          <div class="setting-row">
            <label for="opt-sense">${escapeHtml(s.sensitivity)}</label>
            <div class="setting-control"><input id="opt-sense" type="range" min="1" max="20" value="${this.state.sensitivity}"><span id="opt-sense-v">${this.state.sensitivity}</span></div>
          </div>
          <div class="setting-row">
            <label for="opt-inv">${escapeHtml(s.invertY)}</label>
            <input id="opt-inv" type="checkbox" ${this.state.invertY ? 'checked' : ''} style="width:20px;height:20px">
          </div>
          <div class="setting-row">
            <label for="opt-shake">${escapeHtml(s.shake)}</label>
            <div class="setting-control"><input id="opt-shake" type="range" min="0" max="10" value="${this.state.shake}"><span id="opt-shake-v">${this.state.shake}</span></div>
          </div>
          <div class="setting-row">
            <label for="opt-vol">${escapeHtml(s.volume)}</label>
            <div class="setting-control"><input id="opt-vol" type="range" min="0" max="100" value="${this.state.volume}"><span id="opt-vol-v">${this.state.volume}%</span></div>
          </div>
          <div class="setting-row">
            <label for="opt-mute">${escapeHtml(s.mute)}</label>
            <input id="opt-mute" type="checkbox" ${this.state.muted ? 'checked' : ''} style="width:20px;height:20px">
          </div>
          <div class="setting-row">
            <label for="opt-hints">${escapeHtml(s.hints)}</label>
            <input id="opt-hints" type="checkbox" ${this.state.hints ? 'checked' : ''} style="width:20px;height:20px">
          </div>
          <div class="setting-row">
            <label for="opt-fps">${escapeHtml(s.fps)}</label>
            <input id="opt-fps" type="checkbox" ${this.state.showFps ? 'checked' : ''} style="width:20px;height:20px">
          </div>
          <div class="setting-row">
            <label for="opt-touch">${escapeHtml(s.touchUi)}</label>
            <select id="opt-touch" class="select-input">
              <option value="auto" ${this.state.touchMode === 'auto' ? 'selected' : ''}>${escapeHtml(s.auto)}</option>
              <option value="on" ${this.state.touchMode === 'on' ? 'selected' : ''}>${escapeHtml(s.on)}</option>
              <option value="off" ${this.state.touchMode === 'off' ? 'selected' : ''}>${escapeHtml(s.off)}</option>
            </select>
          </div>
        </div>
      </div>
    `);

    const sync = () => {
      this.state.sensitivity = Number((document.getElementById('opt-sense') as HTMLInputElement).value);
      this.state.invertY = (document.getElementById('opt-inv') as HTMLInputElement).checked;
      this.state.shake = Number((document.getElementById('opt-shake') as HTMLInputElement).value);
      this.state.volume = Number((document.getElementById('opt-vol') as HTMLInputElement).value);
      this.state.muted = (document.getElementById('opt-mute') as HTMLInputElement).checked;
      this.state.hints = (document.getElementById('opt-hints') as HTMLInputElement).checked;
      this.state.showFps = (document.getElementById('opt-fps') as HTMLInputElement).checked;
      this.state.touchMode = (document.getElementById('opt-touch') as HTMLSelectElement).value as 'auto' | 'on' | 'off';

      document.getElementById('opt-sense-v')!.textContent = String(this.state.sensitivity);
      document.getElementById('opt-shake-v')!.textContent = String(this.state.shake);
      document.getElementById('opt-vol-v')!.textContent = `${this.state.volume}%`;
      document.getElementById('fps-badge')!.hidden = !this.state.showFps;

      this.audio.setVolume(this.state.volume * 0.01, this.state.muted);
      this.wasm?.setSettings(this.camMode, this.state.shake * 0.1);
      this.savePersisted();
    };

    ['opt-sense', 'opt-inv', 'opt-shake', 'opt-vol', 'opt-mute', 'opt-hints', 'opt-fps', 'opt-touch'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', sync);
      document.getElementById(id)?.addEventListener('change', sync);
    });
    document.getElementById('opt-close')?.addEventListener('click', () => {
      if (this.page === 'pause') this.pauseSortie();
      else this.closeModal();
    });
  }

  private openModal(html: string): void {
    const root = document.getElementById('modal-root')!;
    if (root.hidden && document.activeElement instanceof HTMLElement) {
      this.lastFocusedEl = document.activeElement;
    }
    root.innerHTML = `<div class="modal-backdrop" id="modal-backdrop">${html}</div>`;
    root.hidden = false;
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget && this.page === 'menu') {
        this.closeModal();
      }
    });
    const focusable = root.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), button:not([disabled])');
    focusable?.focus();
  }

  private closeModal(): void {
    const root = document.getElementById('modal-root')!;
    root.hidden = true;
    root.innerHTML = '';
    if (this.lastFocusedEl && this.lastFocusedEl.isConnected) {
      this.lastFocusedEl.focus();
    }
    this.lastFocusedEl = null;
  }

  private bindFlightInput(): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      const inField =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;

      if (code === 'Escape') {
        const modal = document.getElementById('modal-root')!;
        if (!modal.hidden && this.page === 'menu') {
          this.closeModal();
        } else if (this.page === 'debrief' && document.getElementById('lb-title')) {
          this.openDebriefModal();
        } else if (this.page === 'play') {
          this.pauseSortie();
        } else if (this.page === 'pause') {
          if (document.getElementById('guide-title') || document.getElementById('opt-title')) {
            this.pauseSortie();
          } else {
            this.closeModal();
            this.setPageVisibility('play');
          }
        } else if (this.page === 'photo') {
          this.wasm?.exitPhoto();
          if (this.prevPage === 'debrief') this.openDebriefModal();
          else this.setPageVisibility('play');
        } else if (this.page === 'gallery' || this.page === 'cinema') {
          this.returnToMenu();
        }
        return;
      }

      if (inField) return;
      this.keys.add(code);

      if (code === 'F11') {
        e.preventDefault();
        this.toggleFullscreen();
        return;
      }
      if (code === 'F3') {
        e.preventDefault();
        this.state.showFps = !this.state.showFps;
        document.getElementById('fps-badge')!.hidden = !this.state.showFps;
        this.savePersisted();
        return;
      }

      if (this.page === 'play') {
        if (code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) {
          e.preventDefault();
        }
        if (code === 'KeyP') this.pauseSortie();
        if (code === 'KeyV') this.enterPhotoMode(false);
        if (code === 'KeyC') {
          this.camMode = (this.camMode + 1) % 3;
          this.wasm?.setSettings(this.camMode, this.state.shake * 0.1);
        }
        if (code === 'KeyQ') this.oneShotEvade = true;
        if (code === 'KeyE') this.oneShotPulse = true;
        if (code === 'Tab') this.oneShotCycle = true;
        if (code === 'KeyR') this.oneShotRepair = true;
        if (code === 'Digit1') this.wasm?.orderWing(1);
        if (code === 'Digit2') this.wasm?.orderWing(2);
        if (code === 'Digit3') this.wasm?.orderWing(3);
        if (code === 'Enter') this.wasm?.skipIntro();
      } else if (this.page === 'photo') {
        if (code === 'KeyV') {
          this.wasm?.exitPhoto();
          if (this.prevPage === 'debrief') this.openDebriefModal();
          else this.setPageVisibility('play');
        }
        if (code === 'Space') {
          e.preventDefault();
          this.wasm?.controlPhoto(0, 0, 0, -1, 0, true, 0);
        }
        if (code === 'KeyF') this.wasm?.controlPhoto(0, 0, 0, -1, 1, false, 0);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
      this.mobileControls.reset();
    });

    // Canvas mouse controls (Pointer lock during desktop play, orbit drag during photo/gallery)
    this.glCanvas.addEventListener('contextmenu', (e) => {
      if (this.page === 'play' || this.page === 'photo') e.preventDefault();
    });

    this.glCanvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      if (this.page === 'play') {
        this.mouseButtons.add(e.button);
        if (!this.isTouchDevice() && document.pointerLockElement !== this.glCanvas) {
          this.glCanvas.requestPointerLock?.();
        }
      } else if (this.page === 'photo' || this.page === 'gallery') {
        this.photoDragging = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
      this.photoDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.page === 'play' && document.pointerLockElement === this.glCanvas) {
        const factor = this.state.sensitivity * 0.00032;
        this.pendingYaw = Math.max(-0.9, Math.min(0.9, this.pendingYaw + e.movementX * factor));
        this.pendingPitch = Math.max(
          -0.85,
          Math.min(0.85, this.pendingPitch - e.movementY * factor * (this.state.invertY ? -1 : 1)),
        );
      } else if (this.photoDragging) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        if (this.page === 'photo') {
          this.wasm?.controlPhoto(-dx * 0.006, dy * 0.006, 0, -1, 0, false, 0);
        } else if (this.page === 'gallery') {
          this.wasm?.controlGallery(-dx * 0.007, dy * 0.007, 0, false);
        }
      }
    });

    // Touch drag orbit in gallery & photo mode
    this.glCanvas.addEventListener(
      'touchstart',
      (e) => {
        if ((this.page === 'photo' || this.page === 'gallery') && e.touches.length === 1) {
          this.photoDragging = true;
          this.lastDragX = e.touches[0].clientX;
          this.lastDragY = e.touches[0].clientY;
        }
      },
      { passive: true },
    );
    this.glCanvas.addEventListener(
      'touchmove',
      (e) => {
        if (this.photoDragging && e.touches.length === 1) {
          const dx = e.touches[0].clientX - this.lastDragX;
          const dy = e.touches[0].clientY - this.lastDragY;
          this.lastDragX = e.touches[0].clientX;
          this.lastDragY = e.touches[0].clientY;
          if (this.page === 'photo') this.wasm?.controlPhoto(-dx * 0.007, dy * 0.007, 0, -1, 0, false, 0);
          if (this.page === 'gallery') this.wasm?.controlGallery(-dx * 0.008, dy * 0.008, 0, false);
        }
      },
      { passive: true },
    );
    this.glCanvas.addEventListener('touchend', () => {
      this.photoDragging = false;
    });

    this.glCanvas.addEventListener(
      'wheel',
      (e) => {
        if (this.page === 'photo') {
          e.preventDefault();
          this.wasm?.controlPhoto(0, 0, Math.pow(0.88, -Math.sign(e.deltaY)), -1, 0, false, 0);
        } else if (this.page === 'gallery') {
          e.preventDefault();
          this.wasm?.controlGallery(0, 0, Math.pow(0.88, -Math.sign(e.deltaY)), false);
        }
      },
      { passive: false },
    );
  }

  private sampleGamepad(): {
    yaw: number;
    pitch: number;
    strafe: number;
    fire: boolean;
    secondary: boolean;
    chase: boolean;
    boost: boolean;
    accel: boolean;
    brake: boolean;
  } {
    const out = { yaw: 0, pitch: 0, strafe: 0, fire: false, secondary: false, chase: false, boost: false, accel: false, brake: false };
    const pads = navigator.getGamepads?.();
    const gp = pads?.[0];
    if (!gp) return out;
    const dz = (v: number) => (Math.abs(v) > 0.16 ? Math.sign(v) * ((Math.abs(v) - 0.16) / 0.84) : 0);
    out.strafe = dz(gp.axes[0] || 0);
    const ly = dz(gp.axes[1] || 0);
    out.accel = ly < -0.4;
    out.brake = ly > 0.4;
    out.yaw = dz(gp.axes[2] || 0);
    out.pitch = dz(gp.axes[3] || 0) * (this.state.invertY ? 1 : -1);
    out.chase = Boolean(gp.buttons[0]?.pressed);
    out.boost = Boolean(gp.buttons[5]?.pressed);
    out.fire = (gp.buttons[7]?.value ?? 0) > 0.25;
    out.secondary = (gp.buttons[6]?.value ?? 0) > 0.25;
    return out;
  }

  private buildHudLabels(tel: Float32Array): HudLabels {
    const phase = Math.round(tel[0]);
    const mission = this.state.mission;
    const m = this.t.missions[mission];
    const zone = mission === 4 ? this.state.craft % 3 : mission;
    const o = this.t.orders;
    let obj = o.intercept;
    if (phase === PHASE_RETURN) obj = o.evac;
    else if (phase === PHASE_DUEL) obj = o.core;
    else if (mission === 3) obj = phase === PHASE_SCRAMBLE ? o.cruisers : phase === PHASE_SPECIAL ? o.reinforce : o.twinTowers;
    else if (phase === PHASE_BREACH) obj = mission === 2 ? o.haloPower : mission === 1 ? o.refinery : o.flagshipShield;
    else if (phase === PHASE_SPECIAL) obj = mission === 0 ? o.elites : mission === 1 ? o.beacons : o.gates;
    else if (mission === 1) obj = o.defendCarrier;

    const radioId = Math.round(tel[49]);
    const radio = this.t.radios[radioId] || { sender: '', text: '' };
    const noticeId = Math.round(tel[51]);
    const noticeText = this.t.notices[noticeId] || '';
    const wingOrder = Math.round(tel[37]);

    let hintText = this.t.hud.hintDefault;
    if (phase === PHASE_RETURN) hintText = this.t.hud.hintEvac;
    else if (phase === PHASE_BREACH || phase === PHASE_DUEL) hintText = this.t.hud.hintBoss;
    else if (phase === PHASE_SPECIAL && (mission === 1 || mission === 2)) hintText = this.t.hud.hintRun;
    else if (mission === 3 && phase === PHASE_SCRAMBLE) hintText = this.t.hud.hintSaturn;

    return {
      missionCode: m.code,
      missionName: m.name,
      objectiveText: obj,
      bossName: BOSS_NAMES[zone] || 'CROWN',
      craftName: SHIP_NAMES[this.state.craft] || 'KESTREL',
      radioSender: radio.sender,
      radioText: radio.text,
      noticeText,
      trackLabel: this.t.hud.track,
      evadeWarn: this.t.hud.evadeWarn,
      orbitWarn: this.t.hud.orbitWarn,
      evacPrefix: this.t.hud.evacPrefix,
      signalLost: this.t.hud.signalLost,
      respawnPrefix: this.t.hud.respawnPrefix,
      skipIntro: this.t.hud.skipIntro,
      collapseText: this.t.hud.collapseText,
      carrierLabel: this.t.hud.carrier,
      escortLabel: this.t.hud.escort,
      repairReady: this.t.hud.repairReady,
      repairCharging: this.t.hud.repairCharging,
      wingOrderLabel: this.t.hud.wingOrders[wingOrder] || this.t.hud.wingOrders[0],
      abilityEvade: this.t.hud.evade,
      abilityPulse: this.t.hud.pulse,
      abilityMissile: this.t.hud.missile,
      shipNames: SHIP_NAMES,
      coreLabel: this.t.hud.core,
      relayLabel: this.t.hud.relay,
      hintText,
    };
  }

  private tickLoop(now: number): void {
    requestAnimationFrame((t) => this.tickLoop(t));
    if (document.hidden || !this.wasm || !this.renderer) return;

    if (this.page === 'menu') {
      if (!document.getElementById('modal-root')?.hidden) return;
      if (this.renderer.isSoftwareGpu || this.reducedMotion) {
        if (!this.menuDirty) return;
        this.menuDirty = false;
      } else {
        if (now - this.lastMenuRenderMs < 24) return;
        this.lastMenuRenderMs = now;
      }
    }

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) * 0.001));
    this.lastFrameMs = now;

    this.fpsFrames++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.4) {
      this.currentFps = this.fpsFrames / this.fpsTimer;
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      if (this.state.showFps) {
        const badge = document.getElementById('fps-badge');
        if (badge) {
          badge.hidden = false;
          badge.textContent = `${Math.round(this.currentFps)} FPS · ${this.renderer.backendName} · WASM`;
        }
      }
    }

    if (this.page === 'pause' || this.page === 'debrief') {
      return;
    }

    let yaw = 0;
    let pitch = 0;
    let strafe = 0;
    let roll = 0;
    let mask = 0;

    if (this.page === 'play') {
      const k = this.keys;
      const gp = this.sampleGamepad();
      const tc = this.mobileControls.state;

      if (tc.wingOrder > 0) {
        this.wasm.orderWing(tc.wingOrder);
        tc.wingOrder = 0;
      }

      const keyYaw = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
      const keyPitch = ((k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0)) * (this.state.invertY ? -1 : 1);
      const turnScale = 2.6 * rawDt;

      const mx = Math.max(-turnScale, Math.min(turnScale, this.pendingYaw * 0.45));
      const my = Math.max(-turnScale, Math.min(turnScale, this.pendingPitch * 0.45));
      this.pendingYaw -= mx;
      this.pendingPitch -= my;

      yaw = mx + turnScale * (keyYaw + gp.yaw + tc.yawAxis * 1.15);
      pitch = my + turnScale * (keyPitch + gp.pitch + tc.pitchAxis * 1.15 * (this.state.invertY ? -1 : 1));
      strafe = Math.max(-1, Math.min(1, (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + gp.strafe));
      roll = (k.has('KeyX') ? 1 : 0) - (k.has('KeyZ') ? 1 : 0);

      if (this.mouseButtons.has(0) || k.has('KeyJ') || gp.fire || tc.fire) mask |= BTN_FIRE;
      if (this.mouseButtons.has(2) || k.has('KeyK') || gp.secondary || tc.secondary) mask |= BTN_SECONDARY;
      if (k.has('Space') || gp.chase || tc.chase) mask |= BTN_CHASE;
      if (k.has('KeyW') || gp.accel) mask |= BTN_ACCEL;
      if (k.has('KeyS') || gp.brake) mask |= BTN_BRAKE;
      if (k.has('ShiftLeft') || k.has('ShiftRight') || gp.boost || tc.boost) mask |= BTN_BOOST;
      if (this.oneShotEvade || tc.evadeOnce) {
        mask |= BTN_EVADE;
        this.oneShotEvade = false;
        tc.evadeOnce = false;
      }
      if (this.oneShotPulse || tc.pulseOnce) {
        mask |= BTN_PULSE;
        this.oneShotPulse = false;
        tc.pulseOnce = false;
      }
      if (this.oneShotCycle || tc.cycleOnce) {
        mask |= BTN_CYCLE;
        this.oneShotCycle = false;
        tc.cycleOnce = false;
      }
      if (this.oneShotRepair || tc.repairOnce) {
        mask |= BTN_REPAIR;
        this.oneShotRepair = false;
        tc.repairOnce = false;
      }
    }

    this.wasm.step(rawDt, yaw, pitch, strafe, roll, mask);

    const uniforms = this.wasm.getUniforms();
    const instances = this.wasm.getInstances();
    const drawCalls = this.wasm.getDrawCalls();
    const fx = this.wasm.getFx();
    const fxAlpha = this.wasm.getFxAlpha();
    const deflectors = this.wasm.getDeflectors();
    this.renderer.render(uniforms, instances, drawCalls, fx, fxAlpha, deflectors);
    if (!this.glCanvas.classList.contains('is-ready')) {
      this.glCanvas.classList.add('is-ready');
    }

    if (this.page === 'play') {
      const tel = this.wasm.getHudTelemetry();
      const markers = this.wasm.getHudMarkers();
      const sfx = this.wasm.drainSfxEvents();
      if (sfx.length > 0) this.audio.playBatch(sfx);
      this.audio.updateEngine(tel[17] / Math.max(1, tel[18]), tel[20], tel[61] > 0.5 && tel[54] < 0.5);

      const skipBtn = document.getElementById('fq-skip');
      if (skipBtn) skipBtn.hidden = !(tel[13] < 0 || tel[60] > 0.5);

      const isMobile = this.isTouchDevice();
      document.getElementById('mobile-controls')!.hidden = !isMobile;
      if (isMobile) {
        this.mobileControls.updateTelemetry(
          this.state.mission,
          tel[21],
          tel[22],
          tel[24],
          tel[28],
          Math.round(tel[37]),
        );
      }

      this.hud.draw(tel, markers, this.state.mission, this.buildHudLabels(tel), isMobile, this.state.hints);

      // Ended -> show debrief modal after dramatic moment
      if (tel[54] > 0.5 && tel[12] > 1.4) {
        this.openDebriefModal();
      }
    } else if (this.page === 'photo') {
      const timeSlider = document.getElementById('ph-time') as HTMLInputElement | null;
      const timeVal = document.getElementById('ph-time-val');
      if (timeSlider && timeVal) {
        const h = this.wasm.getReplayHorizon();
        const d = this.wasm.getReplayDelay();
        timeSlider.value = Math.max(0, h - d).toFixed(2);
        timeVal.textContent = `-${d.toFixed(1)}s`;
      }
    }
  }
}
