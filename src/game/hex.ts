import { SHIFT_X, SHIFT_Y } from './constants';
import type { Direction, HexCoord, PixelPoint } from './types';

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function isOddRow(y: number): boolean {
  return (y & 1) !== 0;
}

/**
 * Decodes Godot 2 TileMap `tile_data = IntArray(posKey, tileId, ...)`
 * into a Map keyed by `${x},${y}`.
 */
export function decodeGodotTileData(intArray: readonly number[]): Map<string, number> {
  const cells = new Map<string, number>();
  for (let i = 0; i + 1 < intArray.length; i += 2) {
    const raw = intArray[i] >>> 0;
    const low = raw & 0xffff;
    const high = (raw >>> 16) & 0xffff;
    const x = low >= 0x8000 ? low - 0x10000 : low;
    const y = high >= 0x8000 ? high - 0x10000 : high;
    const tileId = intArray[i + 1];
    cells.set(cellKey(x, y), tileId);
  }
  return cells;
}

export interface DecodedTile {
  x: number;
  y: number;
  tileId: number;
}

/**
 * Returns tiles sorted back-to-front by (y, x) matching Godot's TileMap y_sort.
 */
export function getSortedTiles(cells: ReadonlyMap<string, number>): DecodedTile[] {
  const list: DecodedTile[] = [];
  for (const [k, tileId] of cells.entries()) {
    const sep = k.indexOf(',');
    const x = Number(k.slice(0, sep));
    const y = Number(k.slice(sep + 1));
    list.push({ x, y, tileId });
  }
  list.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  return list;
}

/**
 * Exact odd-r horizontal hex pixel projection matching entity.tscn `set_position`:
 *   new_x = x * SHIFT_X * 2 + (y % 2 != 0 ? SHIFT_X : 0)
 *   new_y = y * SHIFT_Y
 */
export function hexToPixel(x: number, y: number): PixelPoint {
  return {
    x: x * SHIFT_X * 2 + (isOddRow(y) ? SHIFT_X : 0),
    y: y * SHIFT_Y,
  };
}

/**
 * Computes the adjacent hex coordinate in one of the 6 movement directions ('a','d','q','e','z','c').
 * Matches game.tscn `check_letters` + `move_player` identically for positive and negative coordinates.
 */
export function getNeighborCoord(x: number, y: number, direction: Direction): HexCoord {
  const odd = isOddRow(y);
  switch (direction) {
    case 'a':
      return { x: x - 1, y };
    case 'd':
      return { x: x + 1, y };
    case 'q':
      return { x: odd ? x : x - 1, y: y - 1 };
    case 'e':
      return { x: odd ? x + 1 : x, y: y - 1 };
    case 'z':
      return { x: odd ? x : x - 1, y: y + 1 };
    case 'c':
      return { x: odd ? x + 1 : x, y: y + 1 };
  }
}

export function getNeighbors(x: number, y: number): HexCoord[] {
  return [
    getNeighborCoord(x, y, 'a'),
    getNeighborCoord(x, y, 'd'),
    getNeighborCoord(x, y, 'q'),
    getNeighborCoord(x, y, 'e'),
    getNeighborCoord(x, y, 'z'),
    getNeighborCoord(x, y, 'c'),
  ];
}

/**
 * Exact match for entity.tscn `check_near_by(p)`.
 */
export function isAdjacentHex(a: HexCoord, b: HexCoord): boolean {
  if (a.y === b.y && (a.x + 1 === b.x || a.x - 1 === b.x)) return true;
  if (a.x === b.x && (a.y - 1 === b.y || a.y + 1 === b.y)) return true;
  if (!isOddRow(a.y)) {
    if (a.x - 1 === b.x && (a.y - 1 === b.y || a.y + 1 === b.y)) return true;
  } else {
    if (a.x + 1 === b.x && (a.y - 1 === b.y || a.y + 1 === b.y)) return true;
  }
  return false;
}

/**
 * Exact hex-grid step distance using odd-r -> cube coordinate conversion.
 */
export function hexDistance(a: HexCoord, b: HexCoord): number {
  const ax = a.x - ((a.y - (a.y & 1)) >> 1);
  const az = a.y;
  const ay = -ax - az;

  const bx = b.x - ((b.y - (b.y & 1)) >> 1);
  const bz = b.y;
  const by = -bx - bz;

  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

/**
 * Finds the best single-step move from `from` closer to `target` using bounded BFS,
 * never stepping onto `target` itself (snakes attack when adjacent).
 */
export function findNextStepToward(
  from: HexCoord,
  target: HexCoord,
  canEnter: (x: number, y: number) => boolean,
  maxDepth = 10,
): HexCoord | null {
  if (isAdjacentHex(from, target) || (from.x === target.x && from.y === target.y)) {
    return null;
  }

  const startKey = cellKey(from.x, from.y);
  const visited = new Set<string>([startKey]);
  const queue: Array<{ coord: HexCoord; firstStep: HexCoord | null; depth: number }> = [
    { coord: from, firstStep: null, depth: 0 },
  ];

  let bestFallback: { step: HexCoord; dist: number } | null = null;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= maxDepth) continue;

    for (const next of getNeighbors(current.coord.x, current.coord.y)) {
      if (next.x === target.x && next.y === target.y) continue;
      const k = cellKey(next.x, next.y);
      if (visited.has(k)) continue;
      if (!canEnter(next.x, next.y)) continue;

      visited.add(k);
      const firstStep = current.firstStep ?? next;

      if (isAdjacentHex(next, target)) {
        return firstStep;
      }

      const d = hexDistance(next, target);
      if (bestFallback === null || d < bestFallback.dist) {
        bestFallback = { step: firstStep, dist: d };
      }

      queue.push({ coord: next, firstStep, depth: current.depth + 1 });
    }
  }

  if (bestFallback && bestFallback.dist < hexDistance(from, target)) {
    return bestFallback.step;
  }
  return null;
}
