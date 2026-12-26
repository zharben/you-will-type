import {
  FOREST_INITIAL_HP,
  FOREST_TARGET_JUMPS,
  LETTERS,
} from './constants';
import type { ForestFlamingLetter, ForestRunState } from './types';

export const FOREST_W = 480;
export const FOREST_H = 220;
export const FOREST_GROUND_Y = 176;
export const FOREST_PLAYER_X = 96;

const BASE_SCROLL_SPEED = 115;
const BASE_LETTER_SPEED = 138;
const SPEED_PER_JUMP = 7;
const JUMP_DURATION_SEC = 0.48;
const HIT_FLASH_SEC = 0.45;
const COLLISION_X = FOREST_PLAYER_X + 12;

export type ForestUpdateEvent = 'none' | 'hit' | 'lost';
export type ForestKeyEvent = 'ignored' | 'jump' | 'miss' | 'won';

export function createIdleForestRunState(): ForestRunState {
  return {
    active: false,
    status: 'idle',
    hp: FOREST_INITIAL_HP,
    maxHp: FOREST_INITIAL_HP,
    jumpedCount: 0,
    targetJumps: FOREST_TARGET_JUMPS,
    scrollX: 0,
    playerRunPhase: 0,
    playerJumpProgress: 0,
    hitFlashTimer: 0,
    letters: [],
    spawnCooldown: 0,
    message: '',
    nextLetterId: 1,
  };
}

function spawnFlamingLetter(state: ForestRunState, rng: () => number): ForestFlamingLetter {
  const ch = LETTERS[Math.floor(rng() * LETTERS.length)].toUpperCase();
  const speed = BASE_LETTER_SPEED + state.jumpedCount * SPEED_PER_JUMP;
  const letter: ForestFlamingLetter = {
    id: state.nextLetterId++,
    char: ch,
    x: FOREST_W + 26,
    speed,
    state: 'approaching',
    flamePhase: rng() * Math.PI * 2,
  };
  state.letters.push(letter);
  return letter;
}

export function startForestRunState(rng: () => number = Math.random): ForestRunState {
  const state: ForestRunState = {
    active: true,
    status: 'playing',
    hp: FOREST_INITIAL_HP,
    maxHp: FOREST_INITIAL_HP,
    jumpedCount: 0,
    targetJumps: FOREST_TARGET_JUMPS,
    scrollX: 0,
    playerRunPhase: 0,
    playerJumpProgress: 0,
    hitFlashTimer: 0,
    letters: [],
    spawnCooldown: 1.55,
    message: 'TYPE THE FLAMING LETTER TO JUMP!',
    nextLetterId: 1,
  };
  spawnFlamingLetter(state, rng);
  return state;
}

/**
 * Advances the side-scrolling forest mini-game by `dtSec` seconds.
 */
export function updateForestRun(
  state: ForestRunState,
  dtSec: number,
  rng: () => number = Math.random,
): ForestUpdateEvent {
  if (!state.active || state.status !== 'playing') {
    return 'none';
  }

  const dt = Math.max(0, dtSec);
  const speedMult = 1 + state.jumpedCount * 0.04;
  state.scrollX += BASE_SCROLL_SPEED * speedMult * dt;
  state.playerRunPhase = (state.playerRunPhase + dt * 6.5) % 1;

  if (state.hitFlashTimer > 0) {
    state.hitFlashTimer = Math.max(0, state.hitFlashTimer - dt);
  }

  if (state.playerJumpProgress > 0) {
    state.playerJumpProgress += dt / JUMP_DURATION_SEC;
    if (state.playerJumpProgress >= 1) {
      state.playerJumpProgress = 0;
    }
  }

  let event: ForestUpdateEvent = 'none';

  // Move letters and check collision
  for (const letter of state.letters) {
    letter.x -= letter.speed * dt;
    letter.flamePhase += dt * 14;

    if (letter.state === 'approaching' && letter.x <= COLLISION_X) {
      letter.state = 'hit';
      state.hp = Math.max(0, state.hp - 1);
      state.hitFlashTimer = HIT_FLASH_SEC;
      if (state.hp <= 0) {
        state.status = 'lost';
        state.message = 'OUT OF HEARTS! MINI-GAME LOST';
        event = 'lost';
      } else {
        state.message = `BURNED! ${state.hp} ${state.hp === 1 ? 'HEART' : 'HEARTS'} LEFT`;
        event = 'hit';
      }
    }
  }

  // Cull letters well past the left edge
  state.letters = state.letters.filter((l) => l.x > -48);

  if (state.status !== 'playing') {
    return event;
  }

  // Spawn next flaming letter once spacing is comfortable
  state.spawnCooldown -= dt;
  const rightmost = state.letters.reduce((max, l) => Math.max(max, l.x), -Infinity);
  const hasRoom = state.letters.length === 0 || rightmost < FOREST_W - 185;
  if (state.spawnCooldown <= 0 && hasRoom) {
    spawnFlamingLetter(state, rng);
    const baseCd = Math.max(1.0, 1.85 - state.jumpedCount * 0.05);
    state.spawnCooldown = baseCd + rng() * 0.3;
  }

  return event;
}

/**
 * Handles a letter keystroke during the Forest Run mini-game.
 * Matching the nearest approaching flaming letter jumps over it!
 */
export function handleForestRunKeyInput(
  state: ForestRunState,
  rawKey: string,
): ForestKeyEvent {
  if (!state.active || state.status !== 'playing') {
    return 'ignored';
  }
  if (rawKey.length !== 1 || !/^[a-z]$/i.test(rawKey)) {
    return 'ignored';
  }

  const ch = rawKey.toUpperCase();
  const target = state.letters
    .filter((l) => l.state === 'approaching' && l.x > COLLISION_X - 8)
    .sort((a, b) => a.x - b.x)[0];

  if (!target) {
    return 'ignored';
  }

  if (target.char === ch) {
    target.state = 'jumped';
    state.jumpedCount += 1;
    state.playerJumpProgress = 0.001;

    if (state.jumpedCount >= state.targetJumps) {
      state.status = 'won';
      state.message = 'FOREST CLEARED! NEW COLOR UNLOCKED!';
      return 'won';
    }

    state.message = `JUMP! ${state.jumpedCount} / ${state.targetJumps}`;
    return 'jump';
  }

  state.message = `TYPE "${target.char}"!`;
  return 'miss';
}
