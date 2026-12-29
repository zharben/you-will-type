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
  TILE_BARRIER,
  TILE_GATE_LOCKED,
  TILE_GATE_OPEN,
  TILE_ROAD_AUTO,
  TILE_TRIGGER,
  TILE_TRIGGER_EMPTY,
  WORDS_BANK,
} from '../game/constants';
import { getCrownName } from '../game/crownRenderer';
import { GameEngine } from '../game/engine';
import {
  getForestSpeedMultiplier,
  handleForestRunKeyInput,
  startForestRunState,
  updateForestRun,
} from '../game/forestRun';
import { generateRoadToken } from '../game/roadWords';
import {
  clearAppState,
  loadAppState,
  saveAppState,
  SAVE_STATE_VERSION,
  type SaveStorage,
} from '../game/saveState';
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
import { getNextMap, LEVEL1_TILE_DATA, LEVEL2_TILE_DATA, PLAYABLE_MAPS } from '../game/maps';
import { GameMode } from '../game/types';
import {
  autoAdvanceWarInput,
  getSnakeDuelConfig,
  startWarRoom,
  submitWarRoomResponse,
  tickWarRoomTimer,
} from '../game/warRoom';
import {
  backspaceWordSearch,
  moveWordSearchCursor,
  startWordSearch,
  typeWordSearchChar,
} from '../game/wordSearch';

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

  it('provides 9 levels with strictly increasing snakes and cities from level3 to level9', () => {
    expect(PLAYABLE_MAPS).toHaveLength(9);

    const expectedCounts = [
      { id: 'level1', cities: 3, snakes: 4, shrooms: 8 },
      { id: 'level2', cities: 3, snakes: 8, shrooms: 16 },
      { id: 'level3', cities: 4, snakes: 10, shrooms: 18 },
      { id: 'level4', cities: 5, snakes: 12, shrooms: 20 },
      { id: 'level5', cities: 6, snakes: 14, shrooms: 22 },
      { id: 'level6', cities: 7, snakes: 16, shrooms: 24 },
      { id: 'level7', cities: 8, snakes: 19, shrooms: 26 },
      { id: 'level8', cities: 9, snakes: 22, shrooms: 28 },
      { id: 'level9', cities: 10, snakes: 25, shrooms: 30 },
    ];

    for (let i = 0; i < PLAYABLE_MAPS.length; i++) {
      const map = PLAYABLE_MAPS[i];
      const exp = expectedCounts[i];
      expect(map.id).toBe(exp.id);

      const cells = decodeGodotTileData(map.tileData);
      const startTile = cells.get(cellKey(0, 0)) ?? -1;
      expect(CANT_MOVE.has(startTile)).toBe(false);
      if (i !== 1) {
        expect(startTile).toBe(20);
      }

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

      const triggerEntries = [...cells.entries()].filter(([, t]) => TILE_TRIGGER.includes(t));
      const snakeEntries = [...cells.entries()].filter(([, t]) => t === 29);
      const shroomEntries = [...cells.entries()].filter(([, t]) => t === 28);

      expect(triggerEntries.length).toBe(exp.cities);
      expect(snakeEntries.length).toBe(exp.snakes);
      expect(shroomEntries.length).toBe(exp.shrooms);

      for (const [tk] of triggerEntries) {
        expect(visited.has(tk)).toBe(true);
      }

      // Generated levels (level3–level9) keep a safe buffer around spawn
      if (i >= 2) {
        for (const [sk] of snakeEntries) {
          const [sx, sy] = sk.split(',').map(Number);
          expect(hexDistance({ x: sx, y: sy }, { x: 0, y: 0 })).toBeGreaterThanOrEqual(3);
        }
      }

      if (i >= 1) {
        expect(exp.snakes).toBeGreaterThan(expectedCounts[i - 1].snakes);
      }
      if (i >= 2) {
        expect(exp.cities).toBeGreaterThan(expectedCounts[i - 1].cities);
      }
    }
  });

  it('adds barrier walls and word-search gates blocking cities in levels 4–9', () => {
    const expectedGridSizes: Record<string, number | undefined> = {
      level1: undefined,
      level2: undefined,
      level3: undefined,
      level4: 10,
      level5: 15,
      level6: 20,
      level7: 25,
      level8: 30,
      level9: 35,
    };

    for (const map of PLAYABLE_MAPS) {
      expect(map.wordSearchGridSize).toBe(expectedGridSizes[map.id]);
      const cells = decodeGodotTileData(map.tileData);
      const barrierTiles = [...cells.entries()].filter(([, t]) => t === TILE_BARRIER);
      const gateTiles = [...cells.entries()].filter(([, t]) => t === TILE_GATE_LOCKED);
      const triggers = [...cells.entries()].filter(([, t]) => TILE_TRIGGER.includes(t));

      if (!map.wordSearchGridSize) {
        expect(barrierTiles).toHaveLength(0);
        expect(gateTiles).toHaveLength(0);
        continue;
      }

      expect(barrierTiles.length).toBeGreaterThan(0);
      expect(gateTiles.length).toBeGreaterThan(0);

      // BFS with locked gates treated as impassable
      const gateKeys = new Set(gateTiles.map(([k]) => k));
      const closedVisited = new Set<string>([cellKey(0, 0)]);
      const queue = [{ x: 0, y: 0 }];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const n of getNeighbors(cur.x, cur.y)) {
          const k = cellKey(n.x, n.y);
          if (closedVisited.has(k) || gateKeys.has(k)) continue;
          const tile = cells.get(k) ?? -1;
          if (!CANT_MOVE.has(tile)) {
            closedVisited.add(k);
            queue.push(n);
          }
        }
      }

      const blockedCities = triggers.filter(([tk]) => !closedVisited.has(tk));
      expect(blockedCities.length).toBe(gateTiles.length);

      // Ensure no snakes spawned trapped inside sealed barriers
      const snakes = [...cells.entries()].filter(([, t]) => t === 29);
      for (const [sk] of snakes) {
        expect(closedVisited.has(sk)).toBe(true);
      }
    }
  });

  it('provides getNextMap to chain islands 1 through 9 sequentially', () => {
    for (let i = 0; i < PLAYABLE_MAPS.length - 1; i++) {
      expect(getNextMap(PLAYABLE_MAPS[i].id)?.id).toBe(PLAYABLE_MAPS[i + 1].id);
    }
    expect(getNextMap(PLAYABLE_MAPS[PLAYABLE_MAPS.length - 1].id)).toBeNull();
    expect(getNextMap('unknown')).toBeNull();
  });

  it('connects start and every city with a continuous road network on all 9 levels', () => {
    for (let i = 0; i < PLAYABLE_MAPS.length; i++) {
      const map = PLAYABLE_MAPS[i];
      const engine = new GameEngine({ rng: createDeterministicRng(100 + i), nowMs: () => 1000 });
      engine.startNewGame(map.id);

      expect(engine.roadNetwork.edges.length).toBeGreaterThan(0);

      // Every road edge must connect two adjacent walkable hexes
      const adj = new Map<string, Set<string>>();
      for (const edge of engine.roadNetwork.edges) {
        expect(isAdjacentHex(edge.from, edge.to)).toBe(true);
        expect(CANT_MOVE.has(engine.getCell(edge.from.x, edge.from.y))).toBe(false);
        expect(CANT_MOVE.has(engine.getCell(edge.to.x, edge.to.y))).toBe(false);

        const ka = cellKey(edge.from.x, edge.from.y);
        const kb = cellKey(edge.to.x, edge.to.y);
        if (!adj.has(ka)) adj.set(ka, new Set());
        if (!adj.has(kb)) adj.set(kb, new Set());
        adj.get(ka)!.add(kb);
        adj.get(kb)!.add(ka);
      }

      // BFS solely along road edges from (0, 0) must reach every city
      const visited = new Set<string>([cellKey(map.startX, map.startY)]);
      const queue = [cellKey(map.startX, map.startY)];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const next of adj.get(cur) ?? []) {
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }

      for (const trig of engine.triggers) {
        expect(visited.has(cellKey(trig.x, trig.y))).toBe(true);
      }

      // Generated levels (3–9) also persist TILE_ROAD_AUTO in tileData
      if (i >= 2) {
        const rawCells = decodeGodotTileData(map.tileData);
        const autoRoadCount = [...rawCells.values()].filter((t) => t === TILE_ROAD_AUTO).length;
        expect(autoRoadCount).toBeGreaterThan(0);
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

    // 2nd city (7, -7) -> MODE_HARDCODE (road directions use 1st–9th ordinals)
    stepOnto(7, -7);
    expect(engine.gameMode).toBe(GameMode.HARDCODE);
    expect(engine.getCell(7, -7)).toBe(TILE_TRIGGER_EMPTY);
    const roadDirsAtHardcore = new Set(engine.roadBranches.map((b) => b.direction));
    for (const s of engine.letters) {
      if (roadDirsAtHardcore.has(s.direction)) {
        expect(/^[1-9]$/.test(s.letter)).toBe(true);
      } else {
        expect(MIXED_SAFE).toContain(s.letter);
      }
    }

    // 3rd city (11, -4) -> WIN!
    stepOnto(11, -4);
    expect(engine.gameIsRunning).toBe(false);
    expect(engine.finishedSummary?.win).toBe(true);
    expect(wonSummaryScore).not.toBeNull();
  });

  it('requires visiting all cities on maps with more than 3 cities before winning', () => {
    let clock = 3000;
    const engine = new GameEngine({
      rng: createDeterministicRng(23),
      nowMs: () => clock,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level6'); // 7 cities

    expect(engine.triggers).toHaveLength(7);
    expect(engine.snakes).toHaveLength(16);
    for (const s of engine.snakes) s.removed = true;

    const visitCity = (targetX: number, targetY: number) => {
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
            clock += 250;
            engine.handleMoveKey(moveSlot.letter);
            engine.flushMoveAnimation();
            return;
          }
        }
      }
      throw new Error(`Could not step onto (${targetX}, ${targetY})`);
    };

    const targets = engine.triggers.map((t) => ({ x: t.x, y: t.y }));
    for (let i = 0; i < targets.length - 1; i++) {
      visitCity(targets[i].x, targets[i].y);
      expect(engine.gameIsRunning).toBe(true);
      expect(engine.finishedSummary).toBeNull();
    }

    expect(engine.gameMode).toBe(GameMode.HARDCODE);
    visitCity(targets[targets.length - 1].x, targets[targets.length - 1].y);
    expect(engine.gameIsRunning).toBe(false);
    expect(engine.finishedSummary?.win).toBe(true);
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

  it('scales words, rounds, and countdown timer across levels 1–9', () => {
    expect(getSnakeDuelConfig(1)).toEqual({ snakeHp: 1, wordsCount: 1, timeLimitSec: null });
    expect(getSnakeDuelConfig(2)).toEqual({ snakeHp: 2, wordsCount: 2, timeLimitSec: null });
    expect(getSnakeDuelConfig(3)).toEqual({ snakeHp: 2, wordsCount: 3, timeLimitSec: null });
    expect(getSnakeDuelConfig(4)).toEqual({ snakeHp: 2, wordsCount: 4, timeLimitSec: 120 });
    expect(getSnakeDuelConfig(5)).toEqual({ snakeHp: 3, wordsCount: 4, timeLimitSec: 110 });
    expect(getSnakeDuelConfig(6)).toEqual({ snakeHp: 3, wordsCount: 4, timeLimitSec: 100 });
    expect(getSnakeDuelConfig(7)).toEqual({ snakeHp: 4, wordsCount: 4, timeLimitSec: 90 });
    expect(getSnakeDuelConfig(8)).toEqual({ snakeHp: 4, wordsCount: 4, timeLimitSec: 80 });
    expect(getSnakeDuelConfig(9)).toEqual({ snakeHp: 4, wordsCount: 4, timeLimitSec: 70 });

    // Level 1: 1 word, 1 round defeats the snake immediately
    const eng1 = new GameEngine({
      rng: createDeterministicRng(5),
      nowMs: () => 1000,
      snakesMoveOnTypo: true,
    });
    eng1.startNewGame('level1');
    const visible1 = new Set(eng1.getVisibleLetters());
    eng1.handleMoveKey(LETTERS.find((c) => !visible1.has(c))!);
    expect(eng1.atWar).toBe(true);
    expect(eng1.warRoom.snakeHp).toBe(1);
    expect(eng1.warRoom.currentWords).toHaveLength(1);
    expect(eng1.warRoom.timeLimitSec).toBeNull();
    eng1.setWarRoomInput(eng1.warRoom.currentString);
    expect(eng1.submitWarRoom()).toEqual({ outcome: 'player_won', correct: true });
    expect(eng1.atWar).toBe(false);

    // Level 2: 2 words per round, 2 rounds to defeat
    const eng2 = new GameEngine({
      rng: createDeterministicRng(6),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    eng2.startNewGame('level2');
    const snake2 = eng2.snakes[0];
    const adj2 = getNeighbors(snake2.x, snake2.y).find((n) => !CANT_MOVE.has(eng2.getCell(n.x, n.y)))!;
    eng2.player.x = adj2.x;
    eng2.player.y = adj2.y;
    (eng2 as unknown as { checkSnakes: () => void }).checkSnakes();
    expect(eng2.atWar).toBe(true);
    expect(eng2.warRoom.snakeHp).toBe(2);
    expect(eng2.warRoom.currentWords).toHaveLength(2);
    expect(eng2.warRoom.timeLimitSec).toBeNull();
    eng2.setWarRoomInput(eng2.warRoom.currentString);
    expect(eng2.submitWarRoom()).toEqual({ outcome: 'continue', correct: true });
    expect(eng2.warRoom.currentWords).toHaveLength(2);
    eng2.setWarRoomInput(eng2.warRoom.currentString);
    expect(eng2.submitWarRoom()).toEqual({ outcome: 'player_won', correct: true });

    // Level 4: 4 words, 2 rounds, 120s timer
    const eng4 = new GameEngine({
      rng: createDeterministicRng(8),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    eng4.startNewGame('level4');
    const snake4 = eng4.snakes[0];
    const adj4 = getNeighbors(snake4.x, snake4.y).find((n) => !CANT_MOVE.has(eng4.getCell(n.x, n.y)))!;
    eng4.player.x = adj4.x;
    eng4.player.y = adj4.y;
    (eng4 as unknown as { checkSnakes: () => void }).checkSnakes();
    expect(eng4.atWar).toBe(true);
    expect(eng4.warRoom.snakeHp).toBe(2);
    expect(eng4.warRoom.currentWords).toHaveLength(4);
    expect(eng4.warRoom.timeLimitSec).toBe(120);
    expect(eng4.warRoom.timeRemainingSec).toBe(120);

    // Timer expiry ends the game as a loss
    const timedState = startWarRoom('snake_t', createDeterministicRng(1), 3, 4, 4, 70);
    expect(tickWarRoomTimer(timedState, 69)).toBe(false);
    expect(timedState.timeRemainingSec).toBe(1);
    expect(timedState.active).toBe(true);
    expect(tickWarRoomTimer(timedState, 2)).toBe(true);
    expect(timedState.timeRemainingSec).toBe(0);
    expect(timedState.active).toBe(false);
    expect(timedState.playerAlive).toBe(false);
  });

  it('auto-advances to the next word after typing a full non-final word without pressing space', () => {
    const words = ['cat', 'dog', 'bird'];
    // Typing forward through word 1 inserts a trailing space automatically
    expect(autoAdvanceWarInput('ca', 'cat', words)).toBe('cat ');
    // Typing forward through word 2 inserts a trailing space automatically
    expect(autoAdvanceWarInput('cat do', 'cat dog', words)).toBe('cat dog ');
    // Final word does not add a trailing space
    expect(autoAdvanceWarInput('cat dog bir', 'cat dog bird', words)).toBe('cat dog bird');
    // Deleting back with Backspace does NOT re-insert the space
    expect(autoAdvanceWarInput('cat ', 'cat', words)).toBe('cat');
    // Partial words stay untouched
    expect(autoAdvanceWarInput('c', 'ca', words)).toBe('ca');
    // Engine integration via appendWarRoomChar on level2 (2 words)
    const engine = new GameEngine({
      rng: createDeterministicRng(17),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level2');
    const snake = engine.snakes[0];
    const adj = getNeighbors(snake.x, snake.y).find((n) => !CANT_MOVE.has(engine.getCell(n.x, n.y)))!;
    engine.player.x = adj.x;
    engine.player.y = adj.y;
    (engine as unknown as { checkSnakes: () => void }).checkSnakes();
    const [w1, w2] = engine.warRoom.currentWords;
    for (const ch of w1) {
      engine.appendWarRoomChar(ch);
    }
    expect(engine.warRoom.inputText).toBe(`${w1} `);
    for (const ch of w2) {
      engine.appendWarRoomChar(ch);
    }
    expect(engine.warRoom.inputText).toBe(`${w1} ${w2}`);
  });

  it('awards a snake trophy per victory and upgrades the crown every 3 snakes defeated', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(61),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level1'); // 1 word, 1 round per snake, 4 snakes on map
    expect(engine.snakeTrophies).toBe(0);
    expect(engine.crownTier).toBe(0);

    const defeatSnakeAt = (idx: number) => {
      const snake = engine.snakes[idx];
      const adj = getNeighbors(snake.x, snake.y).find((n) => !CANT_MOVE.has(engine.getCell(n.x, n.y)))!;
      engine.player.x = adj.x;
      engine.player.y = adj.y;
      (engine as unknown as { checkSnakes: () => void }).checkSnakes();
      expect(engine.atWar).toBe(true);
      engine.setWarRoomInput(engine.warRoom.currentString);
      expect(engine.submitWarRoom().outcome).toBe('player_won');
    };

    defeatSnakeAt(0);
    expect(engine.snakeTrophies).toBe(1);
    expect(engine.crownTier).toBe(0);

    defeatSnakeAt(1);
    expect(engine.snakeTrophies).toBe(2);
    expect(engine.crownTier).toBe(0);

    defeatSnakeAt(2);
    expect(engine.snakeTrophies).toBe(3);
    expect(engine.crownTier).toBe(1);
    expect(getCrownName(engine.crownTier)).toBe('GOLD CIRCLET');

    // Carrying progress across islands upgrades crown further at 6 snakes
    engine.startNewGame('level2', true);
    expect(engine.snakeTrophies).toBe(3);
    expect(engine.crownTier).toBe(1);

    for (let i = 0; i < 3; i++) {
      const snake = engine.snakes[i];
      const adj = getNeighbors(snake.x, snake.y).find((n) => !CANT_MOVE.has(engine.getCell(n.x, n.y)))!;
      engine.player.x = adj.x;
      engine.player.y = adj.y;
      (engine as unknown as { checkSnakes: () => void }).checkSnakes();
      // Level 2 requires 2 rounds
      engine.setWarRoomInput(engine.warRoom.currentString);
      expect(engine.submitWarRoom().outcome).toBe('continue');
      engine.setWarRoomInput(engine.warRoom.currentString);
      expect(engine.submitWarRoom().outcome).toBe('player_won');
    }

    expect(engine.snakeTrophies).toBe(6);
    expect(engine.crownTier).toBe(2);
    expect(getCrownName(engine.crownTier)).toBe('JEWELED CROWN');
    expect(getCrownName(3)).toBe('ROYAL CROWN');
    expect(getCrownName(4)).toBe('IMPERIAL CROWN');

    // Fresh run resets trophies and crown
    engine.startNewGame('level1', false);
    expect(engine.snakeTrophies).toBe(0);
    expect(engine.crownTier).toBe(0);
  });

  it('preserves all player achievements when advancing to the next island', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(71),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level1');
    engine.baseScore = 6000;
    engine.shrooms = 7;
    engine.fails = 1;
    engine.snakeTrophies = 3;
    engine.playerColorTier = 2;
    engine.timeLast = 240;
    engine.timeHi = 180;
    engine.timers = [300, 240, 180];

    const scoreBefore = engine.calculateScore();

    // Advance to next island with preserveProgress = true
    engine.startNewGame('level2', true);
    expect(engine.currentMap.id).toBe('level2');
    expect(engine.baseScore).toBe(6000);
    expect(engine.shrooms).toBe(7);
    expect(engine.fails).toBe(1);
    expect(engine.snakeTrophies).toBe(3);
    expect(engine.crownTier).toBe(1);
    expect(engine.playerColorTier).toBe(2);
    expect(engine.timeLast).toBe(240);
    expect(engine.timeHi).toBe(180);
    expect(engine.timers).toEqual([300, 240, 180]);
    expect(engine.calculateScore()).toBe(scoreBefore);

    // Island-local mode resets cleanly for the new island
    expect(engine.gameMode).toBe(GameMode.LETTERS);

    // Starting a brand-new game resets everything
    engine.startNewGame('level1', false);
    expect(engine.baseScore).toBe(0);
    expect(engine.shrooms).toBe(0);
    expect(engine.fails).toBe(0);
    expect(engine.snakeTrophies).toBe(0);
    expect(engine.crownTier).toBe(0);
    expect(engine.playerColorTier).toBe(0);
    expect(engine.timeHi).toBe(9999);
    expect(engine.timers).toEqual([]);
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
    expect(sanitizeNick('  ab12cd  ')).toBe('AB12CD');
    expect(sanitizeNick('abcdefghij')).toBe('ABCDEFGH');
    expect(loadHighScores(storage).length).toBe(11);
  });
});

describe('Word Search Gate Challenges', () => {
  it('generates valid N×N word search grids from WORDS_BANK and solves via keyboard controls', () => {
    const bankUpper = new Set(WORDS_BANK.map((w) => w.toUpperCase()));
    for (const size of [10, 15, 20, 25, 30, 35]) {
      const state = startWordSearch('gate_0', size, createDeterministicRng(size * 13));
      expect(state.gridSize).toBe(size);
      expect(state.grid).toHaveLength(size);
      for (const row of state.grid) {
        expect(row).toHaveLength(size);
      }
      expect(state.words.length).toBeGreaterThanOrEqual(5);
      expect(state.cursor).toEqual({ row: 0, col: 0 });

      // Cursor clamps cleanly to grid bounds
      moveWordSearchCursor(state, -1, -1);
      expect(state.cursor).toEqual({ row: 0, col: 0 });

      for (const w of state.words) {
        expect(bankUpper.has(w.word)).toBe(true);
        const spelled = w.cells.map((c) => state.grid[c.row][c.col]).join('');
        expect(spelled).toBe(w.word);
      }

      // Navigate with arrow-style cursor deltas and type every hidden word letter by letter
      for (let i = 0; i < state.words.length; i++) {
        const w = state.words[i];
        const target = w.cells[0];
        while (state.cursor.row < target.row) moveWordSearchCursor(state, 1, 0);
        while (state.cursor.row > target.row) moveWordSearchCursor(state, -1, 0);
        while (state.cursor.col < target.col) moveWordSearchCursor(state, 0, 1);
        while (state.cursor.col > target.col) moveWordSearchCursor(state, 0, -1);
        expect(state.cursor).toEqual(target);

        for (let ci = 0; ci < w.word.length; ci++) {
          const res = typeWordSearchChar(state, w.word[ci]);
          expect(res.accepted).toBe(true);
          if (ci < w.word.length - 1) {
            expect(res.matched).toBe(false);
            expect(state.activeCells.length).toBe(ci + 1);
          } else {
            expect(res.matched).toBe(true);
            expect(res.word).toBe(w.word);
            expect(res.completed).toBe(i === state.words.length - 1);
          }
        }
      }
      expect(state.active).toBe(false);
    }
  });

  it('supports backspace undo and clears partial word when moving with arrow keys', () => {
    const state = startWordSearch('gate_kb', 10, createDeterministicRng(55));
    const word = state.words[0];
    state.cursor = { ...word.cells[0] };

    expect(typeWordSearchChar(state, word.word[0]).accepted).toBe(true);
    expect(typeWordSearchChar(state, word.word[1]).accepted).toBe(true);
    expect(state.typedPrefix).toBe(word.word.slice(0, 2));
    expect(state.activeCells).toHaveLength(2);

    // Backspace removes the last typed letter
    expect(backspaceWordSearch(state)).toBe(true);
    expect(state.typedPrefix).toBe(word.word[0]);
    expect(state.activeCells).toHaveLength(1);

    // Moving cursor cancels the partial word cleanly
    moveWordSearchCursor(state, 0, state.cursor.col < 9 ? 1 : -1);
    expect(state.typedPrefix).toBe('');
    expect(state.anchor).toBeNull();
    expect(state.activeCells).toHaveLength(0);
  });

  it('triggers a 10×10 word search when entering a locked gate on level4 and unlocks it on keyboard completion', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(77),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level4');
    expect(engine.gates.length).toBeGreaterThan(0);
    for (const s of engine.snakes) s.removed = true;

    const gate = engine.gates[0];
    // Stand on a walkable neighbor outside the barrier adjacent to the gate
    const dirs = ['a', 'd', 'q', 'e', 'z', 'c'] as const;
    let movedToGate = false;
    for (const dir of dirs) {
      const stand = getNeighborCoord(gate.x, gate.y, dir);
      if (!CANT_MOVE.has(engine.getCell(stand.x, stand.y)) && !TILE_TRIGGER.includes(engine.getCell(stand.x, stand.y))) {
        engine.player.x = stand.x;
        engine.player.y = stand.y;
        engine.randomizeLetters();
        engine.checkLetters();
        const slot = engine.letters.find((s) => {
          const dest = getNeighborCoord(engine.player.x, engine.player.y, s.direction);
          return dest.x === gate.x && dest.y === gate.y;
        });
        if (slot && slot.visible) {
          expect(engine.handleMoveKey(slot.letter)).toBe('hit');
          movedToGate = true;
          break;
        }
      }
    }

    expect(movedToGate).toBe(true);
    expect(engine.atWordSearch).toBe(true);
    expect(engine.wordSearch.gridSize).toBe(10);
    expect(engine.fails).toBe(0);
    expect(gate.unlocked).toBe(false);

    // Cancel keeps gate locked without penalty
    engine.cancelWordSearch();
    expect(engine.atWordSearch).toBe(false);
    expect(gate.unlocked).toBe(false);
    expect(engine.fails).toBe(0);

    // Re-enter gate and solve via arrow moves + typing
    const slotAgain = engine.letters.find((s) => {
      const dest = getNeighborCoord(engine.player.x, engine.player.y, s.direction);
      return dest.x === gate.x && dest.y === gate.y;
    })!;
    engine.handleMoveKey(slotAgain.letter);
    expect(engine.atWordSearch).toBe(true);

    for (const w of [...engine.wordSearch.words]) {
      const start = w.cells[0];
      while (engine.wordSearch.cursor.row < start.row) engine.moveWordSearchCursor(1, 0);
      while (engine.wordSearch.cursor.row > start.row) engine.moveWordSearchCursor(-1, 0);
      while (engine.wordSearch.cursor.col < start.col) engine.moveWordSearchCursor(0, 1);
      while (engine.wordSearch.cursor.col > start.col) engine.moveWordSearchCursor(0, -1);

      for (const ch of w.word) {
        const res = engine.typeWordSearchKey(ch);
        expect(res.accepted).toBe(true);
      }
    }

    expect(engine.atWordSearch).toBe(false);
    expect(gate.unlocked).toBe(true);
    expect(engine.getCell(gate.x, gate.y)).toBe(TILE_GATE_OPEN);
    engine.flushMoveAnimation();
    expect(engine.player.x).toBe(gate.x);
    expect(engine.player.y).toBe(gate.y);
  });
});

describe('Forest Run Bonus Mini-Game', () => {
  it('starts automatically when collecting 5 mushrooms within a level and unlocks a new player color on 10 jumps', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(31),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level2'); // 16 shrooms available
    for (const s of engine.snakes) s.removed = true;
    expect(engine.playerColorTier).toBe(0);
    expect(engine.atForestRun).toBe(false);

    // Collect 5 shrooms by stepping adjacent to each uncollected shroom
    const checkShrooms = () => (engine as unknown as { checkShrooms: () => void }).checkShrooms();
    const moveAdjacentToShroom = (sh: { x: number; y: number }) => {
      const adj = getNeighbors(sh.x, sh.y)[0];
      engine.player.x = adj.x;
      engine.player.y = adj.y;
      checkShrooms();
    };

    for (const sh of engine.shroomsList) {
      if (sh.dying || sh.removed) continue;
      if (engine.shrooms >= 5) break;
      moveAdjacentToShroom(sh);
      if (engine.shrooms < 5) {
        expect(engine.atForestRun).toBe(false);
      }
    }

    expect(engine.shrooms).toBeGreaterThanOrEqual(5);
    expect(engine.atForestRun).toBe(true);
    expect(engine.forestRun.hp).toBe(3);
    expect(engine.forestRun.targetJumps).toBe(10);

    // Puff away 10 flaming letters by typing each approaching letter
    let jumps = 0;
    let ticks = 0;
    while (jumps < 10 && ticks < 400) {
      const approaching = engine.forestRun.letters.find((l) => l.state === 'approaching');
      if (approaching) {
        const res = engine.handleForestRunKey(approaching.char);
        expect(res === 'jump' || res === 'won').toBe(true);
        expect(approaching.state).toBe('puffed');
        expect(engine.forestRun.smokeParticles.length).toBeGreaterThan(0);
        jumps++;
      } else {
        engine.update(0.1);
        ticks++;
      }
    }

    expect(jumps).toBe(10);
    expect(engine.forestRun.status).toBe('won');
    expect(engine.playerColorTier).toBe(1);

    engine.closeForestRun();
    expect(engine.atForestRun).toBe(false);
    expect(engine.gameIsRunning).toBe(true);
  });

  it('loses the mini-game after missing 3 flaming letters without changing player color', () => {
    const rng = createDeterministicRng(44);
    const state = startForestRunState(rng);
    expect(state.hp).toBe(3);

    // Wrong key returns 'miss' without instantly losing a heart
    const wrongKey = state.letters[0].char === 'A' ? 'B' : 'A';
    expect(handleForestRunKeyInput(state, wrongKey)).toBe('miss');
    expect(state.hp).toBe(3);

    let lost = false;
    for (let i = 0; i < 120; i++) {
      const ev = updateForestRun(state, 0.25, rng);
      if (ev === 'lost') {
        lost = true;
        break;
      }
    }

    expect(lost).toBe(true);
    expect(state.hp).toBe(0);
    expect(state.status).toBe('lost');
  });

  it('triggers again at multiples of 5 mushrooms (5, 10, 15...) and scales speed up by level', () => {
    // Speed starts slow on level 1 and strictly increases on higher levels
    let prevSpeed = 0;
    for (let lvl = 1; lvl <= 9; lvl++) {
      const mult = getForestSpeedMultiplier(lvl);
      const state = startForestRunState(createDeterministicRng(lvl), lvl);
      expect(state.speedMultiplier).toBe(mult);
      expect(state.letters[0].speed).toBeGreaterThan(prevSpeed);
      prevSpeed = state.letters[0].speed;
    }
    expect(getForestSpeedMultiplier(1)).toBeLessThan(1);
    expect(getForestSpeedMultiplier(9)).toBeGreaterThan(1.5);

    // Verify triggering at BOTH 5 and 10 mushrooms within level2 (16 shrooms)
    const engine = new GameEngine({
      rng: createDeterministicRng(52),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level2');
    for (const s of engine.snakes) s.removed = true;
    const checkShrooms = () => (engine as unknown as { checkShrooms: () => void }).checkShrooms();

    const collectUntil = (target: number) => {
      for (const sh of engine.shroomsList) {
        if (sh.dying || sh.removed) continue;
        if (engine.shrooms >= target) break;
        const adj = getNeighbors(sh.x, sh.y)[0];
        engine.player.x = adj.x;
        engine.player.y = adj.y;
        checkShrooms();
      }
    };

    collectUntil(5);
    expect(engine.shrooms).toBeGreaterThanOrEqual(5);
    expect(engine.atForestRun).toBe(true);
    engine.closeForestRun();
    expect(engine.atForestRun).toBe(false);

    // Collecting 6–9 does not re-trigger
    collectUntil(9);
    if (engine.shrooms < 10) {
      expect(engine.atForestRun).toBe(false);
    }

    // Reaching 10 triggers the Forest Run again!
    collectUntil(10);
    expect(engine.shrooms).toBeGreaterThanOrEqual(10);
    expect(engine.atForestRun).toBe(true);
  });
});

describe('Road Word Steps', () => {
  it('generates WORDS_BANK words, 3-6 digit integers, and 1st-9th ordinals by mode', () => {
    const rng = createDeterministicRng(2026);
    const bankLower = new Set(WORDS_BANK.map((w) => w.toLowerCase()));

    // Letters mode: valid WORDS_BANK word starting with preferred letter (or fallback if none exists)
    for (const pref of ['a', 'c', 's', 'w', 'x']) {
      const token = generateRoadToken(GameMode.LETTERS, pref, new Set(), 6, rng);
      expect(bankLower.has(token)).toBe(true);
      expect(token.length).toBeGreaterThanOrEqual(2);
      if (pref !== 'x') {
        expect(token[0]).toBe(pref);
      }
    }

    // Numbers mode: positive integer with 3 to 6 digits and no leading zero
    for (let i = 0; i < 40; i++) {
      const token = generateRoadToken(GameMode.NUMBERS, String(i % 10), new Set(), 6, rng);
      expect(/^[1-9]\d{2,5}$/.test(token)).toBe(true);
    }

    // Hybrid mode: ordinals 1st through 9th
    const validOrdinals = new Set(['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th']);
    for (let i = 0; i < 40; i++) {
      const token = generateRoadToken(GameMode.HARDCODE, String((i % 9) + 1), new Set(), 6, rng);
      expect(validOrdinals.has(token)).toBe(true);
    }
  });

  it('expands one road direction and flips with fading letters when choosing the other direction', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(73),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level1');
    for (const s of engine.snakes) s.removed = true;

    // Find a road cell with at least 2 connected walkable road directions
    let forkCell: { x: number; y: number } | null = null;
    for (const rk of engine.roadNetwork.roadCells) {
      const [rx, ry] = rk.split(',').map(Number);
      engine.player.x = rx;
      engine.player.y = ry;
      engine.randomizeLetters();
      engine.checkLetters();
      engine.refreshRoadWords();
      if (engine.roadBranches.length === 2) {
        forkCell = { x: rx, y: ry };
        break;
      }
    }

    expect(forkCell).not.toBeNull();
    expect(engine.roadBranches).toHaveLength(2);
    const expanded = engine.roadBranches.find((b) => b.expanded)!;
    const collapsed = engine.roadBranches.find((b) => !b.expanded)!;
    expect(expanded).toBeDefined();
    expect(collapsed).toBeDefined();
    expect(expanded.word.length).toBeGreaterThanOrEqual(2);
    expect(collapsed.word.length).toBeGreaterThanOrEqual(2);

    // Selecting the other direction's first letter flips the branches and fades trailing letters
    const prevTrailingCount = expanded.steps.length - 1;
    expect(engine.handleMoveKey(collapsed.word[0])).toBe('hit');
    expect(expanded.expanded).toBe(false);
    expect(collapsed.expanded).toBe(true);
    expect(engine.fadingRoadLetters).toHaveLength(prevTrailingCount);
    expect(engine.player.x).toBe(forkCell!.x);
    expect(engine.player.y).toBe(forkCell!.y);

    // Fading letters clear cleanly once their animation finishes
    for (let i = 0; i < 8; i++) {
      engine.update(0.1);
    }
    expect(engine.fadingRoadLetters).toHaveLength(0);
  });

  it('steps through every character of an expanded road word', () => {
    const engine = new GameEngine({
      rng: createDeterministicRng(88),
      nowMs: () => 1000,
      snakesMoveOnTypo: false,
    });
    engine.startNewGame('level1');
    for (const s of engine.snakes) s.removed = true;

    const startBranch = engine.roadBranches.find((b) => b.expanded)!;
    expect(startBranch).toBeDefined();
    const word = startBranch.word;
    expect(word.length).toBeGreaterThanOrEqual(2);

    for (const ch of word) {
      expect(engine.handleMoveKey(ch)).toBe('hit');
      engine.flushMoveAnimation();
    }
    expect(engine.fails).toBe(0);
  });
});

describe('Game State Persistence Across Reloads', () => {
  function createMemorySaveStorage(): SaveStorage {
    const map = new Map<string, string>();
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    };
  }

  it('saves and restores full game status including trophies, crown, color, score, and active encounters', () => {
    const storage = createMemorySaveStorage();
    const eng = new GameEngine({
      rng: createDeterministicRng(99),
      nowMs: () => 5000,
      snakesMoveOnTypo: false,
    });
    eng.startNewGame('level4');
    eng.baseScore = 4500;
    eng.shrooms = 5;
    eng.fails = 1;
    eng.snakeTrophies = 3;
    eng.playerColorTier = 2;
    eng.gameMode = GameMode.NUMBERS;
    eng.player.x = 2;
    eng.player.y = 0;

    // Open a War Room battle and partially type an answer
    const snake = eng.snakes[0];
    const adj = getNeighbors(snake.x, snake.y).find((n) => !CANT_MOVE.has(eng.getCell(n.x, n.y)))!;
    eng.player.x = adj.x;
    eng.player.y = adj.y;
    (eng as unknown as { checkSnakes: () => void }).checkSnakes();
    eng.setWarRoomInput(eng.warRoom.currentWords[0]);
    eng.warRoom.timeRemainingSec = 87.5;

    const saved = saveAppState(
      {
        version: SAVE_STATE_VERSION,
        scene: 'game',
        engine: eng.exportSnapshot(),
        savedAt: Date.now(),
      },
      storage,
    );
    expect(saved).toBe(true);

    // Reload into a brand-new GameEngine instance
    const reloadedData = loadAppState(storage);
    expect(reloadedData).not.toBeNull();
    const eng2 = new GameEngine({
      rng: createDeterministicRng(100),
      nowMs: () => 9000,
      snakesMoveOnTypo: false,
    });
    expect(eng2.loadSnapshot(reloadedData!.engine)).toBe(true);

    expect(eng2.currentMap.id).toBe('level4');
    expect(eng2.baseScore).toBe(4500);
    expect(eng2.shrooms).toBe(5);
    expect(eng2.fails).toBe(1);
    expect(eng2.snakeTrophies).toBe(3);
    expect(eng2.crownTier).toBe(1);
    expect(eng2.playerColorTier).toBe(2);
    expect(eng2.gameMode).toBe(GameMode.NUMBERS);
    expect(eng2.player.x).toBe(adj.x);
    expect(eng2.player.y).toBe(adj.y);
    expect(eng2.atWar).toBe(true);
    expect(eng2.warRoom.timeRemainingSec).toBe(87.5);
    expect(eng2.warRoom.inputText).toBe(eng.warRoom.inputText);
    expect(eng2.warRoom.currentWords).toEqual(eng.warRoom.currentWords);

    // Clearing state removes saved game cleanly
    clearAppState(storage);
    expect(loadAppState(storage)).toBeNull();
  });
});
