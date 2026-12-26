import { CANT_MOVE, WORDS_BANK } from './constants';
import { cellKey, getNeighborCoord, getNeighbors, hexToPixel } from './hex';
import type { RoadNetwork } from './roads';
import {
  GameMode,
  type Direction,
  type FadingRoadLetter,
  type GameModeValue,
  type HexCoord,
  type RoadWordBranch,
  type RoadWordStep,
} from './types';

export const ROAD_WORD_FADE_SEC = 0.52;

const ORDINALS: readonly string[] = [
  '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th',
];

const CLEAN_WORDS_BANK: readonly string[] = WORDS_BANK
  .map((w) => w.toLowerCase())
  .filter((w) => w.length >= 2 && /^[a-z]+$/.test(w));

const ALL_DIRS: readonly Direction[] = ['a', 'd', 'q', 'e', 'z', 'c'];

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Generates a road-step token matching the current game mode:
 * - LETTERS: random word from WORDS_BANK starting with `preferredStart` (if available)
 * - NUMBERS: random positive integer with 3 to 6 digits (first digit 1–9)
 * - HARDCORE (hybrid): random ordinal from `1st` through `9th`
 */
export function generateRoadToken(
  mode: GameModeValue,
  preferredStart: string | null,
  usedStarts: ReadonlySet<string>,
  preferredMaxLen: number,
  rng: () => number = Math.random,
): string {
  const pref = preferredStart?.toLowerCase() ?? null;

  if (mode === GameMode.NUMBERS) {
    const digits = 3 + Math.floor(rng() * 4); // 3, 4, 5, or 6 digits
    const validFirsts = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    let firstDigit: string;
    if (pref && validFirsts.includes(pref) && !usedStarts.has(pref)) {
      firstDigit = pref;
    } else {
      const avail = validFirsts.filter((d) => !usedStarts.has(d));
      firstDigit = avail.length > 0 ? pickRandom(avail, rng) : pickRandom(validFirsts, rng);
    }
    let out = firstDigit;
    for (let i = 1; i < digits; i++) {
      out += String(Math.floor(rng() * 10));
    }
    return out;
  }

  if (mode === GameMode.HARDCODE) {
    if (pref) {
      const match = ORDINALS.find((o) => o[0] === pref && !usedStarts.has(o[0]));
      if (match) return match;
    }
    const avail = ORDINALS.filter((o) => !usedStarts.has(o[0]));
    return avail.length > 0 ? pickRandom(avail, rng) : pickRandom(ORDINALS, rng);
  }

  // GameMode.LETTERS
  if (pref && !usedStarts.has(pref)) {
    const matching = CLEAN_WORDS_BANK.filter((w) => w[0] === pref);
    if (matching.length > 0) {
      const fit = matching.filter((w) => w.length <= Math.max(3, preferredMaxLen));
      return pickRandom(fit.length > 0 ? fit : matching, rng);
    }
  }

  const avail = CLEAN_WORDS_BANK.filter((w) => !usedStarts.has(w[0]));
  const pool = avail.length > 0 ? avail : CLEAN_WORDS_BANK;
  const fit = pool.filter((w) => w.length <= Math.max(3, preferredMaxLen));
  return pickRandom(fit.length > 0 ? fit : pool, rng);
}

/**
 * Returns the direction key ('a','d','q','e','z','c') pointing from `from` to adjacent `to`.
 */
export function getDirectionBetween(from: HexCoord, to: HexCoord): Direction | null {
  for (const dir of ALL_DIRS) {
    const n = getNeighborCoord(from.x, from.y, dir);
    if (n.x === to.x && n.y === to.y) return dir;
  }
  return null;
}

/**
 * Builds an adjacency lookup from `roadNetwork.edges`.
 */
function buildRoadAdjacency(roadNetwork: RoadNetwork): Map<string, HexCoord[]> {
  const adj = new Map<string, HexCoord[]>();
  const add = (a: HexCoord, b: HexCoord) => {
    const ka = cellKey(a.x, a.y);
    let list = adj.get(ka);
    if (!list) {
      list = [];
      adj.set(ka, list);
    }
    if (!list.some((c) => c.x === b.x && c.y === b.y)) {
      list.push(b);
    }
  };
  for (const edge of roadNetwork.edges) {
    add(edge.from, edge.to);
    add(edge.to, edge.from);
  }
  return adj;
}

/**
 * Traces a clean onward path along the road network starting from `origin` in `firstDir`,
 * preferring straight forward continuation when meeting a junction.
 */
