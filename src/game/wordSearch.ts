import { WORDS_BANK } from './constants';
import type { GridCoord, WordSearchState, WordSearchWord } from './types';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const FORWARD_DIRS: ReadonlyArray<[number, number]> = [
  [0, 1],   // horizontal right
  [1, 0],   // vertical down
  [1, 1],   // diagonal down-right
  [-1, 1],  // diagonal up-right
];

const ALL_DIRS: ReadonlyArray<[number, number]> = [
  ...FORWARD_DIRS,
  [0, -1],  // horizontal left
  [-1, 0],  // vertical up
  [-1, -1], // diagonal up-left
  [1, -1],  // diagonal down-left
];

export interface WordSearchSubmitResult {
  matched: boolean;
  word: string | null;
  completed: boolean;
}

export function createIdleWordSearchState(): WordSearchState {
  return {
    active: false,
    gateId: null,
    gridSize: 0,
    grid: [],
    words: [],
    foundCount: 0,
    totalWords: 0,
    message: 'SELECT START AND END LETTERS',
    messageKind: 'info',
  };
}

function getWordCountForGrid(gridSize: number): number {
  return Math.max(4, Math.min(10, 3 + Math.floor(gridSize / 5)));
}

function pickCandidateWords(
  gridSize: number,
  targetCount: number,
  rng: () => number,
): string[] {
  const maxLen = Math.min(gridSize, 11);
  const pool = [...new Set(
    WORDS_BANK
      .map((w) => w.toUpperCase())
      .filter((w) => /^[A-Z]+$/.test(w) && w.length >= 3 && w.length <= maxLen),
  )];

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Prefer slightly longer words first so placement succeeds easily
  const chosen = pool.slice(0, targetCount);
  chosen.sort((a, b) => b.length - a.length);
  return chosen;
}

function tryPlaceWord(
  grid: (string | null)[][],
  word: string,
  dirs: ReadonlyArray<[number, number]>,
  rng: () => number,
): GridCoord[] | null {
  const size = grid.length;
  const maxAttempts = 200;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const [dr, dc] = dirs[Math.floor(rng() * dirs.length)];
    const startRow = Math.floor(rng() * size);
    const startCol = Math.floor(rng() * size);
    const endRow = startRow + dr * (word.length - 1);
    const endCol = startCol + dc * (word.length - 1);

    if (endRow < 0 || endRow >= size || endCol < 0 || endCol >= size) {
      continue;
    }

    let fits = true;
    const coords: GridCoord[] = [];
    for (let i = 0; i < word.length; i++) {
      const r = startRow + dr * i;
      const c = startCol + dc * i;
      const existing = grid[r][c];
      if (existing !== null && existing !== word[i]) {
        fits = false;
        break;
      }
      coords.push({ row: r, col: c });
    }

    if (fits) {
      for (let i = 0; i < word.length; i++) {
        grid[coords[i].row][coords[i].col] = word[i];
      }
      return coords;
    }
  }

  // Deterministic fallback scan across the grid to guarantee placement
  for (const [dr, dc] of dirs) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const endRow = r + dr * (word.length - 1);
        const endCol = c + dc * (word.length - 1);
        if (endRow < 0 || endRow >= size || endCol < 0 || endCol >= size) continue;
        let fits = true;
        const coords: GridCoord[] = [];
        for (let i = 0; i < word.length; i++) {
          const rr = r + dr * i;
          const cc = c + dc * i;
          const existing = grid[rr][cc];
          if (existing !== null && existing !== word[i]) {
            fits = false;
            break;
          }
          coords.push({ row: rr, col: cc });
        }
        if (fits) {
          for (let i = 0; i < word.length; i++) {
            grid[coords[i].row][coords[i].col] = word[i];
          }
          return coords;
        }
      }
    }
  }

  return null;
}

/**
 * Creates a Word Search challenge of size `gridSize × gridSize` using words from `WORDS_BANK`.
 */
