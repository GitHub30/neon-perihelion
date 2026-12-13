const ALLOWED_ORIGINS = new Set([
  'https://github30.github.io',
]);

const VALID_FLEET_SIZES = new Set([83, 133, 205]);
const VALID_LANGS = new Set(['ja', 'en', 'zh', 'ko', 'vi']);
const MAX_BODY_BYTES = 4096;
const TOKEN_MAX_AGE_SEC = 4 * 60 * 60; // 4 hours

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) return true;
  return false;
}

function corsHeaders(origin) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
    'Vary': 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function jsonResponse(data, status, origin, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin),
      ...extraHeaders,
    },
  });
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(str)) return null;
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  try {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function importHmacKey(secret) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function signPayload(secret, payloadStr) {
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadStr));
  return base64UrlEncode(new Uint8Array(sigBuf));
}

async function verifyPayload(secret, payloadStr, sigB64) {
  const sigBytes = base64UrlDecode(sigB64);
  if (!sigBytes) return false;
  const key = await importHmacKey(secret);
  return crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payloadStr));
}

async function hashIp(ip, salt) {
  const data = new TextEncoder().encode(`${salt}:${ip || 'unknown'}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest).slice(0, 16));
}

async function checkRateLimit(db, bucket, maxHits, windowSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const windowBucket = `${bucket}:${Math.floor(nowSec / windowSec)}`;
  const expiresAt = nowSec + windowSec * 2;
  // Opportunistic cleanup (~5% of calls)
  if (nowSec % 20 === 0) {
    await db.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(nowSec).run();
  }
  // Atomic increment + check prevents TOCTOU race under burst requests
  const row = await db
    .prepare(
      'INSERT INTO rate_limits (bucket, hits, expires_at) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 RETURNING hits',
    )
    .bind(windowBucket, expiresAt)
    .first();
  return !row || Number(row.hits) <= maxHits;
}

async function readJsonBody(request) {
  const contentType = request.headers.get('Content-Type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return { error: 'Content-Type must be application/json', status: 415 };
  }
  const declaredLen = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    return { error: 'Payload too large', status: 413 };
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return { error: 'Payload too large', status: 413 };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'Invalid JSON object', status: 400 };
    }
    return { data: parsed };
  } catch {
    return { error: 'Malformed JSON', status: 400 };
  }
}

function sanitizeCallsign(raw) {
  if (typeof raw !== 'string') return null;
  // Reject explicit HTML/SQL-injection control characters instead of silently mutating them
  if (/[<>'"`\\;\u0000-\u001F\u007F-\u009F]/.test(raw)) return null;
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 1 || cleaned.length > 20) return null;
  // Allow Latin, Japanese, Chinese, Korean, Vietnamese letters, digits, space, _ - .
  if (!/^[\p{L}\p{N} _\-.]{1,20}$/u.test(cleaned)) return null;
  return cleaned;
}

