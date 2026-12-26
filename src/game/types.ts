export type SceneName = 'intro' | 'menu' | 'briefing' | 'ready' | 'game' | 'gameover';

export type Direction = 'a' | 'd' | 'q' | 'e' | 'z' | 'c';

export const GameMode = {
  LETTERS: 0,
  NUMBERS: 1,
  HARDCODE: 2,
} as const;

export type GameModeValue = (typeof GameMode)[keyof typeof GameMode];

export interface HexCoord {
  x: number;
  y: number;
}

export interface PixelPoint {
  x: number;
  y: number;
}

export interface LetterSlot {
  direction: Direction;
  letter: string;
  visible: boolean;
  offsetX: number;
  offsetY: number;
  animPhase: number;
}

export type EntityKind = 'player' | 'snake' | 'shroom';

export interface WorldEntity {
  id: string;
  kind: EntityKind;
  x: number;
  y: number;
  frame: number;
  shadowFrame: number;
  flipH: boolean;
  animPhase: number;
  dying: boolean;
  dieElapsed: number;
  removed: boolean;
  // Smooth step animation (for stalking snakes)
  moveFromX?: number;
  moveFromY?: number;
  moveProgress?: number;
}

export interface PlayerMoveAnim {
  direction: Direction;
  elapsed: number;
  duration: number;
  startPixelX: number;
  startPixelY: number;
}

export interface FloatingPopup {
  id: number;
  text: string;
  color: string;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
}

export interface TriggerTile {
  x: number;
  y: number;
  tileId: number;
  visited: boolean;
}

export interface GateTile {
  id: string;
  x: number;
  y: number;
  unlocked: boolean;
}

export interface GridCoord {
  row: number;
  col: number;
}

export interface WordSearchWord {
  word: string;
  found: boolean;
  cells: GridCoord[];
}

export interface WordSearchState {
  active: boolean;
  gateId: string | null;
  gridSize: number;
  grid: string[][];
  words: WordSearchWord[];
  foundCount: number;
  totalWords: number;
  cursor: GridCoord;
  anchor: GridCoord | null;
  typedPrefix: string;
  activeCells: GridCoord[];
  message: string;
  messageKind: 'info' | 'correct' | 'wrong';
}

export interface ForestFlamingLetter {
  id: number;
  char: string;
  x: number;
  speed: number;
  state: 'approaching' | 'puffed' | 'hit';
  flamePhase: number;
}

export interface ForestSmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ForestRunState {
  active: boolean;
  status: 'idle' | 'playing' | 'won' | 'lost';
  hp: number;
  maxHp: number;
  jumpedCount: number;
  targetJumps: number;
  levelNumber: number;
  speedMultiplier: number;
  scrollX: number;
  playerRunPhase: number;
  playerJumpProgress: number;
  hitFlashTimer: number;
  letters: ForestFlamingLetter[];
  smokeParticles: ForestSmokeParticle[];
  spawnCooldown: number;
  message: string;
  nextLetterId: number;
}

export interface WarRoomState {
  active: boolean;
  snakeId: string | null;
  playerHp: number;
  maxPlayerHp: number;
  snakeHp: number;
  maxSnakeHp: number;
  currentWords: string[];
  currentString: string;
  inputText: string;
  message: string;
  messageKind: 'info' | 'correct' | 'wrong';
  playerAlive: boolean;
  roundNumber: number;
  wordsCount: number;
  timeLimitSec: number | null;
  timeRemainingSec: number | null;
}

export interface HighScoreEntry {
  nick: string;
  score: number;
}

export interface GameSettings {
  sfxEnabled: boolean;
  musicEnabled: boolean;
  snakesMoveOnTypo: boolean;
  retroGrain: boolean;
  keyboardMode: 'auto' | 'on' | 'off';
  splitKeyboard: boolean;
  selectedMapId: string;
}

export interface GameHudSnapshot {
  running: boolean;
  score: number | null;
  shrooms: number;
  fails: number;
  timeLast: number;
  timeHi: number;
  timeCurrent: number;
  mode: GameModeValue;
  triggersVisited: number;
  triggersTotal: number;
  triggers: readonly TriggerTile[];
  atWar: boolean;
  warRoom: WarRoomState;
  atWordSearch: boolean;
  wordSearch: WordSearchState;
  atForestRun: boolean;
  forestRun: ForestRunState;
  playerColorTier: number;
  snakeTrophies: number;
  crownTier: number;
}

export interface GameOverSummary {
  win: boolean;
  score: number;
  shrooms: number;
  averageSpeed: number;
  fails: number;
  bestReaction: number;
  mapId: string;
}

export interface RoadWordStep {
  char: string;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
}

export interface RoadWordBranch {
  direction: Direction;
  word: string;
  expanded: boolean;
  steps: RoadWordStep[];
  stepIndex: number;
}

export interface FadingRoadLetter {
  char: string;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  elapsed: number;
  duration: number;
}

export type SfxName = 'enter' | 'fail' | 'intro' | 'jump' | 'shroom' | 'snake' | 'win';
export type MusicTrack = 'intro' | 'menu' | 'game' | 'end';