export function traceRoadBranchPath(
  origin: HexCoord,
  firstDir: Direction,
  roadNetwork: RoadNetwork,
  terrain: ReadonlyMap<string, number>,
  maxSteps = 8,
): HexCoord[] {
  const firstTile = getNeighborCoord(origin.x, origin.y, firstDir);
  const firstKey = cellKey(firstTile.x, firstTile.y);
  const originKey = cellKey(origin.x, origin.y);
  if (CANT_MOVE.has(terrain.get(firstKey) ?? -1)) return [];

  const adj = buildRoadAdjacency(roadNetwork);
  const path: HexCoord[] = [firstTile];
  const visited = new Set<string>([originKey, firstKey]);

  let prev = origin;
  let cur = firstTile;

  while (path.length < maxSteps) {
    const prevPx = hexToPixel(prev.x, prev.y);
    const curPx = hexToPixel(cur.x, cur.y);
    const dirX = curPx.x - prevPx.x;
    const dirY = curPx.y - prevPx.y;
    const dirLen = Math.hypot(dirX, dirY) || 1;

    const candidates = (adj.get(cellKey(cur.x, cur.y)) ?? []).filter((n) => {
      const nk = cellKey(n.x, n.y);
      if (visited.has(nk)) return false;
      return !CANT_MOVE.has(terrain.get(nk) ?? -1);
    });

    if (candidates.length === 0) break;

    // Pick candidate most aligned with current heading
    let best = candidates[0];
    let bestDot = -Infinity;
    for (const c of candidates) {
      const cPx = hexToPixel(c.x, c.y);
      const dx = cPx.x - curPx.x;
      const dy = cPx.y - curPx.y;
      const len = Math.hypot(dx, dy) || 1;
      const dot = (dx * dirX + dy * dirY) / (len * dirLen);
      if (dot > bestDot) {
        bestDot = dot;
        best = c;
      }
    }

    visited.add(cellKey(best.x, best.y));
    path.push(best);
    prev = cur;
    cur = best;
  }

  return path;
}

/**
 * Lays out each character of `word` as a step along `path`, gently extending
 * past the end of the road along the final heading if the word is longer than `path`.
 */
export function buildStepsForWord(
  origin: HexCoord,
  word: string,
  path: readonly HexCoord[],
): RoadWordStep[] {
  const steps: RoadWordStep[] = [];
  if (path.length === 0) return steps;

  const last = path[path.length - 1];
  const prev = path.length >= 2 ? path[path.length - 2] : origin;
  const lastPx = hexToPixel(last.x, last.y);
  const prevPx = hexToPixel(prev.x, prev.y);
  const dx = lastPx.x - prevPx.x;
  const dy = lastPx.y - prevPx.y;
  const len = Math.hypot(dx, dy) || 1;
  const stepUx = (dx / len) * 14;
  const stepUy = (dy / len) * 14;

  for (let i = 0; i < word.length; i++) {
    if (i < path.length) {
      steps.push({
        char: word[i],
        x: path[i].x,
        y: path[i].y,
        offsetX: 0,
        offsetY: 0,
      });
    } else {
      const extra = i - path.length + 1;
      steps.push({
        char: word[i],
        x: last.x,
        y: last.y,
        offsetX: Math.round(stepUx * extra),
        offsetY: Math.round(stepUy * extra),
      });
    }
  }

  return steps;
}

/**
 * Creates `FadingRoadLetter` entries for the trailing letters of a collapsing branch.
 */
export function createFadingLetters(branch: RoadWordBranch): FadingRoadLetter[] {
  return branch.steps.slice(Math.max(1, branch.stepIndex + 1)).map((s) => ({
    char: s.char,
    x: s.x,
    y: s.y,
    offsetX: s.offsetX,
    offsetY: s.offsetY,
    elapsed: 0,
    duration: ROAD_WORD_FADE_SEC,
  }));
}

/**
 * Checks whether a coordinate lies on any edge of the road network.
 */
export function isRoadCoord(coord: HexCoord, roadNetwork: RoadNetwork): boolean {
  return roadNetwork.roadCells.has(cellKey(coord.x, coord.y));
}

/**
 * Finds adjacent road neighbors connected to `origin` by a road network edge.
 */
export function getConnectedRoadDirections(
  origin: HexCoord,
  roadNetwork: RoadNetwork,
  isBlocked: (x: number, y: number) => boolean,
): Direction[] {
  const originKey = cellKey(origin.x, origin.y);
  const dirs: Direction[] = [];
  for (const edge of roadNetwork.edges) {
    const ka = cellKey(edge.from.x, edge.from.y);
    const kb = cellKey(edge.to.x, edge.to.y);
    let neighbor: HexCoord | null = null;
    if (ka === originKey) neighbor = edge.to;
    else if (kb === originKey) neighbor = edge.from;
    if (!neighbor || isBlocked(neighbor.x, neighbor.y)) continue;
    const d = getDirectionBetween(origin, neighbor);
    if (d && !dirs.includes(d)) {
      dirs.push(d);
    }
  }
  return dirs;
}

export { getNeighbors };
