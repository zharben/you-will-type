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
  };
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
  };
}

export function normalizeWarText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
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
  wordsCount = SNAKE_WORDS_COUNT,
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
