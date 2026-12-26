import {
  CANT_MOVE,
  TILE_BARRIER,
  TILE_GATE_LOCKED,
  TILE_GRASS,
  TILE_ROAD_AUTO,
  TILE_SHROOM,
  TILE_SNAKE,
  TILE_TRIGGER,
  TILE_TRIGGER_EMPTY,
} from './constants';
import { cellKey, getNeighbors, hexDistance } from './hex';
import { buildCityRoadNetwork } from './roads';
import type { HexCoord } from './types';

export interface IslandLobe {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  weight?: number;
}

export interface LevelSpec {
  seed: number;
  cityCount: number;
  snakeCount: number;
  shroomCount: number;
  gatedCityCount?: number;
  lobes: readonly IslandLobe[];
  coastThreshold?: number;
  forestDensity?: number;
  mountainDensity?: number;
  lightTreeDensity?: number;
  centerMountainRadius?: number;
  lakeCoves?: readonly IslandLobe[];
}

const TILE_DEEP_WATER = 0;
const TILE_SHALLOW_WATER = 1;
const TILE_MOUNTAIN = 2;
const TILE_GROUND = 3;
const TILE_DUNES = 4;
const TILE_FOREST = 6;
const TILE_FOREST2 = 7;
const LIGHT_TREES = [30, 31, 32] as const;

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Deterministic spatial hash in [0, 1) for natural terrain noise.
 */
function coordHash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 0x100000000;
}

/**
 * Packs signed 16-bit (x, y) into Godot 2 TileMap IntArray key format.
 */
export function encodeGodotCoord(x: number, y: number): number {
  const low = x & 0xffff;
  const high = y & 0xffff;
  return ((high << 16) | low) | 0;
}

function parseCoord(key: string): HexCoord {
  const sep = key.indexOf(',');
  return {
    x: Number(key.slice(0, sep)),
    y: Number(key.slice(sep + 1)),
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

function pickBestPathStep(
  from: HexCoord,
  to: HexCoord,
  allowed: (c: HexCoord) => boolean,
  rng: () => number,
): HexCoord | null {
  const neighbors = getNeighbors(from.x, from.y).filter(allowed);
  if (neighbors.length === 0) return null;
  const currentDist = hexDistance(from, to);
  let best: HexCoord[] = [];
  let bestScore = Infinity;
  for (const n of neighbors) {
    const d = hexDistance(n, to);
    const jitter = (rng() - 0.5) * 0.65;
    const score = d + jitter;
    if (d <= currentDist && score < bestScore) {
      bestScore = score;
      best = [n];
    }
  }
  if (best.length > 0) return best[0];
  neighbors.sort((a, b) => hexDistance(a, to) - hexDistance(b, to));
  return neighbors[0];
}

function carveTrail(
  cells: Map<string, number>,
  from: HexCoord,
  to: HexCoord,
  rng: () => number,
): void {
  let cur = { ...from };
  const maxSteps = hexDistance(from, to) * 4 + 20;
  for (let step = 0; step < maxSteps; step++) {
    if (cur.x === to.x && cur.y === to.y) break;
    const next = pickBestPathStep(cur, to, () => true, rng);
    if (!next) break;
    cur = next;
    if (cur.x === 0 && cur.y === 0) continue;
    if (cur.x === to.x && cur.y === to.y) continue;
    const k = cellKey(cur.x, cur.y);
    const existing = cells.get(k);
    if (
      existing === undefined ||
      existing === TILE_DEEP_WATER ||
      existing === TILE_SHALLOW_WATER ||
      existing === TILE_MOUNTAIN ||
      existing === TILE_FOREST ||
      existing === TILE_FOREST2
    ) {
      cells.set(k, TILE_GROUND);
    } else if (existing === TILE_GRASS || existing === TILE_DUNES) {
      // Turn most trail tiles into dirt ground for readable island paths
      if (rng() < 0.72) {
        cells.set(k, TILE_GROUND);
      }
    }
  }
}

function computeReachable(
  cells: ReadonlyMap<string, number>,
  origin: HexCoord,
  blockedExtras?: ReadonlySet<string>,
): Set<string> {
  const visited = new Set<string>([cellKey(origin.x, origin.y)]);
  const queue: HexCoord[] = [origin];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const n of getNeighbors(cur.x, cur.y)) {
      const k = cellKey(n.x, n.y);
      if (visited.has(k)) continue;
      if (blockedExtras?.has(k)) continue;
      const tile = cells.get(k) ?? -1;
      if (!CANT_MOVE.has(tile)) {
        visited.add(k);
        queue.push(n);
      }
    }
  }
  return visited;
}

