import { describe, expect, it } from 'vitest';
import {
  CANT_MOVE,
  LETTERS,
  MIXED_SAFE,
  NUMBERS,
  POINTS_DIRTY,
  POINTS_FAIL,
  POINTS_HI,
  POINTS_NO_FAIL_RATIO,
  POINTS_PERFECT,
  POINTS_SHROOM,
  TILE_TRIGGER,
  TILE_TRIGGER_EMPTY,
} from '../game/constants';
import { GameEngine } from '../game/engine';
import {
  cellKey,
  decodeGodotTileData,
  getNeighborCoord,
  getNeighbors,
  hexDistance,
  hexToPixel,
  isAdjacentHex,
} from '../game/hex';
import {
  getTopNineScores,
  loadHighScores,
  sanitizeNick,
  saveHighScore,
  type ScoreStorage,
} from '../game/highScores';
import { LEVEL1_TILE_DATA, LEVEL2_TILE_DATA } from '../game/maps';
import { GameMode } from '../game/types';
import { startWarRoom, submitWarRoomResponse } from '../game/warRoom';

function createMemoryStorage(): ScoreStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

function createDeterministicRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Godot TileMap Decoding & Map Integrity', () => {
  it('decodes level1 with exact starting platform, 3 cities, 4 snakes, and 8 shrooms', () => {
    const cells = decodeGodotTileData(LEVEL1_TILE_DATA);
    expect(cells.size).toBe(469);
    expect(cells.get(cellKey(0, 0))).toBe(20);
    expect(cells.get(cellKey(4, -5))).toBe(21);
    expect(cells.get(cellKey(7, -7))).toBe(22);
    expect(cells.get(cellKey(11, -4))).toBe(23);

    const snakeCount = [...cells.values()].filter((v) => v === 29).length;
    const shroomCount = [...cells.values()].filter((v) => v === 28).length;
    expect(snakeCount).toBe(4);
    expect(shroomCount).toBe(8);
  });

  it('verifies all 3 cities are reachable from (0,0) on both level1 and level2', () => {
    for (const raw of [LEVEL1_TILE_DATA, LEVEL2_TILE_DATA]) {
      const cells = decodeGodotTileData(raw);
      const visited = new Set<string>([cellKey(0, 0)]);
      const queue = [{ x: 0, y: 0 }];

      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const n of getNeighbors(cur.x, cur.y)) {
          const k = cellKey(n.x, n.y);
          if (visited.has(k)) continue;
          const tile = cells.get(k) ?? -1;
          if (!CANT_MOVE.has(tile)) {
            visited.add(k);
            queue.push(n);
          }
        }
      }

      const triggerKeys = [...cells.entries()]
        .filter(([, tile]) => TILE_TRIGGER.includes(tile))
        .map(([k]) => k);
      expect(triggerKeys.length).toBe(3);
      for (const tk of triggerKeys) {
        expect(visited.has(tk)).toBe(true);
      }
    }
  });
});

describe('Hex Grid Geometry', () => {
  it('computes exact odd-r pixel positions for positive and negative coordinates', () => {
    expect(hexToPixel(0, 0)).toEqual({ x: 0, y: 0 });
    expect(hexToPixel(1, 0)).toEqual({ x: 20, y: 0 });
    expect(hexToPixel(0, 1)).toEqual({ x: 10, y: 13 });
    expect(hexToPixel(0, -1)).toEqual({ x: 10, y: -13 });
    expect(hexToPixel(-1, -1)).toEqual({ x: -10, y: -13 });
  });

  it('maintains symmetric adjacency and exact distance 1 for all 6 directions', () => {
    const testOrigins = [
      { x: 0, y: 0 },
      { x: 3, y: -5 },
      { x: -4, y: -4 },
      { x: 2, y: 7 },
    ];
    for (const origin of testOrigins) {
      const neighbors = getNeighbors(origin.x, origin.y);
      expect(neighbors).toHaveLength(6);
      for (const n of neighbors) {
        expect(isAdjacentHex(origin, n)).toBe(true);
        expect(isAdjacentHex(n, origin)).toBe(true);
        expect(hexDistance(origin, n)).toBe(1);
      }
    }
  });
});

