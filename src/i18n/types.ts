export type LangCode = 'ja' | 'en' | 'zh' | 'ko' | 'vi';

export interface LangOption {
  code: LangCode;
  label: string;
  nativeName: string;
  flagSvg: string;
}

export const LANG_OPTIONS: LangOption[] = [
  {
    code: 'ja',
    label: 'Japanese',
    nativeName: '日本語',
    flagSvg: '<svg class="flag-icon" viewBox="0 0 24 16" width="20" height="14" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#fff"/><circle cx="12" cy="8" r="4.5" fill="#bc002d"/></svg>',
  },
  {
    code: 'en',
    label: 'English',
    nativeName: 'English',
    flagSvg: '<svg class="flag-icon" viewBox="0 0 24 16" width="20" height="14" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#fff"/><path d="M0 0h24v1.6H0zm0 3.2h24v1.6H0zm0 3.2h24v1.6H0zm0 3.2h24v1.6H0zm0 3.2h24v1.6H0zm0 1.6h24v1.6H0z" fill="#b22234"/><rect width="10.5" height="8.5" fill="#3c3b6e"/><circle cx="2.5" cy="2.2" r=".7" fill="#fff"/><circle cx="5.2" cy="2.2" r=".7" fill="#fff"/><circle cx="7.9" cy="2.2" r=".7" fill="#fff"/><circle cx="3.8" cy="4.2" r=".7" fill="#fff"/><circle cx="6.6" cy="4.2" r=".7" fill="#fff"/><circle cx="2.5" cy="6.2" r=".7" fill="#fff"/><circle cx="5.2" cy="6.2" r=".7" fill="#fff"/><circle cx="7.9" cy="6.2" r=".7" fill="#fff"/></svg>',
  },
  {
    code: 'zh',
    label: 'Chinese',
    nativeName: '中文',
    flagSvg: '<svg class="flag-icon" viewBox="0 0 24 16" width="20" height="14" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#de2910"/><polygon points="5,2.4 5.7,4.5 7.9,4.5 6.1,5.8 6.8,7.9 5,6.6 3.2,7.9 3.9,5.8 2.1,4.5 4.3,4.5" fill="#ffde00"/><circle cx="9.8" cy="2.5" r=".75" fill="#ffde00"/><circle cx="11.2" cy="4.2" r=".75" fill="#ffde00"/><circle cx="11.2" cy="6.3" r=".75" fill="#ffde00"/><circle cx="9.8" cy="7.9" r=".75" fill="#ffde00"/></svg>',
  },
  {
    code: 'ko',
    label: 'Korean',
    nativeName: '한국어',
    flagSvg: '<svg class="flag-icon" viewBox="0 0 24 16" width="20" height="14" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#fff"/><circle cx="12" cy="8" r="3.8" fill="#cd2e3a"/><path d="M8.2 8a3.8 3.8 0 0 0 7.6 0a1.9 1.9 0 0 1-3.8 0a1.9 1.9 0 0 0-3.8 0z" fill="#0047a0"/><g stroke="#111" stroke-width="1"><line x1="4" y1="3.5" x2="6.5" y2="5.2"/><line x1="3.2" y1="4.7" x2="5.7" y2="6.4"/><line x1="17.5" y1="5.2" x2="20" y2="3.5"/><line x1="18.3" y1="6.4" x2="20.8" y2="4.7"/><line x1="4" y1="12.5" x2="6.5" y2="10.8"/><line x1="17.5" y1="10.8" x2="20" y2="12.5"/></g></svg>',
  },
  {
    code: 'vi',
    label: 'Vietnamese',
    nativeName: 'Tiếng Việt',
    flagSvg: '<svg class="flag-icon" viewBox="0 0 24 16" width="20" height="14" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#da251d"/><polygon points="12,3.1 13.3,7 17.4,7 14.1,9.4 15.3,13.3 12,10.9 8.7,13.3 9.9,9.4 6.6,7 10.7,7" fill="#ff0"/></svg>',
  },
];

