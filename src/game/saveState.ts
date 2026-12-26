import type {
  Direction,
  ForestRunState,
  GameModeValue,
  GameOverSummary,
  GateTile,
  LetterSlot,
  RoadWordBranch,
  TriggerTile,
  WarRoomState,
  WordSearchState,
  WorldEntity,
} from './types';

export const SAVE_STATE_KEY = 'you-will-type:save:v1';
export const SAVE_STATE_VERSION = 1;

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface EngineSnapshot {
  mapId: string;
  terrain: Array<[string, number]>;
  player: WorldEntity;
  snakes: WorldEntity[];
  shroomsList: WorldEntity[];
  letters: LetterSlot[];
  triggers: TriggerTile[];
  gates: GateTile[];
  roadBranches: RoadWordBranch[];
  activeRoadBranchIndex: number | null;
  roadOrigin: { x: number; y: number } | null;
  gameIsRunning: boolean;
  atWar: boolean;
  warRoom: WarRoomState;
  atWordSearch: boolean;
  wordSearch: WordSearchState;
  pendingGateDirection: Direction | null;
  atForestRun: boolean;
  forestRun: ForestRunState;
  playerColorTier: number;
  snakeTrophies: number;
  lastForestShroomMilestone: number;
  baseScore: number;
  shrooms: number;
  fails: number;
  dirty: boolean;
  gameMode: GameModeValue;
  gameModeWin: GameModeValue;
  timeLast: number;
  timeHi: number;
  timers: number[];
  cameraX: number;
  cameraY: number;
  finishedSummary: GameOverSummary | null;
}

export interface AppSaveState {
  version: number;
  scene: 'game' | 'island_victory';
  engine: EngineSnapshot;
  savedAt: number;
}

function getDefaultStorage(): SaveStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function saveAppState(
  state: AppSaveState,
  storage: SaveStorage | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_STATE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadAppState(
  storage: SaveStorage | null = getDefaultStorage(),
): AppSaveState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppSaveState>;
    if (
      !parsed ||
      parsed.version !== SAVE_STATE_VERSION ||
      (parsed.scene !== 'game' && parsed.scene !== 'island_victory') ||
      !parsed.engine ||
      typeof parsed.engine.mapId !== 'string' ||
      !Array.isArray(parsed.engine.terrain) ||
      !parsed.engine.player ||
      !Array.isArray(parsed.engine.snakes) ||
      !Array.isArray(parsed.engine.shroomsList) ||
      !Array.isArray(parsed.engine.triggers)
    ) {
      return null;
    }
    return parsed as AppSaveState;
  } catch {
    return null;
  }
}

export function clearAppState(
  storage: SaveStorage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(SAVE_STATE_KEY);
  } catch {
    // ignore storage errors
  }
}