describe('GameEngine Core Gameplay Loop', () => {
  it('spawns entities, generates 6 unique mode-appropriate letters, and scores perfect vs dirty moves', () => {
    let clock = 1000;
    const engine = new GameEngine({
      rng: createDeterministicRng(7),
      nowMs: () => clock,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level1');

    expect(engine.snakes).toHaveLength(4);
    expect(engine.shroomsList).toHaveLength(8);
    expect(engine.triggers).toHaveLength(3);
    expect(engine.gameMode).toBe(GameMode.LETTERS);

    // All 6 letter slots must be unique and from LETTERS
    const assigned = engine.letters.map((l) => l.letter);
    expect(new Set(assigned).size).toBe(6);
    for (const ch of assigned) {
      expect(LETTERS).toContain(ch);
    }

    // Move east ('d') to (1, 0) in 200ms -> POINTS_PERFECT (1000) + speed bonus 10*(1000-200) = 9000
    const eastSlot = engine.letters.find((s) => s.direction === 'd')!;
    expect(eastSlot.visible).toBe(true);
    clock += 200;
    expect(engine.handleMoveKey(eastSlot.letter)).toBe('hit');
    engine.flushMoveAnimation();

    expect(engine.player.x).toBe(1);
    expect(engine.player.y).toBe(0);
    expect(engine.baseScore).toBe(POINTS_PERFECT);
    expect(engine.timeLast).toBe(200);
    expect(engine.timeHi).toBe(200);
    expect(engine.calculateScore()).toBe(POINTS_PERFECT + POINTS_HI * (1000 - 200));

    // Typo sets dirty & adds 1 fail (-250), then recovery move gives POINTS_DIRTY (+100)
    const visibleSet = new Set(engine.getVisibleLetters());
    const wrongChar = LETTERS.find((c) => !visibleSet.has(c))!;
    expect(engine.handleMoveKey(wrongChar)).toBe('miss');
    expect(engine.fails).toBe(1);
    expect(engine.dirty).toBe(true);

    const nextSlot = engine.letters.find((s) => s.direction === 'd')!;
    clock += 450;
    expect(engine.handleMoveKey(nextSlot.letter)).toBe('hit');
    engine.flushMoveAnimation();

    expect(engine.dirty).toBe(false);
    expect(engine.baseScore).toBe(POINTS_PERFECT + POINTS_DIRTY);
    expect(engine.calculateScore()).toBe(
      POINTS_PERFECT + POINTS_DIRTY + POINTS_HI * (1000 - 200) + POINTS_FAIL,
    );
  });

  it('collects adjacent shrooms and applies 4x no-fail multiplier when fails === 0', () => {
    let clock = 5000;
    const engine = new GameEngine({
      rng: createDeterministicRng(11),
      nowMs: () => clock,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level1');

    // Place player 1 step away from shroom at (4, 1) -> step from (2, 1) to (3, 1)
    engine.player.x = 2;
    engine.player.y = 1;
    engine.checkLetters();

    const eastSlot = engine.letters.find((s) => s.direction === 'd')!;
    clock += 1200; // >1000ms so no time_hi bonus
    engine.handleMoveKey(eastSlot.letter);
    engine.flushMoveAnimation();

    expect(engine.player.x).toBe(3);
    expect(engine.player.y).toBe(1);
    expect(engine.shrooms).toBe(1);
    expect(engine.calculateScore()).toBe(POINTS_PERFECT + POINTS_SHROOM * POINTS_NO_FAIL_RATIO);
  });

  it('advances game modes across all 3 cities (LETTERS -> NUMBERS -> HARDCORE -> WIN)', () => {
    let clock = 2000;
    let wonSummaryScore: number | null = null;
    const engine = new GameEngine({
      rng: createDeterministicRng(19),
      nowMs: () => clock,
      snakesMoveOnTypo: false,
      callbacks: {
        onGameOver: (summary) => {
          if (summary.win) wonSummaryScore = summary.score;
        },
      },
    });
    engine.startNewGame('level1');

    // Remove snakes so we test pure city trigger progression
    for (const s of engine.snakes) s.removed = true;

    const stepOnto = (targetX: number, targetY: number) => {
      // Position player on a walkable neighbor of (targetX, targetY)
      const dirs = ['a', 'd', 'q', 'e', 'z', 'c'] as const;
      for (const dir of dirs) {
        const opp = getNeighborCoord(targetX, targetY, dir);
        if (!CANT_MOVE.has(engine.getCell(opp.x, opp.y))) {
          engine.player.x = opp.x;
          engine.player.y = opp.y;
          engine.randomizeLetters();
          engine.checkLetters();
          const moveSlot = engine.letters.find((s) => {
            const dest = getNeighborCoord(engine.player.x, engine.player.y, s.direction);
            return dest.x === targetX && dest.y === targetY;
          });
          if (moveSlot && moveSlot.visible) {
            clock += 300;
            engine.handleMoveKey(moveSlot.letter);
            engine.flushMoveAnimation();
            return;
          }
        }
      }
      throw new Error(`Could not step onto (${targetX}, ${targetY})`);
    };

    // 1st city (4, -5) -> MODE_NUMBERS
    stepOnto(4, -5);
    expect(engine.gameMode).toBe(GameMode.NUMBERS);
    expect(engine.getCell(4, -5)).toBe(TILE_TRIGGER_EMPTY);
    for (const s of engine.letters) {
      expect(NUMBERS).toContain(s.letter);
    }

    // 2nd city (7, -7) -> MODE_HARDCODE
    stepOnto(7, -7);
    expect(engine.gameMode).toBe(GameMode.HARDCODE);
    expect(engine.getCell(7, -7)).toBe(TILE_TRIGGER_EMPTY);
    for (const s of engine.letters) {
      expect(MIXED_SAFE).toContain(s.letter);
    }

    // 3rd city (11, -4) -> WIN!
    stepOnto(11, -4);
    expect(engine.gameIsRunning).toBe(false);
    expect(engine.finishedSummary?.win).toBe(true);
    expect(wonSummaryScore).not.toBeNull();
  });

  it('moves nearby snakes closer on typing mistakes when snakesMoveOnTypo is enabled', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(5),
      nowMs: () => 1000,
      snakesMoveOnTypo: true,
    });
    engine.startNewGame('level1');

    // Nearest snake on level1 is at (1, -2), hexDistance 2 from (0, 0)
    const nearSnake = engine.snakes.find((s) => s.x === 1 && s.y === -2)!;
    expect(hexDistance(nearSnake, engine.player)).toBe(2);

    const visible = new Set(engine.getVisibleLetters());
    const wrongChar = LETTERS.find((c) => !visible.has(c))!;
    engine.handleMoveKey(wrongChar);

    // Snake should now have crept to distance 1 and triggered the War Room!
    expect(hexDistance(nearSnake, engine.player)).toBe(1);
    expect(engine.atWar).toBe(true);
    expect(engine.warRoom.active).toBe(true);
    expect(engine.warRoom.snakeId).toBe(nearSnake.id);
  });
});

describe('War Room Combat', () => {
  it('matches words case- and space-insensitively and handles victory and defeat', () => {
    const rng = createDeterministicRng(99);
    const state = startWarRoom('snake_0', rng);
    expect(state.playerHp).toBe(3);
    expect(state.snakeHp).toBe(3);
    expect(state.currentWords).toHaveLength(3);

    // Empty submission prompts without losing HP
    state.inputText = '   ';
    expect(submitWarRoomResponse(state, rng).outcome).toBe('empty');
    expect(state.playerHp).toBe(3);
    expect(state.snakeHp).toBe(3);

    // Correct answer (mixed case, no spaces) damages snake
    state.inputText = state.currentWords.join('').toUpperCase();
    expect(submitWarRoomResponse(state, rng)).toEqual({ outcome: 'continue', correct: true });
    expect(state.snakeHp).toBe(2);

    // Wrong answer damages player
    state.inputText = 'totallywrong';
    expect(submitWarRoomResponse(state, rng)).toEqual({ outcome: 'continue', correct: false });
    expect(state.playerHp).toBe(2);

    // Two more correct answers defeat the snake
    state.inputText = state.currentString;
    expect(submitWarRoomResponse(state, rng).outcome).toBe('continue');
    state.inputText = state.currentString;
    expect(submitWarRoomResponse(state, rng)).toEqual({ outcome: 'player_won', correct: true });
    expect(state.active).toBe(false);
    expect(state.playerAlive).toBe(true);
  });

  it('ends in player_lost when player loses all 3 hearts', () => {
    const rng = createDeterministicRng(123);
    const state = startWarRoom('snake_1', rng);
    for (let i = 0; i < 2; i++) {
      state.inputText = 'wrong';
      expect(submitWarRoomResponse(state, rng).outcome).toBe('continue');
    }
    state.inputText = 'wrong';
    expect(submitWarRoomResponse(state, rng)).toEqual({ outcome: 'player_lost', correct: false });
    expect(state.playerAlive).toBe(false);
    expect(state.active).toBe(false);
  });
});

describe('High Scores Persistence', () => {
  it('seeds default P1X top 9 scores and persists sorted player entries', () => {
    const storage = createMemoryStorage();
    const initial = getTopNineScores(storage);
    expect(initial).toHaveLength(9);
    expect(initial[0]).toEqual({ nick: 'P1X', score: 9000 });
    expect(initial[8]).toEqual({ nick: 'P1X', score: 1000 });

    saveHighScore('zeph!', 15250, storage);
    saveHighScore('', 8500, storage);

    const top9 = getTopNineScores(storage);
    expect(top9[0]).toEqual({ nick: 'ZEPH', score: 15250 });
    expect(top9[1]).toEqual({ nick: 'P1X', score: 9000 });
    expect(top9[2]).toEqual({ nick: 'UNKN', score: 8500 });
    expect(sanitizeNick('  ab12cd  ')).toBe('AB12');
    expect(loadHighScores(storage).length).toBe(11);
  });
});
