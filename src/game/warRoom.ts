import {
  INITIAL_PLAYER_HP,
  INITIAL_SNAKE_HP,
  SNAKE_WORDS_COUNT,
  WORDS_BANK,
} from './constants';
import type { WarRoomState } from './types';

export type WarRoomOutcome = 'continue' | 'empty' | 'player_won' | 'player_lost';

export interface WarRoomCheckResult {
  outcome: WarRoomOutcome;
  correct: boolean;
}

export function createIdleWarRoomState(): WarRoomState {
  return {
    active: false,
    snakeId: null,
    playerHp: INITIAL_PLAYER_HP,
    maxPlayerHp: INITIAL_PLAYER_HP,
    snakeHp: INITIAL_SNAKE_HP,
    maxSnakeHp: INITIAL_SNAKE_HP,
    currentWords: [],
    currentString: '',
    inputText: '',
    message: 'LOWER CASE ALLOWED',
    messageKind: 'info',
    playerAlive: true,
    roundNumber: 0,
    wordsCount: SNAKE_WORDS_COUNT,
    timeLimitSec: null,
    timeRemainingSec: null,
  };
}

/**
 * Returns the War Room difficulty configuration for a given 1-based level number:
 * - Words per round: matches level number for levels 1–4, stays at 4 after level 4
 * - Rounds (snake HP):
 *   - Levels 1–2: matches level number (1, 2)
 *   - Levels 3–4: 2 rounds
 *   - Levels 5–6: 3 rounds
 *   - Levels 7–9+: 4 rounds
 * - Levels 4+: countdown timer starts at 120s (level 4) and drops by 10s per level
 */
export function getSnakeDuelConfig(levelNumber: number): {
  snakeHp: number;
  wordsCount: number;
  timeLimitSec: number | null;
} {
  const lvl = Math.max(1, levelNumber);
  const wordsCount = Math.min(4, lvl);
  const snakeHp =
    lvl <= 1 ? 1 :
    lvl <= 4 ? 2 :
    lvl <= 6 ? 3 :
    4;
  const timeLimitSec =
    lvl >= 4 ? Math.max(10, 120 - (lvl - 4) * 10) : null;
  return {
    snakeHp,
    wordsCount,
    timeLimitSec,
  };
}

export function getLevelNumberFromMapId(mapId: string): number {
  const match = /^level(\d+)$/i.exec(mapId);
  return match ? Math.max(1, Number(match[1])) : 1;
}

/**
 * Picks `count` unique words from WORDS_BANK matching war_room.tscn `fill_words`.
 */
export function pickUniqueWords(
  count: number = SNAKE_WORDS_COUNT,
  rng: () => number = Math.random,
): string[] {
  const pool = [...WORDS_BANK];
  const chosen: string[] = [];
  const total = Math.min(count, pool.length);
  for (let i = 0; i < total; i++) {
    const idx = Math.floor(rng() * pool.length);
    chosen.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return chosen;
}

export function startWarRoom(
  snakeId: string,
  rng: () => number = Math.random,
  playerHp = INITIAL_PLAYER_HP,
  snakeHp = INITIAL_SNAKE_HP,
  wordsCount = SNAKE_WORDS_COUNT,
  timeLimitSec: number | null = null,
): WarRoomState {
  const words = pickUniqueWords(wordsCount, rng);
  return {
    active: true,
    snakeId,
    playerHp,
    maxPlayerHp: playerHp,
    snakeHp,
    maxSnakeHp: snakeHp,
    currentWords: words,
    currentString: words.join(' '),
    inputText: '',
    message: 'LOWER CASE ALLOWED',
    messageKind: 'info',
    playerAlive: true,
    roundNumber: 1,
    wordsCount,
    timeLimitSec,
    timeRemainingSec: timeLimitSec,
  };
}

/**
 * Advances the War Room countdown timer by `dtSec` seconds.
 * Returns `true` if the timer expired on this tick.
 */
export function tickWarRoomTimer(state: WarRoomState, dtSec: number): boolean {
  if (!state.active || state.timeRemainingSec === null) return false;
  state.timeRemainingSec = Math.max(0, state.timeRemainingSec - Math.max(0, dtSec));
  if (state.timeRemainingSec <= 0) {
    state.playerAlive = false;
    state.active = false;
    state.message = "TIME'S UP!";
    state.messageKind = 'wrong';
    return true;
  }
  return false;
}

export function normalizeWarText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
}

/**
 * Automatically appends a space when the player finishes typing a non-final word
 * in the War Room so the cursor moves straight to the next word.
 */
export function autoAdvanceWarInput(
  prevText: string,
  nextText: string,
  words: readonly string[],
): string {
  if (nextText.length <= prevText.length) return nextText;
  if (words.length <= 1 || nextText.endsWith(' ')) return nextText;

  const typedNorm = normalizeWarText(nextText);
  let cumulative = '';
  for (let i = 0; i < words.length - 1; i++) {
    cumulative += words[i].toLowerCase();
    if (typedNorm === cumulative) {
      return `${nextText} `;
    }
  }
  return nextText;
}

/**
 * Evaluates the player's submitted words against the snake's words.
 * Matches war_room.tscn `check_player_response` + `next_turn` verbatim:
 * - Case-insensitive and space-insensitive comparison
 * - Empty submission prompts "WRITE SNAKES WORDS!" without HP loss
 * - Match reduces snake HP by 1; mismatch reduces player HP by 1
 * - If both still have HP > 0, generates the next set of 3 words
 */
export function submitWarRoomResponse(
  state: WarRoomState,
  rng: () => number = Math.random,
  wordsCount = state.wordsCount,
): WarRoomCheckResult {
  if (!state.active) {
    return { outcome: 'continue', correct: false };
  }

  const playerNormalized = normalizeWarText(state.inputText);
  const enemyNormalized = normalizeWarText(state.currentString);

  if (playerNormalized === '') {
    state.message = 'WRITE SNAKES WORDS!';
    state.messageKind = 'info';
    return { outcome: 'empty', correct: false };
  }

  let correct = false;
  if (playerNormalized === enemyNormalized) {
    state.snakeHp = Math.max(0, state.snakeHp - 1);
    state.message = 'CORRECT.';
    state.messageKind = 'correct';
    correct = true;
  } else {
    state.playerHp = Math.max(0, state.playerHp - 1);
    state.message = 'WRONG!';
    state.messageKind = 'wrong';
    correct = false;
  }

  if (state.playerHp <= 0) {
    state.playerAlive = false;
    state.active = false;
    return { outcome: 'player_lost', correct };
  }

  if (state.snakeHp <= 0) {
    state.playerAlive = true;
    state.active = false;
    return { outcome: 'player_won', correct };
  }

  // Advance to next turn
  const nextWords = pickUniqueWords(wordsCount, rng);
  state.currentWords = nextWords;
  state.currentString = nextWords.join(' ');
  state.inputText = '';
  state.roundNumber += 1;
  return { outcome: 'continue', correct };
}