export interface TranslationPack {
  docTitle: string;
  docDesc: string;
  subtitle: string;
  heroDesc: string;
  launchSortie: string;
  ranking: string;
  cinema: string;
  archive: string;
  manual: string;
  options: string;
  installPwa: string;
  fullscreen: string;
  exitFullscreen: string;
  rotateLandscape: string;
  themeDark: string;
  themeLight: string;
  langLabel: string;
  operationLabel: string;
  craftLabel: string;
  difficultyLabel: string;
  fleetScaleLabel: string;
  liveryLabel: string;
  shipsUnit: string;
  bestScore: string;
  clearedBadge: string;
  statSpeed: string;
  statTurn: string;
  statArmor: string;
  missions: { code: string; name: string; sector: string; brief: string }[];
  crafts: { name: string; role: string; desc: string }[];
  liveries: string[];
  difficulties: string[];
  orders: {
    evac: string;
    core: string;
    cruisers: string;
    reinforce: string;
    twinTowers: string;
    haloPower: string;
    refinery: string;
    flagshipShield: string;
    elites: string;
    beacons: string;
    gates: string;
    defendCarrier: string;
    intercept: string;
  };
  notices: Record<number, string>;
  radios: Record<number, { sender: string; text: string }>;
  results: Record<number, string>;
  hud: {
    track: string;
    evadeWarn: string;
    orbitWarn: string;
    evacPrefix: string;
    signalLost: string;
    respawnPrefix: string;
    skipIntro: string;
    collapseText: string;
    carrier: string;
    escort: string;
    repairReady: string;
    repairCharging: string;
    wingOrders: string[];
    evade: string;
    pulse: string;
    missile: string;
    core: string;
    relay: string;
    hintDefault: string;
    hintSaturn: string;
    hintRun: string;
    hintBoss: string;
    hintEvac: string;
  };
  flightBar: {
    camera: string;
    photo: string;
    pause: string;
    skip: string;
  };
  mobile: {
    fire: string;
    track: string;
    missile: string;
    boost: string;
    evade: string;
    pulse: string;
    target: string;
    repair: string;
    wing1: string;
    wing2: string;
    wing3: string;
  };
  pause: {
    title: string;
    resume: string;
    photoMode: string;
    restart: string;
    exitToHangar: string;
  };
  debrief: {
    title: string;
    victory: string;
    survival: string;
    signalLost: string;
    score: string;
    kills: string;
    maxCombo: string;
    time: string;
    wingAssists: string;
    escortsSaved: string;
    nextOp: string;
    retry: string;
    hangar: string;
    replayPhoto: string;
    submitTitle: string;
    callsignPlaceholder: string;
    submitBtn: string;
    submitting: string;
    submitted: string;
    submitError: string;
    noTokenNote: string;
  };
  leaderboard: {
    title: string;
    subtitle: string;
    allOps: string;
    allDiffs: string;
    refresh: string;
    colRank: string;
    colPilot: string;
    colOp: string;
    colCraft: string;
    colScore: string;
    colKills: string;
    colTime: string;
    loading: string;
    empty: string;
    error: string;
    close: string;
  };
  photo: {
    title: string;
    rewind: string;
    playPause: string;
    subject: string;
    subjects: string[];
    fov: string;
    hideUi: string;
    capture: string;
    back: string;
  };
  gallery: {
    title: string;
    sector: string;
    autoRotate: string;
    back: string;
    models: string[];
  };
  cinemaMode: {
    title: string;
    nextSector: string;
    back: string;
  };
  settings: {
    title: string;
    sensitivity: string;
    invertY: string;
    shake: string;
    volume: string;
    mute: string;
    hints: string;
    fps: string;
    touchUi: string;
    auto: string;
    on: string;
    off: string;
    close: string;
  };
  guide: {
    title: string;
    rows: [string, string][];
    wingNote: string;
    close: string;
  };
  info: {
    heading: string;
    opsHeading: string;
    craftsHeading: string;
    techHeading: string;
    techBody: string;
    faqHeading: string;
    faqs: { q: string; a: string }[];
    creditsHeading: string;
    creditsBody: string;
  };
}

const VALID_LANGS = new Set<string>(['ja', 'en', 'zh', 'ko', 'vi']);
const cache = new Map<LangCode, TranslationPack>();

export function detectBrowserLang(): LangCode {
  try {
    const param = new URLSearchParams(window.location.search).get('lang')?.toLowerCase();
    if (param && VALID_LANGS.has(param)) return param as LangCode;
  } catch {
    // Ignore URL parse errors
  }
  try {
    const saved = localStorage.getItem('perihelion_lang');
    if (saved && VALID_LANGS.has(saved)) return saved as LangCode;
  } catch {
    // Ignore storage errors
  }
  const langs =
    typeof navigator !== 'undefined'
      ? navigator.languages?.length
        ? navigator.languages
        : [navigator.language]
      : ['en'];
  for (const raw of langs) {
    if (!raw) continue;
    const base = raw.toLowerCase().split('-')[0];
    if (base === 'ja') return 'ja';
    if (base === 'zh') return 'zh';
    if (base === 'ko') return 'ko';
    if (base === 'vi') return 'vi';
    if (base === 'en') return 'en';
  }
  return 'en';
}

import { EN } from './locales/en';

export async function loadTranslation(code: LangCode): Promise<TranslationPack> {
  if (code === 'en') return EN;
  const cached = cache.get(code);
  if (cached) return cached;
  let pack: TranslationPack;
  switch (code) {
    case 'ja':
      pack = (await import('./locales/ja')).JA;
      break;
    case 'zh':
      pack = (await import('./locales/zh')).ZH;
      break;
    case 'ko':
      pack = (await import('./locales/ko')).KO;
      break;
    case 'vi':
      pack = (await import('./locales/vi')).VI;
      break;
    default:
      pack = EN;
      break;
  }
  cache.set(code, pack);
  return pack;
}
