import type { Direction, GameModeValue } from './types';

// Exact tile & grid geometry from engine.cfg, game.tscn, and entity.tscn
export const SHIFT_X = 10;
export const SHIFT_Y = 13;
export const TILE_W = 20;
export const TILE_H = 22;
export const UNIT_W = 16;
export const UNIT_H = 16;

// Clear color from engine.cfg: #ff306082
export const CLEAR_COLOR = '#306082';

// Exact scoring constants from game.tscn
export const POINTS_PERFECT = 1000;
export const POINTS_DIRTY = 100;
export const POINTS_ROAD = 10;
export const POINTS_SHROOM = 100;
export const POINTS_FAIL = -250;
export const POINTS_NO_FAIL_RATIO = 4;
export const POINTS_HI = 10;

// Exact character pools from game.tscn
export const LETTERS: readonly string[] = [
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i',
  'j', 'k', 'l', 'm', 'n', 'o', 'p', 'r',
  's', 't', 'u', 'w', 'v', 'x', 'y', 'z',
];

export const NUMBERS: readonly string[] = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
];

export const MIXED_SAFE: readonly string[] = [
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h',
  'j', 'k', 'l', 'm', 'n', 'p', 'r',
  's', 't', 'u', 'w', 'v', 'x', 'y',
  '3', '4', '5', '6', '7', '8', '9',
];

// Exact word bank from war_room.tscn
export const WORDS_BANK: readonly string[] = [
  'hello', 'p1x', 'world', 'game', 'games',
  'history', 'pga', 'event', 'snake', 'mushroom',
  'cat', 'dog', 'rat', 'woman', 'poland',
];

// Tile IDs from game.tscn & terrain-tileset.tres
export const TILE_SHROOM = 28;
export const TILE_SNAKE = 29;
export const TILE_GRASS = 5;
export const TILE_TRIGGER: readonly number[] = [21, 22, 23];
export const TILE_TRIGGER_EMPTY = 20;

// Exact blocked terrain tile IDs from game.tscn
export const CANT_MOVE: ReadonlySet<number> = new Set([-1, 0, 1, 2, 6, 7]);

// Initial HP & War Room settings from game.tscn Globals
export const INITIAL_PLAYER_HP = 3;
export const INITIAL_SNAKE_HP = 3;
export const SNAKE_WORDS_COUNT = 3;

// Movement animation duration (entity.tscn length=1.5 at playback/speed=4.0 => 0.375s;
// the hop lands at t=1.0/4.0 = 0.25s and fades slightly until 0.375s; we make it crisp ~0.26s)
export const MOVE_ANIM_DURATION_SEC = 0.26;
export const DIE_ANIM_DURATION_SEC = 0.5;

// Direction metadata matching spawn_letters in game.tscn
export const DIRECTION_OFFSETS: ReadonlyArray<{
  direction: Direction;
  offsetX: number;
  offsetY: number;
  frame: number;
  flipH: boolean;
}> = [
  { direction: 'a', offsetX: -2 * SHIFT_X, offsetY: 0, frame: 8, flipH: true },
  { direction: 'd', offsetX: 2 * SHIFT_X, offsetY: 0, frame: 8, flipH: false },
  { direction: 'q', offsetX: -SHIFT_X, offsetY: -SHIFT_Y, frame: 7, flipH: true },
  { direction: 'e', offsetX: SHIFT_X, offsetY: -SHIFT_Y, frame: 7, flipH: false },
  { direction: 'z', offsetX: -SHIFT_X, offsetY: SHIFT_Y, frame: 6, flipH: true },
  { direction: 'c', offsetX: SHIFT_X, offsetY: SHIFT_Y, frame: 6, flipH: false },
];

export const MODE_LABELS: Record<GameModeValue, string> = {
  0: 'LETTERS',
  1: 'NUMBERS',
  2: 'HARDCORE',
};

export interface TileRegion {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Exact Rect2 atlas mapping from terrain-tileset.tres (sprites/hexes.png 200x220)
export const TILESET_REGIONS: Readonly<Record<number, TileRegion>> = {
  0: { name: 'water', x: 0, y: 0, w: 20, h: 22 },
  1: { name: 'water2', x: 0, y: 22, w: 20, h: 22 },
  2: { name: 'mountains', x: 0, y: 44, w: 20, h: 22 },
  3: { name: 'ground', x: 20, y: 22, w: 20, h: 22 },
  4: { name: 'dunes', x: 20, y: 44, w: 20, h: 22 },
  5: { name: 'grass', x: 40, y: 66, w: 20, h: 22 },
  6: { name: 'forest', x: 0, y: 66, w: 20, h: 22 },
  7: { name: 'forest2', x: 40, y: 44, w: 20, h: 22 },
  8: { name: 'road', x: 60, y: 0, w: 20, h: 22 },
  9: { name: 'road1', x: 60, y: 22, w: 20, h: 22 },
  10: { name: 'road2', x: 60, y: 44, w: 20, h: 22 },
  11: { name: 'road3', x: 60, y: 66, w: 20, h: 22 },
  12: { name: 'road4', x: 60, y: 88, w: 20, h: 22 },
  13: { name: 'road5', x: 80, y: 0, w: 20, h: 22 },
  14: { name: 'road6', x: 80, y: 22, w: 20, h: 22 },
  15: { name: 'road7', x: 80, y: 44, w: 20, h: 22 },
  16: { name: 'road9', x: 80, y: 66, w: 20, h: 22 },
  17: { name: 'road10', x: 80, y: 88, w: 20, h: 22 },
  18: { name: 'road8', x: 100, y: 0, w: 20, h: 22 },
  19: { name: 'target3', x: 120, y: 0, w: 20, h: 22 },
  20: { name: 'target7', x: 140, y: 22, w: 20, h: 22 },
  21: { name: 'target4', x: 140, y: 0, w: 20, h: 22 },
  22: { name: 'target5', x: 160, y: 0, w: 20, h: 22 },
  23: { name: 'target6', x: 180, y: 0, w: 20, h: 22 },
  24: { name: 'target1', x: 100, y: 22, w: 20, h: 22 },
  25: { name: 'target2', x: 100, y: 44, w: 20, h: 22 },
  26: { name: 'target8', x: 100, y: 66, w: 20, h: 22 },
  27: { name: 'target9', x: 100, y: 88, w: 20, h: 22 },
  28: { name: 'shroom', x: 0, y: 88, w: 20, h: 22 },
  29: { name: 'snake', x: 20, y: 88, w: 20, h: 22 },
  30: { name: 'forest3', x: 40, y: 88, w: 20, h: 22 },
  31: { name: 'forest4', x: 20, y: 66, w: 20, h: 22 },
  32: { name: 'forest5', x: 40, y: 110, w: 20, h: 22 },
};

// Default seeded high scores from menu.tscn
export const DEFAULT_HIGH_SCORES = [
  { nick: 'P1X', score: 9000 },
  { nick: 'P1X', score: 8000 },
  { nick: 'P1X', score: 7000 },
  { nick: 'P1X', score: 6000 },
  { nick: 'P1X', score: 5000 },
  { nick: 'P1X', score: 4000 },
  { nick: 'P1X', score: 3000 },
  { nick: 'P1X', score: 2000 },
  { nick: 'P1X', score: 1000 },
] as const;