export function startWordSearch(
  gateId: string,
  gridSize: number,
  rng: () => number = Math.random,
  wordCount?: number,
): WordSearchState {
  const size = Math.max(5, gridSize);
  const count = wordCount ?? getWordCountForGrid(size);
  const dirs = size >= 20 ? ALL_DIRS : FORWARD_DIRS;

  const board: (string | null)[][] = Array.from({ length: size }, () =>
    Array<string | null>(size).fill(null),
  );

  const candidates = pickCandidateWords(size, count + 6, rng);
  const placedWords: WordSearchWord[] = [];

  for (const word of candidates) {
    if (placedWords.length >= count) break;
    const coords = tryPlaceWord(board, word, dirs, rng);
    if (coords) {
      placedWords.push({ word, found: false, cells: coords });
    }
  }

  // Fill empty squares with random uppercase letters
  const grid: string[][] = board.map((row) =>
    row.map((cell) => cell ?? ALPHABET[Math.floor(rng() * ALPHABET.length)]),
  );

  // Present word list alphabetically for clean scanning
  placedWords.sort((a, b) => a.word.localeCompare(b.word));

  return {
    active: true,
    gateId,
    gridSize: size,
    grid,
    words: placedWords,
    foundCount: 0,
    totalWords: placedWords.length,
    message: `FIND ALL ${placedWords.length} WORDS TO UNLOCK THE GATE`,
    messageKind: 'info',
  };
}

/**
 * Returns the ordered cells along a straight line (horizontal, vertical, or 45° diagonal)
 * between `start` and `end`, or `null` if the two points don't form a valid line.
 */
export function getLineCells(start: GridCoord, end: GridCoord): GridCoord[] | null {
  const dr = end.row - start.row;
  const dc = end.col - start.col;
  const absR = Math.abs(dr);
  const absC = Math.abs(dc);

  if (absR === 0 && absC === 0) return [start];
  if (absR !== 0 && absC !== 0 && absR !== absC) return null;

  const steps = Math.max(absR, absC);
  const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
  const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;

  const cells: GridCoord[] = [];
  for (let i = 0; i <= steps; i++) {
    cells.push({ row: start.row + stepR * i, col: start.col + stepC * i });
  }
  return cells;
}

/**
 * Checks whether the player's selected straight line matches any remaining hidden word
 * (forward or backward).
 */
export function submitWordSearchSelection(
  state: WordSearchState,
  start: GridCoord,
  end: GridCoord,
): WordSearchSubmitResult {
  if (!state.active) {
    return { matched: false, word: null, completed: false };
  }

  const line = getLineCells(start, end);
  if (!line || line.length < 2) {
    state.message = 'DRAG OR CLICK IN A STRAIGHT LINE';
    state.messageKind = 'wrong';
    return { matched: false, word: null, completed: false };
  }

  const size = state.gridSize;
  for (const c of line) {
    if (c.row < 0 || c.row >= size || c.col < 0 || c.col >= size) {
      return { matched: false, word: null, completed: false };
    }
  }

  const forward = line.map((c) => state.grid[c.row][c.col]).join('');
  const backward = [...forward].reverse().join('');

  const match = state.words.find(
    (w) => !w.found && (w.word === forward || w.word === backward),
  );

  if (!match) {
    state.message = 'NOT A TARGET WORD. TRY AGAIN!';
    state.messageKind = 'wrong';
    return { matched: false, word: null, completed: false };
  }

  match.found = true;
  // Store exact matched line so alternate occurrences highlight cleanly
  match.cells = line;
  state.foundCount = state.words.filter((w) => w.found).length;

  const completed = state.foundCount >= state.totalWords;
  if (completed) {
    state.active = false;
    state.message = 'GATE UNLOCKED!';
    state.messageKind = 'correct';
  } else {
    state.message = `FOUND "${match.word}"! ${state.totalWords - state.foundCount} LEFT`;
    state.messageKind = 'correct';
  }

  return { matched: true, word: match.word, completed };
}
