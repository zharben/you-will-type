import { DEFAULT_HIGH_SCORES } from './constants';
import type { HighScoreEntry } from './types';

const STORAGE_KEY = 'you-will-type:high-scores:v1';

export interface ScoreStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): ScoreStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

export function sanitizeNick(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 4);
  return cleaned.length > 0 ? cleaned : 'UNKN';
}

export function sortHighScores(entries: readonly HighScoreEntry[]): HighScoreEntry[] {
  return [...entries].sort((a, b) => b.score - a.score);
}

export function loadHighScores(storage: ScoreStorage | null = getDefaultStorage()): HighScoreEntry[] {
  if (!storage) {
    return sortHighScores(DEFAULT_HIGH_SCORES);
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = sortHighScores(DEFAULT_HIGH_SCORES);
      storage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return sortHighScores(DEFAULT_HIGH_SCORES);
    }
    const valid: HighScoreEntry[] = parsed
      .filter(
        (item): item is HighScoreEntry =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.nick === 'string' &&
          typeof item.score === 'number' &&
          Number.isFinite(item.score),
      )
      .map((item) => ({ nick: sanitizeNick(item.nick), score: Math.round(item.score) }));
    if (valid.length < 9) {
      return sortHighScores([...valid, ...DEFAULT_HIGH_SCORES]);
    }
    return sortHighScores(valid);
  } catch {
    return sortHighScores(DEFAULT_HIGH_SCORES);
  }
}

export function saveHighScore(
  nick: string,
  score: number,
  storage: ScoreStorage | null = getDefaultStorage(),
): HighScoreEntry[] {
  const existing = loadHighScores(storage);
  const entry: HighScoreEntry = {
    nick: sanitizeNick(nick),
    score: Math.round(score),
  };
  const updated = sortHighScores([...existing, entry]).slice(0, 30);
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }
  }
  return updated;
}

export function getTopNineScores(storage: ScoreStorage | null = getDefaultStorage()): HighScoreEntry[] {
  return loadHighScores(storage).slice(0, 9);
}