function asInt(val, min, max) {
  if (typeof val !== 'number' || !Number.isFinite(val) || !Number.isInteger(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // Health check
    if (request.method === 'GET' && (url.pathname === '/api/health' || url.pathname === '/')) {
      return jsonResponse(
        { ok: true, service: 'neon-perihelion-ranking', version: '1.1.0' },
        200,
        origin,
        { 'Cache-Control': 'no-store' },
      );
    }

    // Require allowed origin for cross-origin browser requests on mutations
    if (request.method === 'POST' && origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, origin);
    }

    const secret = env.SIGNING_SECRET;
    if (!secret || secret.length < 16) {
      return jsonResponse({ ok: false, error: 'Server misconfigured' }, 500, origin);
    }

    // POST /api/session -> issue signed run token when starting a sortie
    if (request.method === 'POST' && url.pathname === '/api/session') {
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      const ipHash = await hashIp(ip, secret);
      const allowed = await checkRateLimit(env.DB, `sess:${ipHash}`, 40, 600);
      if (!allowed) {
        return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, origin);
      }
      const parsed = await readJsonBody(request);
      if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
      const { operation, craft, difficulty, fleetSize } = parsed.data;
      const op = asInt(operation, 0, 4);
      const cr = asInt(craft, 0, 2);
      const diff = asInt(difficulty, 0, 2);
      const fleet = asInt(fleetSize, 83, 205);
      if (op === null || cr === null || diff === null || fleet === null || !VALID_FLEET_SIZES.has(fleet)) {
        return jsonResponse({ ok: false, error: 'Invalid sortie parameters' }, 400, origin);
      }

      const runIdBytes = new Uint8Array(12);
      crypto.getRandomValues(runIdBytes);
      const runId = base64UrlEncode(runIdBytes);
      const issuedAt = Math.floor(Date.now() / 1000);
      const payload = { runId, issuedAt, op, cr, diff, fleet };
      const payloadB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
      const sig = await signPayload(secret, payloadB64);

      return jsonResponse(
        { ok: true, token: `${payloadB64}.${sig}`, runId, issuedAt },
        200,
        origin,
        { 'Cache-Control': 'no-store' },
      );
    }

    // GET /api/rankings
    if (request.method === 'GET' && url.pathname === '/api/rankings') {
      const opParam = url.searchParams.get('operation') ?? 'all';
      const diffParam = url.searchParams.get('difficulty') ?? 'all';
      const limitParam = parseInt(url.searchParams.get('limit') || '50', 10);
      const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(100, limitParam)) : 50;

      const clauses = [];
      const params = [];

      if (opParam !== 'all') {
        const opNum = Number(opParam);
        if (!Number.isInteger(opNum) || opNum < 0 || opNum > 4) {
          return jsonResponse({ ok: false, error: 'Invalid operation filter' }, 400, origin);
        }
        clauses.push('operation = ?');
        params.push(opNum);
      }
      if (diffParam !== 'all') {
        const diffNum = Number(diffParam);
        if (!Number.isInteger(diffNum) || diffNum < 0 || diffNum > 2) {
          return jsonResponse({ ok: false, error: 'Invalid difficulty filter' }, 400, origin);
        }
        clauses.push('difficulty = ?');
        params.push(diffNum);
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const listStmt = env.DB.prepare(
        `SELECT id, callsign, operation, craft, difficulty, fleet_size, score, kills, best_combo, wave, elapsed_sec, cleared, lang, created_at
         FROM rankings
         ${whereSql}
         ORDER BY score DESC, elapsed_sec ASC, id ASC
         LIMIT ?`,
      ).bind(...params, limit);

      const countStmt = env.DB.prepare(`SELECT COUNT(*) as total FROM rankings ${whereSql}`).bind(...params);

      const [listRes, countRes] = await Promise.all([listStmt.all(), countStmt.first()]);
      const entries = (listRes.results || []).map((row, idx) => ({
        rank: idx + 1,
        id: row.id,
        callsign: row.callsign,
        operation: row.operation,
        craft: row.craft,
        difficulty: row.difficulty,
        fleetSize: row.fleet_size,
        score: row.score,
        kills: row.kills,
        bestCombo: row.best_combo,
        wave: row.wave,
        elapsedSec: row.elapsed_sec,
        cleared: row.cleared === 1,
        lang: row.lang,
        createdAt: row.created_at,
      }));

      return jsonResponse(
        {
          ok: true,
          entries,
          total: countRes ? Number(countRes.total) : entries.length,
          updatedAt: new Date().toISOString(),
        },
        200,
        origin,
        { 'Cache-Control': 'public, max-age=10, stale-while-revalidate=30' },
      );
    }

    // POST /api/rankings
    if (request.method === 'POST' && url.pathname === '/api/rankings') {
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      const ipHash = await hashIp(ip, secret);
      const allowed = await checkRateLimit(env.DB, `sub:${ipHash}`, 15, 600);
      if (!allowed) {
        return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, origin);
      }

      const parsed = await readJsonBody(request);
      if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
      const body = parsed.data;

      // Verify signed session token
      if (typeof body.token !== 'string' || !body.token.includes('.')) {
        return jsonResponse({ ok: false, error: 'Missing or invalid session token' }, 401, origin);
      }
      const parts = body.token.split('.');
      if (parts.length !== 2) {
        return jsonResponse({ ok: false, error: 'Malformed session token' }, 401, origin);
      }
      const [payloadB64, sigB64] = parts;
      const validSig = await verifyPayload(secret, payloadB64, sigB64);
      if (!validSig) {
        return jsonResponse({ ok: false, error: 'Invalid session signature' }, 401, origin);
      }
      const payloadBytes = base64UrlDecode(payloadB64);
      if (!payloadBytes) {
        return jsonResponse({ ok: false, error: 'Invalid session payload' }, 401, origin);
      }

      let session;
      try {
        session = JSON.parse(new TextDecoder().decode(payloadBytes));
      } catch {
        return jsonResponse({ ok: false, error: 'Corrupted session payload' }, 401, origin);
      }

      // Validate decoded token fields
      const sOp = asInt(session.op, 0, 4);
      const sCr = asInt(session.cr, 0, 2);
      const sDiff = asInt(session.diff, 0, 2);
      const sFleet = asInt(session.fleet, 83, 205);
      if (
        typeof session.runId !== 'string' ||
        session.runId.length < 10 ||
        session.runId.length > 32 ||
        sOp === null ||
        sCr === null ||
        sDiff === null ||
        sFleet === null ||
        !VALID_FLEET_SIZES.has(sFleet)
      ) {
        return jsonResponse({ ok: false, error: 'Invalid session fields' }, 401, origin);
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const wallElapsed = nowSec - Number(session.issuedAt || 0);
      if (wallElapsed < 3 || wallElapsed > TOKEN_MAX_AGE_SEC) {
        return jsonResponse({ ok: false, error: 'Session expired or too short' }, 400, origin);
      }

      const callsign = sanitizeCallsign(body.callsign);
      if (!callsign) {
        return jsonResponse({ ok: false, error: 'Invalid pilot callsign (1-20 safe chars)' }, 400, origin);
      }

      const score = asInt(body.score, 1, 5000000);
      const kills = asInt(body.kills, 0, 10000);
      const bestCombo = asInt(body.bestCombo, 0, 10010);
      const wave = asInt(body.wave ?? 1, 1, 999);
      const elapsedSec = asInt(body.elapsedSec, 5, 14400);
      const cleared = body.cleared === true ? 1 : 0;
      const lang = VALID_LANGS.has(body.lang) ? body.lang : 'en';

      if (score === null || kills === null || bestCombo === null || wave === null || elapsedSec === null) {
        return jsonResponse({ ok: false, error: 'Invalid score telemetry fields' }, 400, origin);
      }
      if (bestCombo > kills + 12) {
        return jsonResponse({ ok: false, error: 'Inconsistent combo telemetry' }, 400, origin);
      }
      // Verify game time does not wildly exceed real server elapsed time
      if (elapsedSec > wallElapsed + 8) {
        return jsonResponse({ ok: false, error: 'Inconsistent flight duration' }, 400, origin);
      }
      // Operation-specific anti-cheat invariants
      if (sOp < 4 && wave !== 1) {
        return jsonResponse({ ok: false, error: 'Invalid wave count for campaign operation' }, 400, origin);
      }
      if (sOp === 4 && cleared === 1) {
        return jsonResponse({ ok: false, error: 'Endless operation cannot be marked cleared' }, 400, origin);
      }
      if (sOp === 4 && wave > Math.floor(elapsedSec / 8) + 2) {
        return jsonResponse({ ok: false, error: 'Implausible wave progression speed' }, 400, origin);
      }
      if (cleared === 1 && elapsedSec < 25) {
        return jsonResponse({ ok: false, error: 'Implausible operation clear duration' }, 400, origin);
      }
      // Kill rate plausibility relative to flight duration
      const maxPlausibleKills = Math.ceil(elapsedSec * 2.5) + 12;
      if (kills > maxPlausibleKills) {
        return jsonResponse({ ok: false, error: 'Kill count exceeds plausible flight rate' }, 400, origin);
      }
      // Score plausibility relative to kills, objectives, clears, and waves
      const clearBonus = cleared ? 20000 : 0;
      const objectiveBonus = sOp < 4 ? 18000 : wave * 2500;
      const maxPlausibleScore = kills * 2200 + clearBonus + objectiveBonus + 6000;
      if (score > maxPlausibleScore) {
        return jsonResponse({ ok: false, error: 'Score exceeds plausible bounds' }, 400, origin);
      }

      try {
        const insertRes = await env.DB.prepare(
          `INSERT INTO rankings
            (run_id, callsign, operation, craft, difficulty, fleet_size, score, kills, best_combo, wave, elapsed_sec, cleared, lang)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            session.runId,
            callsign,
            sOp,
            sCr,
            sDiff,
            sFleet,
            score,
            kills,
            bestCombo,
            wave,
            elapsedSec,
            cleared,
            lang,
          )
          .run();

        const insertedId = insertRes.meta?.last_row_id;
        const rankRow = await env.DB.prepare(
          `SELECT COUNT(*) + 1 AS rank FROM rankings
           WHERE operation = ?
             AND (score > ? OR (score = ? AND elapsed_sec < ?) OR (score = ? AND elapsed_sec = ? AND id < ?))`,
        )
          .bind(sOp, score, score, elapsedSec, score, elapsedSec, insertedId)
          .first();

        return jsonResponse(
          {
            ok: true,
            id: insertedId,
            rank: rankRow ? Number(rankRow.rank) : 1,
            entry: {
              id: insertedId,
              callsign,
              operation: sOp,
              craft: sCr,
              difficulty: sDiff,
              fleetSize: sFleet,
              score,
              kills,
              bestCombo,
              wave,
              elapsedSec,
              cleared: cleared === 1,
              lang,
            },
          },
          201,
          origin,
          { 'Cache-Control': 'no-store' },
        );
      } catch (err) {
        const msg = String(err || '');
        if (msg.includes('UNIQUE') || msg.includes('constraint')) {
          return jsonResponse({ ok: false, error: 'Score already submitted for this sortie' }, 409, origin);
        }
        return jsonResponse({ ok: false, error: 'Database write failed' }, 500, origin);
      }
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404, origin);
  },
};