/**
 * Generates a deterministic, guaranteed-solvable Godot TileMap IntArray for a level.
 */
export function generateLevelTileData(spec: LevelSpec): readonly number[] {
  const rng = createRng(spec.seed);
  const coastThreshold = spec.coastThreshold ?? 0.92;
  const forestDensity = spec.forestDensity ?? 0.16;
  const mountainDensity = spec.mountainDensity ?? 0.08;
  const lightTreeDensity = spec.lightTreeDensity ?? 0.11;

  // Determine bounding box from lobes with water padding
  let minX = -6;
  let maxX = 6;
  let minY = -6;
  let maxY = 6;
  for (const lobe of spec.lobes) {
    minX = Math.min(minX, Math.floor(lobe.cx - lobe.rx - 2));
    maxX = Math.max(maxX, Math.ceil(lobe.cx + lobe.rx + 2));
    minY = Math.min(minY, Math.floor(lobe.cy - lobe.ry - 2));
    maxY = Math.max(maxY, Math.ceil(lobe.cy + lobe.ry + 2));
  }

  const cells = new Map<string, number>();
  const landElevation = new Map<string, number>();

  // 1. Evaluate organic multi-lobe island height field
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      let height = 0;
      for (const lobe of spec.lobes) {
        const dx = (x - lobe.cx) / lobe.rx;
        const dy = (y - lobe.cy) / lobe.ry;
        const distSq = dx * dx + dy * dy;
        const w = lobe.weight ?? 1.0;
        const contrib = w * Math.max(0, 1.35 - distSq);
        height = Math.max(height, contrib);
      }

      if (spec.lakeCoves) {
        for (const cove of spec.lakeCoves) {
          const dx = (x - cove.cx) / cove.rx;
          const dy = (y - cove.cy) / cove.ry;
          const distSq = dx * dx + dy * dy;
          if (distSq < 1.0) {
            height -= (1.0 - distSq) * (cove.weight ?? 0.9);
          }
        }
      }

      // Organic coastline jitter
      const n1 = coordHash(x, y, spec.seed + 17) - 0.5;
      const n2 = coordHash(Math.floor(x / 2), Math.floor(y / 2), spec.seed + 53) - 0.5;
      height += n1 * 0.18 + n2 * 0.22;

      // Always keep start platform firmly on land
      if (hexDistance({ x, y }, { x: 0, y: 0 }) <= 2) {
        height = Math.max(height, coastThreshold + 0.35);
      }

      const k = cellKey(x, y);
      if (height >= coastThreshold) {
        landElevation.set(k, height - coastThreshold);
        cells.set(k, TILE_GRASS);
      }
    }
  }

  // 2. Assign biomes on land (dunes near coast, grass/ground interior, mountains/forests)
  for (const [k, elev] of landElevation.entries()) {
    const coord = parseCoord(k);
    const waterNeighbors = getNeighbors(coord.x, coord.y).filter(
      (n) => !landElevation.has(cellKey(n.x, n.y)),
    ).length;

    const r = coordHash(coord.x, coord.y, spec.seed + 101);
    const distStart = hexDistance(coord, { x: 0, y: 0 });

    if (distStart <= 1) {
      cells.set(k, distStart === 0 ? TILE_TRIGGER_EMPTY : TILE_GROUND);
      continue;
    }

    if (waterNeighbors > 0 || elev < 0.14) {
      cells.set(k, r < 0.65 ? TILE_DUNES : TILE_GROUND);
      continue;
    }

    const inCenterMountains =
      spec.centerMountainRadius !== undefined &&
      distStart > 2 &&
      Math.hypot(coord.x, coord.y) < spec.centerMountainRadius &&
      r < 0.42;

    if (inCenterMountains || (elev > 0.32 && r < mountainDensity)) {
      cells.set(k, TILE_MOUNTAIN);
    } else if (r < mountainDensity + forestDensity) {
      cells.set(k, r % 0.02 < 0.01 ? TILE_FOREST : TILE_FOREST2);
    } else if (r < mountainDensity + forestDensity + lightTreeDensity) {
      const treeIdx = Math.floor(coordHash(coord.x, coord.y, spec.seed + 211) * LIGHT_TREES.length);
      cells.set(k, LIGHT_TREES[treeIdx]);
    } else if (elev > 0.24 && coordHash(coord.x, coord.y, spec.seed + 307) < 0.22) {
      cells.set(k, TILE_GROUND);
    } else {
      cells.set(k, TILE_GRASS);
    }
  }

  // 3. Ensure every lobe center connects to (0, 0) before selecting cities
  for (const lobe of spec.lobes) {
    const cx = Math.round(lobe.cx);
    const cy = Math.round(lobe.cy);
    if (cx !== 0 || cy !== 0) {
      carveTrail(cells, { x: 0, y: 0 }, { x: cx, y: cy }, rng);
    }
  }

  // 4. Pick well-spaced city positions across the reachable landmass
  const walkableBeforeCities = [...computeReachable(cells, { x: 0, y: 0 })]
    .map(parseCoord)
    .filter((c) => {
      const d = hexDistance(c, { x: 0, y: 0 });
      const t = cells.get(cellKey(c.x, c.y));
      return d >= 4 && t !== undefined && !CANT_MOVE.has(t);
    });

  // Sort by angle + distance blend so cities distribute around the island
  const cities: HexCoord[] = [];
  const cityKeySet = new Set<string>();
  const targetSpacing = [7, 6, 5, 4, 3, 2];

  // Try picking well-distributed points across angular sectors first
  const candidates = [...walkableBeforeCities];
  shuffleInPlace(candidates, rng);

  for (const minDist of targetSpacing) {
    if (cities.length >= spec.cityCount) break;
    // Prefer candidates maximizing minimum distance to already placed cities
    while (cities.length < spec.cityCount) {
      let best: HexCoord | null = null;
      let bestScore = -1;
      for (const c of candidates) {
        const k = cellKey(c.x, c.y);
        if (cityKeySet.has(k)) continue;
        const dStart = hexDistance(c, { x: 0, y: 0 });
        if (dStart < Math.min(4, minDist)) continue;
        const dMinCity =
          cities.length === 0
            ? dStart
            : Math.min(...cities.map((ct) => hexDistance(c, ct)));
        if (dMinCity < minDist) continue;
        const score = dMinCity * 2.0 + dStart * 0.35 + rng() * 1.4;
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
      if (!best) break;
      cities.push(best);
      cityKeySet.add(cellKey(best.x, best.y));
    }
  }

  // Carve readable dirt paths linking start -> first cities and chaining cities together
  const orderedCities = [...cities].sort(
    (a, b) => hexDistance(a, { x: 0, y: 0 }) - hexDistance(b, { x: 0, y: 0 }),
  );
  if (orderedCities.length > 0) {
    carveTrail(cells, { x: 0, y: 0 }, orderedCities[0], rng);
    if (orderedCities.length > 1) {
      carveTrail(cells, { x: 0, y: 0 }, orderedCities[1], rng);
    }
    for (let i = 1; i < orderedCities.length; i++) {
      // Connect each city to its nearest earlier city (minimum spanning-like trail network)
      let nearest = orderedCities[0];
      let bestD = hexDistance(orderedCities[i], nearest);
      for (let j = 0; j < i; j++) {
        const d = hexDistance(orderedCities[i], orderedCities[j]);
        if (d < bestD) {
          bestD = d;
          nearest = orderedCities[j];
        }
      }
      carveTrail(cells, nearest, orderedCities[i], rng);
    }
  }

  // Guarantee start platform and city tiles
  cells.set(cellKey(0, 0), TILE_TRIGGER_EMPTY);
  for (const n of getNeighbors(0, 0)) {
    const nk = cellKey(n.x, n.y);
    const t = cells.get(nk);
    if (t === undefined || CANT_MOVE.has(t)) {
      cells.set(nk, TILE_GROUND);
    }
  }

  cities.forEach((city, idx) => {
    const tileId = TILE_TRIGGER[idx % TILE_TRIGGER.length];
    cells.set(cellKey(city.x, city.y), tileId);
    // Ensure at least 2 walkable neighbors around every city
    const neighbors = getNeighbors(city.x, city.y);
    let walkableCount = neighbors.filter((n) => !CANT_MOVE.has(cells.get(cellKey(n.x, n.y)) ?? -1)).length;
    for (const n of neighbors) {
      if (walkableCount >= 2) break;
      const nk = cellKey(n.x, n.y);
      if (CANT_MOVE.has(cells.get(nk) ?? -1)) {
        cells.set(nk, TILE_GROUND);
        walkableCount++;
      }
    }
  });

  // 4.5. Add physical barriers with locked gates around selected cities (levels 4+)
  const gatedCityCount = spec.gatedCityCount ?? 0;
  const gateKeySet = new Set<string>();
  const lockedGateTiles = new Set<string>();
  if (gatedCityCount > 0) {
    const cityCandidates = [...cities].sort(
      (a, b) => hexDistance(b, { x: 0, y: 0 }) - hexDistance(a, { x: 0, y: 0 }),
    );
    let builtGates = 0;

    for (const city of cityCandidates) {
      if (builtGates >= gatedCityCount) break;
      const neighbors = getNeighbors(city.x, city.y);
      // Avoid touching start platform, other cities, or existing barrier gates
      if (
        neighbors.some((n) => {
          const nk = cellKey(n.x, n.y);
          return (n.x === 0 && n.y === 0) || cityKeySet.has(nk) || gateKeySet.has(nk);
        })
      ) {
        continue;
      }

      // Sort neighbors closest to (0, 0) so the gate faces the player's natural approach
      const gateOptions = [...neighbors].sort(
        (a, b) => hexDistance(a, { x: 0, y: 0 }) - hexDistance(b, { x: 0, y: 0 }),
      );

      let placedForCity = false;
      for (const gatePos of gateOptions) {
        const snapshot = new Map<string, number | undefined>();
        for (const n of neighbors) {
          const nk = cellKey(n.x, n.y);
          snapshot.set(nk, cells.get(nk));
        }

        const gk = cellKey(gatePos.x, gatePos.y);
        for (const n of neighbors) {
          const nk = cellKey(n.x, n.y);
          cells.set(nk, nk === gk ? TILE_GATE_LOCKED : TILE_BARRIER);
        }

        // Check reachability with ALL gates open: every city must remain reachable
        const openReachable = computeReachable(cells, { x: 0, y: 0 });
        const allCitiesOpen = cities.every((c) => openReachable.has(cellKey(c.x, c.y)));

        // Check reachability with ALL locked gates closed: this city must be blocked
        const blockedSet = new Set<string>(lockedGateTiles);
        blockedSet.add(gk);
        const closedReachable = computeReachable(cells, { x: 0, y: 0 }, blockedSet);
        const citySealed = !closedReachable.has(cellKey(city.x, city.y));

        if (allCitiesOpen && citySealed) {
          gateKeySet.add(gk);
          lockedGateTiles.add(gk);
          builtGates++;
          placedForCity = true;
          break;
        }

        // Revert if barrier cut off another city or failed to seal this city
        for (const [nk, prevVal] of snapshot.entries()) {
          if (prevVal === undefined) cells.delete(nk);
          else cells.set(nk, prevVal);
        }
      }

      if (!placedForCity) continue;
    }
  }

  // 4.75. Paint connected road tiles between start and all cities (preserving start/cities/gates)
  const roadNet = buildCityRoadNetwork(cells, { x: 0, y: 0 }, cities);
  for (const rk of roadNet.roadCells) {
    if (rk === cellKey(0, 0)) continue;
    if (cityKeySet.has(rk) || gateKeySet.has(rk)) continue;
    const existing = cells.get(rk);
    if (existing !== undefined && !CANT_MOVE.has(existing)) {
      cells.set(rk, TILE_ROAD_AUTO);
    }
  }

  // 5. Place snakes on walkable tiles outside locked barriers with safe spawn distance >= 3
  const reachable = computeReachable(cells, { x: 0, y: 0 }, lockedGateTiles);
  const snakeCandidates = [...reachable]
    .map(parseCoord)
    .filter((c) => {
      const k = cellKey(c.x, c.y);
      if (cityKeySet.has(k) || gateKeySet.has(k)) return false;
      if (hexDistance(c, { x: 0, y: 0 }) < 3) return false;
      const t = cells.get(k);
      return (
        t !== undefined &&
        !CANT_MOVE.has(t) &&
        t !== TILE_TRIGGER_EMPTY &&
        t !== TILE_GATE_LOCKED
      );
    });
  shuffleInPlace(snakeCandidates, rng);

  const snakes: HexCoord[] = [];
  const snakeKeySet = new Set<string>();

  for (const minSnakeSpacing of [3, 2, 1]) {
    if (snakes.length >= spec.snakeCount) break;
    for (const c of snakeCandidates) {
      if (snakes.length >= spec.snakeCount) break;
      const k = cellKey(c.x, c.y);
      if (snakeKeySet.has(k)) continue;
      if (snakes.some((s) => hexDistance(s, c) < minSnakeSpacing)) continue;
      // Avoid crowding directly onto a city tile neighbor if we still have room
      if (
        minSnakeSpacing >= 2 &&
        cities.some((ct) => hexDistance(ct, c) <= 1)
      ) {
        continue;
      }
      // Keep gate threshold free so player can approach cleanly
      if (
        minSnakeSpacing >= 2 &&
        [...gateKeySet].some((gk) => hexDistance(parseCoord(gk), c) <= 1)
      ) {
        continue;
      }
      snakes.push(c);
      snakeKeySet.add(k);
      cells.set(k, TILE_SNAKE);
    }
  }

  // 6. Place shrooms on remaining walkable grass/ground/dune tiles
  const shroomCandidates = [...reachable]
    .map(parseCoord)
    .filter((c) => {
      const k = cellKey(c.x, c.y);
      if (cityKeySet.has(k) || snakeKeySet.has(k) || gateKeySet.has(k)) return false;
      if (c.x === 0 && c.y === 0) return false;
      const t = cells.get(k);
      return (
        t !== undefined &&
        !CANT_MOVE.has(t) &&
        t !== TILE_TRIGGER_EMPTY &&
        t !== TILE_GATE_LOCKED
      );
    });
  shuffleInPlace(shroomCandidates, rng);

  const shrooms: HexCoord[] = [];
  const shroomKeySet = new Set<string>();
  for (const minShroomSpacing of [2, 1]) {
    if (shrooms.length >= spec.shroomCount) break;
    for (const c of shroomCandidates) {
      if (shrooms.length >= spec.shroomCount) break;
      const k = cellKey(c.x, c.y);
      if (shroomKeySet.has(k)) continue;
      if (shrooms.some((s) => hexDistance(s, c) < minShroomSpacing)) continue;
      shrooms.push(c);
      shroomKeySet.add(k);
      cells.set(k, TILE_SHROOM);
    }
  }

  // 7. Surround land with shallow water halo (1) and deep ocean ring (0)
  const landKeys = [...cells.keys()];
  const shallowKeys = new Set<string>();
  for (const lk of landKeys) {
    const c = parseCoord(lk);
    for (const n of getNeighbors(c.x, c.y)) {
      const nk = cellKey(n.x, n.y);
      if (!cells.has(nk)) {
        cells.set(nk, TILE_SHALLOW_WATER);
        shallowKeys.add(nk);
      }
    }
  }

  for (const sk of shallowKeys) {
    const c = parseCoord(sk);
    for (const n of getNeighbors(c.x, c.y)) {
      const nk = cellKey(n.x, n.y);
      if (!cells.has(nk)) {
        cells.set(nk, TILE_DEEP_WATER);
      }
    }
  }

  // Add one extra outer deep-water border for cozy framing
  const outerSeeds = [...cells.entries()]
    .filter(([, t]) => t === TILE_DEEP_WATER)
    .map(([k]) => parseCoord(k));
  for (const c of outerSeeds) {
    for (const n of getNeighbors(c.x, c.y)) {
      const nk = cellKey(n.x, n.y);
      if (!cells.has(nk)) {
        cells.set(nk, TILE_DEEP_WATER);
      }
    }
  }

  // 8. Encode sorted by (y, x) into Godot TileMap IntArray
  const sortedEntries = [...cells.entries()]
    .map(([k, tileId]) => ({ coord: parseCoord(k), tileId }))
    .sort((a, b) => (a.coord.y !== b.coord.y ? a.coord.y - b.coord.y : a.coord.x - b.coord.x));

  const out: number[] = [];
  for (const { coord, tileId } of sortedEntries) {
    out.push(encodeGodotCoord(coord.x, coord.y), tileId);
  }
  return out;
}
