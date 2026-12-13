import type { LangCode } from '../i18n/types';

export const RANKING_API_BASE = 'https://neon-perihelion-ranking.6j.workers.dev';

export interface RankingEntry {
  rank: number;
  id: number;
  callsign: string;
  operation: number;
  craft: number;
  difficulty: number;
  fleetSize: number;
  score: number;
  kills: number;
  bestCombo: number;
  wave: number;
  elapsedSec: number;
  cleared: boolean;
  lang: string;
  createdAt: string;
}

export interface SessionToken {
  token: string;
  runId: string;
  issuedAt: number;
}

export async function startRankingSession(
  operation: number,
  craft: number,
  difficulty: number,
  fleetSize: number,
): Promise<SessionToken | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${RANKING_API_BASE}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, craft, difficulty, fleetSize }),
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; token?: string; runId?: string; issuedAt?: number };
    if (data.ok && data.token && data.runId && data.issuedAt) {
      return { token: data.token, runId: data.runId, issuedAt: data.issuedAt };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchRankings(
  operation: number | 'all' = 'all',
  difficulty: number | 'all' = 'all',
  limit = 50,
): Promise<{ ok: boolean; entries: RankingEntry[]; total: number; error?: string }> {
  try {
    const params = new URLSearchParams({
      operation: String(operation),
      difficulty: String(difficulty),
      limit: String(limit),
    });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${RANKING_API_BASE}/api/rankings?${params.toString()}`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const data = (await res.json()) as { ok?: boolean; entries?: RankingEntry[]; total?: number; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, entries: [], total: 0, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, entries: data.entries || [], total: data.total ?? 0 };
  } catch (err) {
    return { ok: false, entries: [], total: 0, error: String(err) };
  }
}

export async function submitRankingScore(payload: {
  token: string;
  callsign: string;
  score: number;
  kills: number;
  bestCombo: number;
  wave: number;
  elapsedSec: number;
  cleared: boolean;
  lang: LangCode;
}): Promise<{ ok: boolean; id?: number; rank?: number; error?: string }> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${RANKING_API_BASE}/api/rankings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const data = (await res.json()) as { ok?: boolean; id?: number; rank?: number; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, id: data.id, rank: data.rank };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
