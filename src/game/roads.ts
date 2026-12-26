import {
  CANT_MOVE,
  ROAD_TILE_IDS,
  TILE_GATE_LOCKED,
  TILE_GATE_OPEN,
  TILE_TRIGGER,
  TILE_TRIGGER_EMPTY,
} from './constants';
import { cellKey, getNeighbors } from './hex';
import type { HexCoord } from './types';

export interface RoadEdge {
  from: HexCoord;
  to: HexCoord;
}

export interface RoadNetwork {
  edges: RoadEdge[];
  roadCells: Set<string>;
}

function stepCost(tile: number): number {
  if (ROAD_TILE_IDS.has(tile) || TILE_TRIGGER.includes(tile) || tile === TILE_TRIGGER_EMPTY) {
    return 1;
  }
  if (tile === TILE_GATE_LOCKED || tile === TILE_GATE_OPEN) {
    return 1.2;
  }
  if (tile === 3) {
    return 1.5; // prefer warm dirt ground
  }
  if (tile === 5 || tile === 4) {
    return 2.4; // grass / dunes
  }
  return 3.2; // light woods
}

/**
 * Finds a weighted shortest walkable path between `from` and `to`,
 * hugging existing road tiles and dirt ground when available.
 */
function findShortestRoadPath(
  terrain: ReadonlyMap<string, number>,
  from: HexCoord,
  to: HexCoord,
): HexCoord[] | null {
  const startKey = cellKey(from.x, from.y);
  const goalKey = cellKey(to.x, to.y);
  if (startKey === goalKey) return [from];

  const dist = new Map<string, number>([[startKey, 0]]);
  const prev = new Map<string, string>();
  const coords = new Map<string, HexCoord>([[startKey, from]]);
  const open: Array<{ key: string; cost: number }> = [{ key: startKey, cost: 0 }];
  const closed = new Set<string>();

  while (open.length > 0) {
    // Pick lowest-cost node
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].cost < open[bestIdx].cost) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (closed.has(cur.key)) continue;
    closed.add(cur.key);

    if (cur.key === goalKey) {
      const path: HexCoord[] = [];
      let k: string | undefined = goalKey;
      while (k !== undefined) {
        const c = coords.get(k);
        if (c) path.push(c);
        k = prev.get(k);
      }
      path.reverse();
      return path;
    }

    const curCoord = coords.get(cur.key)!;
    for (const next of getNeighbors(curCoord.x, curCoord.y)) {
      const nk = cellKey(next.x, next.y);
      if (closed.has(nk)) continue;
      const tile = terrain.get(nk) ?? -1;
      if (CANT_MOVE.has(tile)) continue;

      const nextCost = cur.cost + stepCost(tile);
      const known = dist.get(nk);
      if (known === undefined || nextCost < known) {
        dist.set(nk, nextCost);
        prev.set(nk, cur.key);
        coords.set(nk, next);
        open.push({ key: nk, cost: nextCost });
      }
    }
  }

  return null;
}

/**
 * Builds a connected Minimum-Spanning-Tree road network linking `start` and all `cities`
 * over walkable terrain tiles (routing cleanly through locked gates for barrier-enclosed cities).
 */
export function buildCityRoadNetwork(
  terrain: ReadonlyMap<string, number>,
  start: HexCoord,
  cities: readonly HexCoord[],
): RoadNetwork {
  const nodes: HexCoord[] = [start, ...cities];
  const connected = new Set<number>([0]);
  const edgeKeys = new Set<string>();
  const edges: RoadEdge[] = [];
  const roadCells = new Set<string>();

  const addPath = (path: readonly HexCoord[]) => {
    for (const c of path) {
      roadCells.add(cellKey(c.x, c.y));
    }
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i];
      const b = path[i + 1];
      const ka = cellKey(a.x, a.y);
      const kb = cellKey(b.x, b.y);
      const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (!edgeKeys.has(ek)) {
        edgeKeys.add(ek);
        edges.push({ from: a, to: b });
      }
    }
  };

  while (connected.size < nodes.length) {
    let bestNodeIdx = -1;
    let bestPath: HexCoord[] | null = null;
    let bestLen = Infinity;

    for (const ci of connected) {
      for (let ni = 0; ni < nodes.length; ni++) {
        if (connected.has(ni)) continue;
        const path = findShortestRoadPath(terrain, nodes[ci], nodes[ni]);
        if (path && path.length < bestLen) {
          bestLen = path.length;
          bestNodeIdx = ni;
          bestPath = path;
        }
      }
    }

    if (bestNodeIdx < 0 || !bestPath) break;
    connected.add(bestNodeIdx);
    addPath(bestPath);
  }

  return { edges, roadCells };
}
