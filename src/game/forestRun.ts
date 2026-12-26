import {
  FOREST_INITIAL_HP,
  FOREST_TARGET_JUMPS,
  LETTERS,
} from './constants';
import type {
  ForestFlamingLetter,
  ForestRunState,
} from './types';

export const FOREST_W = 480;
export const FOREST_H = 220;
export const FOREST_GROUND_Y = 176;
export const FOREST_PLAYER_X = 96;

const BASE_SCROLL_SPEED = 115;
const BASE_LETTER_SPEED = 138;
const SPEED_PER_JUMP = 7;
const LEAP_DURATION_SEC = 0.42;
const HIT_FLASH_SEC = 0.45;
const COLLISION_X = FOREST_PLAYER_X + 12;

const SMOKE_COLORS = ['#ffffff', '#e8ecf0', '#c7cdd6', '#9ea6b2', '#7d8592'] as const;
const EMBER_COLORS = ['#fff176', '#f57f17', '#ff5722'] as const;

export type ForestUpdateEvent = 'none' | 'hit' | 'lost';
export type ForestKeyEvent = 'ignored' | 'jump' | 'miss' | 'won';

export function getForestSpeedMultiplier(levelNumber: number): number {
  const lvl = Math.max(1, levelNumber);
  return Number((0.65 + (lvl - 1) * 0.14).toFixed(2));
}

export function createIdleForestRunState(): ForestRunState {
  return {
    active: false,
    status: 'idle',
    hp: FOREST_INITIAL_HP,
    maxHp: FOREST_INITIAL_HP,
    jumpedCount: 0,
    targetJumps: FOREST_TARGET_JUMPS,
    levelNumber: 1,
    speedMultiplier: getForestSpeedMultiplier(1),
    scrollX: 0,
    playerRunPhase: 0,
    playerJumpProgress: 0,
    hitFlashTimer: 0,
    letters: [],
    smokeParticles: [],
    spawnCooldown: 0,
    message: '',
    nextLetterId: 1,
  };
}

function spawnSmokeBurst(
  state: ForestRunState,
  originX: number,
  originY: number,
  rng: () => number,
): void {
  // Billowing grey/white smoke puffs
  for (let i = 0; i < 14; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 18 + rng() * 56;
    const radius = 5 + rng() * 6;
    state.smokeParticles.push({
      x: originX + (rng() - 0.5) * 18,
      y: originY + (rng() - 0.5) * 26,
      vx: Math.cos(angle) * speed - 42, // drift slightly left with forest wind
      vy: Math.sin(angle) * speed * 0.7 - 28 - rng() * 22,
      radius,
      maxRadius: radius * (1.8 + rng() * 0.6),
      life: 0,
      maxLife: 0.55 + rng() * 0.45,
      color: SMOKE_COLORS[i % SMOKE_COLORS.length],
    });
  }
  // A few fading orange ember sparks from the extinguished flame
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI * 0.15 - rng() * Math.PI * 0.7;
    const speed = 45 + rng() * 65;
    state.smokeParticles.push({
      x: originX + (rng() - 0.5) * 14,
      y: originY + (rng() - 0.5) * 18,
      vx: Math.cos(angle) * speed - 35,
      vy: Math.sin(angle) * speed - 15,
      radius: 2.5,
      maxRadius: 2.5,
      life: 0,
      maxLife: 0.35 + rng() * 0.25,
      color: EMBER_COLORS[i % EMBER_COLORS.length],
    });
  }
}

function spawnFlamingLetter(state: ForestRunState, rng: () => number): ForestFlamingLetter {
  const ch = LETTERS[Math.floor(rng() * LETTERS.length)].toUpperCase();
  const speed = (BASE_LETTER_SPEED + state.jumpedCount * SPEED_PER_JUMP) * state.speedMultiplier;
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

export function startForestRunState(
  rng: () => number = Math.random,
  levelNumber = 1,
): ForestRunState {
  const lvl = Math.max(1, levelNumber);
  const speedMultiplier = getForestSpeedMultiplier(lvl);
  const state: ForestRunState = {
    active: true,
    status: 'playing',
    hp: FOREST_INITIAL_HP,
    maxHp: FOREST_INITIAL_HP,
    jumpedCount: 0,
    targetJumps: FOREST_TARGET_JUMPS,
    levelNumber: lvl,
    speedMultiplier,
    scrollX: 0,
    playerRunPhase: 0,
    playerJumpProgress: 0,
    hitFlashTimer: 0,
    letters: [],
    smokeParticles: [],
    spawnCooldown: 1.55 / Math.sqrt(speedMultiplier),
    message: 'TYPE THE FLAMING LETTER TO PUFF IT!',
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
  const speedMult = state.speedMultiplier * (1 + state.jumpedCount * 0.04);
  state.scrollX += BASE_SCROLL_SPEED * speedMult * dt;
  state.playerRunPhase = (state.playerRunPhase + dt * 6.5 * state.speedMultiplier) % 1;

  if (state.hitFlashTimer > 0) {
    state.hitFlashTimer = Math.max(0, state.hitFlashTimer - dt);
  }

  if (state.playerJumpProgress > 0) {
    state.playerJumpProgress += dt / LEAP_DURATION_SEC;
    if (state.playerJumpProgress >= 1) {
      state.playerJumpProgress = 0;
    }
  }

  // Update billowing smoke puffs
  for (const p of state.smokeParticles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy -= 12 * dt; // gentle upward drift
    const t = Math.min(1, p.life / p.maxLife);
    p.radius = p.radius + (p.maxRadius - p.radius) * Math.min(1, dt * 4);
    if (t > 0.7 && p.maxRadius <= 3) {
      p.radius = Math.max(0.5, p.radius - dt * 2);
    }
  }
  state.smokeParticles = state.smokeParticles.filter((p) => p.life < p.maxLife);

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

  // Cull puffed letters immediately and old letters past the left edge
  state.letters = state.letters.filter((l) => l.state !== 'puffed' && l.x > -48);

  if (state.status !== 'playing') {
    return event;
  }

  // Spawn next flaming letter once spacing is comfortable
  state.spawnCooldown -= dt;
  const rightmost = state.letters.reduce((max, l) => Math.max(max, l.x), -Infinity);
  const hasRoom = state.letters.length === 0 || rightmost < FOREST_W - 185;
  if (state.spawnCooldown <= 0 && hasRoom) {
    spawnFlamingLetter(state, rng);
    const baseCd = Math.max(0.85, 1.85 - state.jumpedCount * 0.05) / Math.sqrt(state.speedMultiplier);
    state.spawnCooldown = baseCd + rng() * 0.25;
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
  rng: () => number = Math.random,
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
    target.state = 'puffed';
    spawnSmokeBurst(state, target.x, FOREST_GROUND_Y - 22, rng);
    state.jumpedCount += 1;
    state.playerJumpProgress = 0.001;

    if (state.jumpedCount >= state.targetJumps) {
      state.status = 'won';
      state.message = 'FOREST CLEARED! NEW COLOR UNLOCKED!';
      return 'won';
    }

    state.message = `PUFF! ${state.jumpedCount} / ${state.targetJumps}`;
    return 'jump';
  }

  state.message = `TYPE "${target.char}"!`;
  return 'miss';
}
