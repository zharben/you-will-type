import {
  CANT_MOVE,
  DIE_ANIM_DURATION_SEC,
  DIRECTION_OFFSETS,
  FOREST_SHROOM_TRIGGER,
  INITIAL_PLAYER_HP,
  LETTERS,
  MIXED_SAFE,
  MODE_LABELS,
  MOVE_ANIM_DURATION_SEC,
  NUMBERS,
  POINTS_DIRTY,
  POINTS_FAIL,
  POINTS_HI,
  POINTS_NO_FAIL_RATIO,
  POINTS_PERFECT,
  POINTS_SHROOM,
  TILE_GATE_LOCKED,
  TILE_GATE_OPEN,
  TILE_GRASS,
  TILE_SHROOM,
  TILE_SNAKE,
  TILE_TRIGGER,
  TILE_TRIGGER_EMPTY,
} from './constants';
import { getCrownName } from './crownRenderer';
import {
  cellKey,
  decodeGodotTileData,
  findNextStepToward,
  getNeighborCoord,
  getSortedTiles,
  hexDistance,
  hexToPixel,
  isAdjacentHex,
  type DecodedTile,
} from './hex';
import { PLAYABLE_MAPS, type PlayableMapMeta } from './maps';
import { buildCityRoadNetwork, type RoadNetwork } from './roads';
import type { EngineSnapshot } from './saveState';
import {
  buildStepsForWord,
  createFadingLetters,
  generateRoadToken,
  getConnectedRoadDirections,
  getDirectionBetween,
  traceRoadBranchPath,
} from './roadWords';
import {
  createIdleForestRunState,
  handleForestRunKeyInput,
  startForestRunState,
  updateForestRun,
  type ForestKeyEvent,
} from './forestRun';
import {
  GameMode,
  type Direction,
  type FadingRoadLetter,
  type FloatingPopup,
  type ForestRunState,
  type GameHudSnapshot,
  type GameModeValue,
  type GameOverSummary,
  type GateTile,
  type GridCoord,
  type LetterSlot,
  type PlayerMoveAnim,
  type RoadWordBranch,
  type SfxName,
  type TriggerTile,
  type WarRoomState,
  type WordSearchState,
  type WorldEntity,
} from './types';
import {
  autoAdvanceWarInput,
  createIdleWarRoomState,
  getLevelNumberFromMapId,
  getSnakeDuelConfig,
  startWarRoom,
  submitWarRoomResponse,
  tickWarRoomTimer,
  type WarRoomCheckResult,
} from './warRoom';
import {
  backspaceWordSearch,
  clearWordSearchSelection,
  createIdleWordSearchState,
  moveWordSearchCursor,
  startWordSearch,
  submitWordSearchSelection,
  typeWordSearchChar,
  type WordSearchKeyResult,
  type WordSearchSubmitResult,
} from './wordSearch';

export interface EngineCallbacks {
  onSfx?: (name: SfxName) => void;
  onGuiPress?: () => void;
  onWarRoomChange?: (state: WarRoomState) => void;
  onWordSearchChange?: (state: WordSearchState) => void;
  onForestRunChange?: (state: ForestRunState) => void;
  onGameOver?: (summary: GameOverSummary) => void;
  onModeChange?: (mode: GameModeValue) => void;
}

export interface EngineOptions {
  rng?: () => number;
  nowMs?: () => number;
  snakesMoveOnTypo?: boolean;
  callbacks?: EngineCallbacks;
}

export class GameEngine {
  public terrain = new Map<string, number>();
  public sortedTiles: DecodedTile[] = [];
  public player: WorldEntity;
  public snakes: WorldEntity[] = [];
  public shroomsList: WorldEntity[] = [];
  public letters: LetterSlot[] = [];
  public triggers: TriggerTile[] = [];
  public gates: GateTile[] = [];
  public roadNetwork: RoadNetwork = { edges: [], roadCells: new Set() };
  public roadBranches: RoadWordBranch[] = [];
  public fadingRoadLetters: FadingRoadLetter[] = [];
  public popups: FloatingPopup[] = [];
  private activeRoadWalk: { branch: RoadWordBranch } | null = null;
  private pendingRoadStep: { branch: RoadWordBranch; nextStepIndex: number } | null = null;
  private roadOrigin: { x: number; y: number } | null = null;

  public gameIsRunning = false;
  public atWar = false;
  public warRoom: WarRoomState = createIdleWarRoomState();
  public atWordSearch = false;
  public wordSearch: WordSearchState = createIdleWordSearchState();
  public atForestRun = false;
  public forestRun: ForestRunState = createIdleForestRunState();
  public playerColorTier = 0;
  public snakeTrophies = 0;
  private lastForestShroomMilestone = 0;

  public get crownTier(): number {
    return Math.floor(this.snakeTrophies / 3);
  }
  private pendingGateDirection: Direction | null = null;
  public moveAnim: PlayerMoveAnim | null = null;
  public finishedSummary: GameOverSummary | null = null;

  public baseScore = 0;
  public shrooms = 0;
  public fails = 0;
  public dirty = false;

  public gameMode: GameModeValue = GameMode.LETTERS;
  public gameModeWin: GameModeValue = GameMode.HARDCODE;
  public currentMap: PlayableMapMeta = PLAYABLE_MAPS[0];

  public turnStartMs = 0;
  public timeLast = 0;
  public timeHi = 9999;
  public timers: number[] = [];

  public cameraX = 0;
  public cameraY = 0;
  public shakeTime = 0;
  public snakesMoveOnTypo: boolean;

  private rng: () => number;
  private nowMs: () => number;
  private callbacks: EngineCallbacks;
  private nextPopupId = 1;

  constructor(options: EngineOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.nowMs = options.nowMs ?? (() => performance.now());
    this.snakesMoveOnTypo = options.snakesMoveOnTypo ?? true;
    this.callbacks = options.callbacks ?? {};

    this.player = this.createPlayerEntity(0, 0);
    this.letters = this.createLetterSlots();
  }

  public setCallbacks(callbacks: EngineCallbacks): void {
    this.callbacks = callbacks;
  }

  private createPlayerEntity(x: number, y: number): WorldEntity {
    return {
      id: 'player',
      kind: 'player',
      x,
      y,
      frame: 6,
      shadowFrame: 4,
      flipH: false,
      animPhase: 0,
      dying: false,
      dieElapsed: 0,
      removed: false,
    };
  }

  private createLetterSlots(): LetterSlot[] {
    return DIRECTION_OFFSETS.map((meta) => ({
      direction: meta.direction,
      letter: 'a',
      visible: true,
      offsetX: meta.offsetX,
      offsetY: meta.offsetY,
      animPhase: this.rng(),
    }));
  }

  public startNewGame(mapId?: string, preserveProgress = false): void {
    const mapMeta =
      PLAYABLE_MAPS.find((m) => m.id === mapId) ??
      this.currentMap ??
      PLAYABLE_MAPS[0];
    this.currentMap = mapMeta;

    this.terrain = decodeGodotTileData(mapMeta.tileData);
    this.snakes = [];
    this.shroomsList = [];
    this.triggers = [];
    this.gates = [];
    this.popups = [];

    if (!preserveProgress) {
      this.baseScore = 0;
      this.shrooms = 0;
      this.fails = 0;
      this.lastForestShroomMilestone = 0;
      this.playerColorTier = 0;
      this.snakeTrophies = 0;
      this.timeLast = 0;
      this.timeHi = 9999;
      this.timers = [];
    }
    this.dirty = false;

    this.gameMode = GameMode.LETTERS;
    this.gameModeWin = GameMode.HARDCODE;
    this.atWar = false;
    this.warRoom = createIdleWarRoomState();
    this.atWordSearch = false;
    this.wordSearch = createIdleWordSearchState();
    this.atForestRun = false;
    this.forestRun = createIdleForestRunState();
    this.pendingGateDirection = null;
    this.moveAnim = null;
    this.finishedSummary = null;
    this.shakeTime = 0;

    this.player = this.createPlayerEntity(mapMeta.startX, mapMeta.startY);
    this.letters = this.createLetterSlots();

    this.autoSpawnEntities();
    this.roadNetwork = buildCityRoadNetwork(
      this.terrain,
      { x: mapMeta.startX, y: mapMeta.startY },
      this.triggers.map((t) => ({ x: t.x, y: t.y })),
    );
    this.roadBranches = [];
    this.fadingRoadLetters = [];
    this.activeRoadWalk = null;
    this.pendingRoadStep = null;
    this.rebuildSortedTiles();

    this.randomizeLetters();
    this.checkLetters();
    this.refreshRoadWords();

    const startPx = hexToPixel(this.player.x, this.player.y);
    this.cameraX = startPx.x + 10;
    this.cameraY = startPx.y + 4;

    this.gameIsRunning = true;
    this.turnStartMs = this.nowMs();

    this.checkSnakes();
    this.callbacks.onWarRoomChange?.(this.warRoom);
    this.callbacks.onWordSearchChange?.(this.wordSearch);
    this.callbacks.onForestRunChange?.(this.forestRun);
    this.callbacks.onModeChange?.(this.gameMode);
  }

  private rebuildSortedTiles(): void {
    this.sortedTiles = getSortedTiles(this.terrain);
  }

  private autoSpawnEntities(): void {
    let snakeIdx = 0;
    let shroomIdx = 0;
    let gateIdx = 0;
    let highestTriggerMode: GameModeValue = GameMode.LETTERS;
    let foundTrigger = false;

    // Sort keys deterministically so spawning order is consistent
    const entries = [...this.terrain.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    for (const [k, cell] of entries) {
      const sep = k.indexOf(',');
      const x = Number(k.slice(0, sep));
      const y = Number(k.slice(sep + 1));

      if (cell === TILE_SHROOM) {
        this.shroomsList.push({
          id: `shroom_${shroomIdx++}`,
          kind: 'shroom',
          x,
          y,
          frame: 1,
          shadowFrame: 4,
          flipH: false,
          animPhase: this.rng(),
          dying: false,
          dieElapsed: 0,
          removed: false,
        });
        this.terrain.set(k, TILE_GRASS);
      } else if (cell === TILE_SNAKE) {
        this.snakes.push({
          id: `snake_${snakeIdx++}`,
          kind: 'snake',
          x,
          y,
          frame: 2,
          shadowFrame: 5,
          flipH: false,
          animPhase: this.rng(),
          dying: false,
          dieElapsed: 0,
          removed: false,
        });
        this.terrain.set(k, TILE_GRASS);
      } else if (cell === TILE_GATE_LOCKED) {
        this.gates.push({
          id: `gate_${gateIdx++}`,
          x,
          y,
          unlocked: false,
        });
      } else if (TILE_TRIGGER.includes(cell)) {
        this.triggers.push({ x, y, tileId: cell, visited: false });
        foundTrigger = true;
        if (cell === TILE_TRIGGER[0] && highestTriggerMode < GameMode.LETTERS) {
          highestTriggerMode = GameMode.LETTERS;
        } else if (cell === TILE_TRIGGER[1] && highestTriggerMode < GameMode.NUMBERS) {
          highestTriggerMode = GameMode.NUMBERS;
        } else if (cell === TILE_TRIGGER[2]) {
          highestTriggerMode = GameMode.HARDCODE;
        }
      }
    }

    if (foundTrigger) {
      this.gameModeWin = highestTriggerMode;
    }
  }

  public getCell(x: number, y: number): number {
    return this.terrain.get(cellKey(x, y)) ?? -1;
  }

  public isBlockedForPlayer(x: number, y: number): boolean {
    const cell = this.getCell(x, y);
    if (CANT_MOVE.has(cell)) return true;
    for (const snake of this.snakes) {
      if (!snake.removed && !snake.dying && snake.x === x && snake.y === y) {
        return true;
      }
    }
    return false;
  }

  public isBlockedForSnake(x: number, y: number, selfId: string): boolean {
    const cell = this.getCell(x, y);
    if (CANT_MOVE.has(cell)) return true;
    if (this.player.x === x && this.player.y === y) return true;
    for (const gate of this.gates) {
      if (!gate.unlocked && gate.x === x && gate.y === y) return true;
    }
    for (const snake of this.snakes) {
      if (snake.id !== selfId && !snake.removed && !snake.dying && snake.x === x && snake.y === y) {
        return true;
      }
    }
    return false;
  }

  public randomizeLetters(): void {
    let pool: string[];
    if (this.gameMode === GameMode.LETTERS) {
      pool = [...LETTERS];
    } else if (this.gameMode === GameMode.NUMBERS) {
      pool = [...NUMBERS];
    } else {
      pool = [...MIXED_SAFE];
    }

    for (const slot of this.letters) {
      const idx = Math.floor(this.rng() * pool.length);
      slot.letter = pool[idx];
      pool.splice(idx, 1);
    }
  }

  public checkLetters(): void {
    for (const slot of this.letters) {
      const target = getNeighborCoord(this.player.x, this.player.y, slot.direction);
      slot.visible = !this.isBlockedForPlayer(target.x, target.y);
    }
  }

  public getVisibleLetters(): string[] {
    if (this.activeRoadWalk) {
      const expected = this.activeRoadWalk.branch.word[this.activeRoadWalk.branch.stepIndex];
      const offRoad = this.letters
        .filter((s) => s.visible && !this.roadBranches.some((b) => b.direction === s.direction))
        .map((s) => s.letter);
      return expected ? [expected, ...offRoad] : offRoad;
    }
    return this.letters.filter((s) => s.visible).map((s) => s.letter);
  }

  public getSlotForLetter(letter: string): LetterSlot | undefined {
    const lower = letter.toLowerCase();
    return this.letters.find((s) => s.visible && s.letter === lower);
  }

  /**
   * Builds road word branches leaving the player's current hex when standing on a road.
   * When multiple road directions are available, randomly expands one full word and shows
   * only the first letter of each other road direction's word.
   */
  public refreshRoadWords(): void {
    this.roadBranches = [];
    this.activeRoadWalk = null;
    this.pendingRoadStep = null;
    this.roadOrigin = null;

    const roadDirs = getConnectedRoadDirections(
      { x: this.player.x, y: this.player.y },
      this.roadNetwork,
      (x, y) => this.isBlockedForPlayer(x, y),
    );
    if (roadDirs.length === 0) return;

    const usedStarts = new Set<string>();
    const branches: RoadWordBranch[] = [];

    for (const dir of roadDirs) {
      const slot = this.letters.find((s) => s.direction === dir);
      const path = traceRoadBranchPath(
        { x: this.player.x, y: this.player.y },
        dir,
        this.roadNetwork,
        this.terrain,
        8,
      );
      if (path.length === 0) continue;

      const word = generateRoadToken(
        this.gameMode,
        slot?.letter ?? null,
        usedStarts,
        path.length,
        this.rng,
      );
      usedStarts.add(word[0]);
      if (slot) {
        slot.letter = word[0];
        slot.visible = true;
      }

      branches.push({
        direction: dir,
        word,
        expanded: false,
        steps: buildStepsForWord({ x: this.player.x, y: this.player.y }, word, path),
        stepIndex: 0,
      });
    }

    if (branches.length === 0) return;

    // Pick one random road direction to expand; others show only their first letter
    const expandIdx = Math.floor(this.rng() * branches.length);
    branches[expandIdx].expanded = true;
    this.roadBranches = branches;
    this.roadOrigin = { x: this.player.x, y: this.player.y };

    // Ensure non-road visible slots don't collide with any road branch starting letter
    const pool =
      this.gameMode === GameMode.LETTERS
        ? LETTERS
        : this.gameMode === GameMode.NUMBERS
          ? NUMBERS
          : MIXED_SAFE;

    for (const slot of this.letters) {
      if (!slot.visible) continue;
      if (branches.some((b) => b.direction === slot.direction)) continue;
      if (usedStarts.has(slot.letter)) {
        const replacement = pool.find((ch) => !usedStarts.has(ch));
        if (replacement) {
          slot.letter = replacement;
        }
      }
      usedStarts.add(slot.letter);
    }
  }

  /**
   * Flips the expanded road word to `targetBranch`, fading away the trailing letters
   * of any previously expanded road branch so only its first letter remains.
   */
  public flipRoadBranch(targetBranch: RoadWordBranch): void {
    for (const b of this.roadBranches) {
      if (b === targetBranch) continue;
      if (b.expanded) {
        this.fadingRoadLetters.push(...createFadingLetters(b));
        b.expanded = false;
      }
    }
    targetBranch.expanded = true;
    targetBranch.stepIndex = 0;
    this.activeRoadWalk = null;
    this.pendingRoadStep = null;
    this.callbacks.onSfx?.('enter');
  }

  /**
   * Handles a single alphanumeric keystroke during map exploration.
   * Returns 'hit' | 'miss' | 'ignored'.
   */
  public handleMoveKey(rawKey: string): 'hit' | 'miss' | 'ignored' {
    if (!this.gameIsRunning || this.atWar || this.atWordSearch || this.atForestRun || this.moveAnim) {
      return 'ignored';
    }

    const hit = rawKey.toLowerCase();
    if (!/^[a-z0-9]$/.test(hit)) {
      return 'ignored';
    }

    this.callbacks.onGuiPress?.();

    // Clear stale road words if player coordinates changed externally
    if (
      this.roadBranches.length > 0 &&
      this.roadOrigin &&
      (this.roadOrigin.x !== this.player.x || this.roadOrigin.y !== this.player.y)
    ) {
      this.roadBranches = [];
      this.activeRoadWalk = null;
      this.pendingRoadStep = null;
      this.roadOrigin = null;
    }

    // 1. Mid-word road stepping: pressing the next character advances along the road word
    if (this.activeRoadWalk) {
      const branch = this.activeRoadWalk.branch;
      const expected = branch.word[branch.stepIndex];
      if (hit === expected) {
        const targetStep = branch.steps[branch.stepIndex];
        const lockedGate = this.gates.find(
          (g) => !g.unlocked && g.x === targetStep.x && g.y === targetStep.y,
        );
        if (lockedGate) {
          const dir = getDirectionBetween(this.player, targetStep);
          if (dir) {
            this.openWordSearch(lockedGate, dir);
            return 'hit';
          }
        }

        this.registerReactionTime();
        const gained = this.dirty ? POINTS_DIRTY : POINTS_PERFECT;
        if (!this.dirty) {
          this.baseScore += POINTS_PERFECT;
        } else {
          this.dirty = false;
          this.baseScore += POINTS_DIRTY;
        }

        const startPx = hexToPixel(this.player.x, this.player.y);
        const dir = getDirectionBetween(this.player, targetStep);
        if (dir && !this.isBlockedForPlayer(targetStep.x, targetStep.y)) {
          this.callbacks.onSfx?.('jump');
          const dirMeta = DIRECTION_OFFSETS.find((d) => d.direction === dir)!;
          this.player.frame = dirMeta.frame;
          this.player.flipH = dirMeta.flipH;
          this.pendingRoadStep = { branch, nextStepIndex: branch.stepIndex + 1 };
          this.moveAnim = {
            direction: dir,
            elapsed: 0,
            duration: MOVE_ANIM_DURATION_SEC,
            startPixelX: startPx.x,
            startPixelY: startPx.y,
          };
          this.spawnPopup(`+${gained}`, gained === POINTS_PERFECT ? '#99e550' : '#fbf236', startPx.x + 10, startPx.y - 6);
          return 'hit';
        }

        // Remaining characters beyond end of road segment advance in place
        this.callbacks.onSfx?.('jump');
        branch.stepIndex += 1;
        this.spawnPopup(`+${gained}`, gained === POINTS_PERFECT ? '#99e550' : '#fbf236', startPx.x + 10, startPx.y - 6);
        if (branch.stepIndex >= branch.word.length) {
          this.randomizeLetters();
          this.checkLetters();
          this.refreshRoadWords();
        }
        return 'hit';
      }

      // Allow stepping off-road onto any other visible non-road slot
      const offSlot = this.letters.find(
        (s) => s.visible && s.letter === hit && !this.roadBranches.some((b) => b.direction === s.direction),
      );
      if (offSlot) {
        this.activeRoadWalk = null;
        this.pendingRoadStep = null;
        this.roadBranches = [];
        return this.executeSlotMove(offSlot);
      }

      // Otherwise typo/miss
      return this.registerMiss();
    }

    // 2. Standing at a road start: flip to collapsed branch OR begin walking the expanded branch
    if (this.roadBranches.length > 0) {
      const matchedBranch = this.roadBranches.find((b) => b.word[0] === hit);
      if (matchedBranch) {
        if (!matchedBranch.expanded) {
          this.flipRoadBranch(matchedBranch);
          return 'hit';
        }

        const firstStep = matchedBranch.steps[0];
        const lockedGate = this.gates.find(
          (g) => !g.unlocked && g.x === firstStep.x && g.y === firstStep.y,
        );
        if (lockedGate) {
          this.openWordSearch(lockedGate, matchedBranch.direction);
          return 'hit';
        }

        // Collapse other branches (fade trailing letters if any) and step onto first tile
        for (const b of this.roadBranches) {
          if (b !== matchedBranch && b.expanded) {
            this.fadingRoadLetters.push(...createFadingLetters(b));
            b.expanded = false;
          }
        }
        this.pendingRoadStep =
          matchedBranch.word.length > 1
            ? { branch: matchedBranch, nextStepIndex: 1 }
            : null;
        const slot = this.letters.find((s) => s.direction === matchedBranch.direction)!;
        return this.executeSlotMove(slot);
      }
    }

    // 3. Normal map move
    const matchedSlot = this.getSlotForLetter(hit);
    if (matchedSlot) {
      return this.executeSlotMove(matchedSlot);
    }

    return this.registerMiss();
  }

  private executeSlotMove(matchedSlot: LetterSlot): 'hit' {
    const dest = getNeighborCoord(this.player.x, this.player.y, matchedSlot.direction);
    const lockedGate = this.gates.find((g) => !g.unlocked && g.x === dest.x && g.y === dest.y);
    if (lockedGate) {
      this.openWordSearch(lockedGate, matchedSlot.direction);
      return 'hit';
    }

    this.registerReactionTime();
    const gained = this.dirty ? POINTS_DIRTY : POINTS_PERFECT;
    if (!this.dirty) {
      this.baseScore += POINTS_PERFECT;
    } else {
      this.dirty = false;
      this.baseScore += POINTS_DIRTY;
    }

    this.callbacks.onSfx?.('jump');
    const dirMeta = DIRECTION_OFFSETS.find((d) => d.direction === matchedSlot.direction)!;
    this.player.frame = dirMeta.frame;
    this.player.flipH = dirMeta.flipH;

    const startPx = hexToPixel(this.player.x, this.player.y);
    this.moveAnim = {
      direction: matchedSlot.direction,
      elapsed: 0,
      duration: MOVE_ANIM_DURATION_SEC,
      startPixelX: startPx.x,
      startPixelY: startPx.y,
    };

    this.spawnPopup(`+${gained}`, gained === POINTS_PERFECT ? '#99e550' : '#fbf236', startPx.x + 10, startPx.y - 6);
    return 'hit';
  }

  private registerMiss(): 'miss' {
    this.dirty = true;
    this.fails += 1;
    this.shakeTime = 0.22;
    this.callbacks.onSfx?.('fail');

    const px = hexToPixel(this.player.x, this.player.y);
    this.spawnPopup('MISS -250', '#d95763', px.x + 10, px.y - 8);

    if (this.snakesMoveOnTypo) {
      this.moveSnakesTowardPlayer();
    }

    return 'miss';
  }

  /**
   * Moves nearby snakes 1 tile closer to the player when the player makes a typing mistake.
   * Implements the classic mechanic described in README.md ("If you made a mistake snakes will move").
   */
  public moveSnakesTowardPlayer(): boolean {
    let anyMoved = false;
    const playerCoord = { x: this.player.x, y: this.player.y };

    // Sort snakes closest-first so closer snakes get path priority
    const activeSnakes = this.snakes
      .filter((s) => !s.removed && !s.dying)
      .sort((a, b) => hexDistance(a, playerCoord) - hexDistance(b, playerCoord));

    for (const snake of activeSnakes) {
      const dist = hexDistance(snake, playerCoord);
      if (dist <= 1 || dist > 8) continue;

      const nextStep = findNextStepToward(
        { x: snake.x, y: snake.y },
        playerCoord,
        (nx, ny) => !this.isBlockedForSnake(nx, ny, snake.id),
      );

      if (nextStep) {
        const oldPx = hexToPixel(snake.x, snake.y);
        const newPx = hexToPixel(nextStep.x, nextStep.y);
        snake.flipH = newPx.x < oldPx.x;
        snake.moveFromX = oldPx.x;
        snake.moveFromY = oldPx.y;
        snake.moveProgress = 0;
        snake.x = nextStep.x;
        snake.y = nextStep.y;
        anyMoved = true;
      }
    }

    if (anyMoved) {
      this.checkLetters();
      this.checkSnakes();
    }
    return anyMoved;
  }

  /**
   * Advances animations, smooth camera, popups, and completes active hops.
   */
  public update(dtSec: number): void {
    const dt = Math.min(Math.max(dtSec, 0), 0.1);

    // Tick War Room countdown timer when fighting a snake on timed levels (levels 4+)
    if (this.atWar && this.warRoom.active && tickWarRoomTimer(this.warRoom, dt)) {
      this.atWar = false;
      this.callbacks.onSfx?.('fail');
      this.callbacks.onWarRoomChange?.(this.warRoom);
      this.finishGame(false);
    }

    // Tick Forest Run mini-game simulation
    if (this.atForestRun && this.forestRun.active && this.forestRun.status === 'playing') {
      const ev = updateForestRun(this.forestRun, dt, this.rng);
      if (ev === 'hit' || ev === 'lost') {
        this.callbacks.onSfx?.('fail');
        this.callbacks.onForestRunChange?.(this.forestRun);
      }
    }

    // Animate idle phases
    this.player.animPhase = (this.player.animPhase + dt * 4) % 1;
    for (const slot of this.letters) {
      slot.animPhase = (slot.animPhase + dt * 2) % 1;
    }

    // Update snakes
    for (const snake of this.snakes) {
      if (snake.removed) continue;
      snake.animPhase = (snake.animPhase + dt * 4) % 1;
      if (snake.moveProgress !== undefined && snake.moveProgress < 1) {
        snake.moveProgress = Math.min(1, snake.moveProgress + dt / 0.22);
      }
      if (snake.dying) {
        snake.dieElapsed += dt;
        if (snake.dieElapsed >= DIE_ANIM_DURATION_SEC) {
          snake.removed = true;
        }
      }
    }

    // Update shrooms
    for (const shroom of this.shroomsList) {
      if (shroom.removed) continue;
      shroom.animPhase = (shroom.animPhase + dt * 4) % 1;
      if (shroom.dying) {
        shroom.dieElapsed += dt;
        if (shroom.dieElapsed >= DIE_ANIM_DURATION_SEC) {
          shroom.removed = true;
        }
      }
    }

    // Update active player hop animation
    if (this.moveAnim) {
      this.moveAnim.elapsed += dt;
      if (this.moveAnim.elapsed >= this.moveAnim.duration) {
        const dir = this.moveAnim.direction;
        this.moveAnim = null;
        this.completePlayerMove(dir);
      }
    }

    // Smooth camera follow (matching Camera2D smoothing/speed = 4.0)
    const targetPx = this.getPlayerRenderPixel();
    const camTargetX = targetPx.x + 10;
    const camTargetY = targetPx.y + 4;
    const lerpFactor = 1 - Math.exp(-6.5 * dt);
    this.cameraX += (camTargetX - this.cameraX) * lerpFactor;
    this.cameraY += (camTargetY - this.cameraY) * lerpFactor;

    // Screen shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    // Floating popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.elapsed += dt;
      if (p.elapsed >= p.duration) {
        this.popups.splice(i, 1);
      }
    }

    // Fading trailing letters when flipping road directions
    for (let i = this.fadingRoadLetters.length - 1; i >= 0; i--) {
      const fl = this.fadingRoadLetters[i];
      fl.elapsed += dt;
      if (fl.elapsed >= fl.duration) {
        this.fadingRoadLetters.splice(i, 1);
      }
    }
  }

  /**
   * Immediately completes any in-progress hop (useful for deterministic testing).
   */
  public flushMoveAnimation(): void {
    if (!this.moveAnim) return;
    const dir = this.moveAnim.direction;
    this.moveAnim = null;
    this.completePlayerMove(dir);
  }

  private completePlayerMove(direction: Direction): void {
    const dest = getNeighborCoord(this.player.x, this.player.y, direction);
    this.player.x = dest.x;
    this.player.y = dest.y;

    const triggerHit = this.checkTrigger(this.player.x, this.player.y);
    if (triggerHit) {
      const total = this.triggers.length;
      const remaining = this.triggers.filter((t) => !t.visited).length;
      const visited = total - remaining;
      if (remaining === 0) {
        this.callbacks.onSfx?.('win');
        this.finishGame(true);
        return;
      }

      const prevMode = this.gameMode;
      const progress = visited / total;
      const nextMode: GameModeValue =
        progress < 1 / 3
          ? GameMode.LETTERS
          : progress < 2 / 3
            ? GameMode.NUMBERS
            : GameMode.HARDCODE;

      if (nextMode > prevMode) {
        this.gameMode = nextMode;
        this.callbacks.onModeChange?.(this.gameMode);
      }

      this.callbacks.onSfx?.('enter');
      const px = hexToPixel(this.player.x, this.player.y);
      const label =
        this.gameMode !== prevMode
          ? `CITY ${visited}/${total}! MODE: ${MODE_LABELS[this.gameMode]}`
          : `CITY ${visited}/${total}!`;
      this.spawnPopup(label, '#5fcde4', px.x + 10, px.y - 12);
    }

    this.randomizeLetters();
    this.checkLetters();

    // Continue in-progress road word OR generate fresh road word(s) on arrival
    const pending = this.pendingRoadStep;
    this.pendingRoadStep = null;
    if (pending && pending.nextStepIndex < pending.branch.word.length) {
      pending.branch.stepIndex = pending.nextStepIndex;
      pending.branch.expanded = true;
      this.roadBranches = [pending.branch];
      this.activeRoadWalk = { branch: pending.branch };
      this.roadOrigin = { x: this.player.x, y: this.player.y };

      // Sync the active road direction slot to the next expected road character
      // and keep adjacent non-road letter slots distinct from it
      const nextChar = pending.branch.word[pending.nextStepIndex];
      const nextStep = pending.branch.steps[pending.nextStepIndex];
      const activeDir = getDirectionBetween(this.player, nextStep) ?? pending.branch.direction;
      const activeSlot = this.letters.find((s) => s.direction === activeDir);
      if (activeSlot) {
        activeSlot.letter = nextChar;
        activeSlot.visible = true;
      }
      const pool =
        this.gameMode === GameMode.LETTERS
          ? LETTERS
          : this.gameMode === GameMode.NUMBERS
            ? NUMBERS
            : MIXED_SAFE;
      const used = new Set<string>([nextChar]);
      for (const slot of this.letters) {
        if (!slot.visible || slot === activeSlot) continue;
        if (used.has(slot.letter)) {
          const rep = pool.find((ch) => !used.has(ch));
          if (rep) slot.letter = rep;
        }
        used.add(slot.letter);
      }
    } else {
      this.refreshRoadWords();
    }

    this.checkShrooms();
    this.checkSnakes();

    if (this.gameIsRunning && !this.atWar) {
      this.turnStartMs = this.nowMs();
    }
  }

  private checkTrigger(x: number, y: number): boolean {
    for (const trig of this.triggers) {
      if (!trig.visited && trig.x === x && trig.y === y) {
        trig.visited = true;
        this.terrain.set(cellKey(x, y), TILE_TRIGGER_EMPTY);
        this.rebuildSortedTiles();
        return true;
      }
    }
    return false;
  }

  private checkShrooms(): void {
    let collectedAny = false;
    for (const shroom of this.shroomsList) {
      if (shroom.removed || shroom.dying) continue;
      if (isAdjacentHex(shroom, this.player)) {
        this.shrooms += 1;
        collectedAny = true;
        shroom.dying = true;
        shroom.dieElapsed = 0;
        this.callbacks.onSfx?.('shroom');
        const px = hexToPixel(shroom.x, shroom.y);
        const bonusLabel = this.fails === 0 ? 'SHROOM x4!' : 'SHROOM +100';
        this.spawnPopup(bonusLabel, '#df7126', px.x + 10, px.y - 8);
      }
    }

    const milestone = Math.floor(this.shrooms / FOREST_SHROOM_TRIGGER) * FOREST_SHROOM_TRIGGER;
    if (
      collectedAny &&
      milestone > this.lastForestShroomMilestone &&
      !this.atWar &&
      !this.atWordSearch &&
      this.gameIsRunning
    ) {
      this.lastForestShroomMilestone = milestone;
      this.openForestRun();
    }
  }

  public openForestRun(): void {
    if (this.atForestRun) return;
    const levelNumber = getLevelNumberFromMapId(this.currentMap.id);
    this.gameIsRunning = false;
    this.atForestRun = true;
    this.forestRun = startForestRunState(this.rng, levelNumber);
    this.callbacks.onSfx?.('enter');
    this.callbacks.onForestRunChange?.(this.forestRun);
  }

  public handleForestRunKey(rawKey: string): ForestKeyEvent {
    if (!this.atForestRun || !this.forestRun.active) {
      return 'ignored';
    }
    const ev = handleForestRunKeyInput(this.forestRun, rawKey, this.rng);
    if (ev === 'jump') {
      this.callbacks.onSfx?.('jump');
    } else if (ev === 'miss') {
      this.callbacks.onSfx?.('fail');
    } else if (ev === 'won') {
      this.playerColorTier += 1;
      this.callbacks.onSfx?.('win');
    }
    this.callbacks.onForestRunChange?.(this.forestRun);
    return ev;
  }

  public closeForestRun(): void {
    if (!this.atForestRun) return;
    const won = this.forestRun.status === 'won';
    this.atForestRun = false;
    this.forestRun = createIdleForestRunState();
    this.gameIsRunning = true;
    this.checkLetters();
    this.turnStartMs = this.nowMs();
    if (won) {
      const px = hexToPixel(this.player.x, this.player.y);
      this.spawnPopup('NEW COLOR!', '#99e550', px.x + 10, px.y - 12);
    }
    this.callbacks.onForestRunChange?.(this.forestRun);
    // In case a snake was already adjacent after collecting the 5th shroom
    this.checkSnakes();
  }

  private checkSnakes(): void {
    if (this.atWar || this.atForestRun || !this.gameIsRunning) return;
    for (const snake of this.snakes) {
      if (snake.removed || snake.dying) continue;
      if (isAdjacentHex(snake, this.player)) {
        this.openWarRoom(snake);
        return;
      }
    }
  }

  private openWarRoom(snake: WorldEntity): void {
    const levelNumber = getLevelNumberFromMapId(this.currentMap.id);
    const duel = getSnakeDuelConfig(levelNumber);
    this.callbacks.onSfx?.('snake');
    this.gameIsRunning = false;
    this.atWar = true;
    this.warRoom = startWarRoom(
      snake.id,
      this.rng,
      INITIAL_PLAYER_HP,
      duel.snakeHp,
      duel.wordsCount,
      duel.timeLimitSec,
    );
    this.callbacks.onWarRoomChange?.(this.warRoom);
  }

  public setWarRoomInput(text: string): void {
    if (!this.atWar || !this.warRoom.active) return;
    this.warRoom.inputText = autoAdvanceWarInput(
      this.warRoom.inputText,
      text,
      this.warRoom.currentWords,
    );
    this.callbacks.onWarRoomChange?.(this.warRoom);
  }

  public appendWarRoomChar(ch: string): void {
    if (!this.atWar || !this.warRoom.active) return;
    if (this.warRoom.inputText.length >= 80) return;
    const prev = this.warRoom.inputText;
    this.warRoom.inputText = autoAdvanceWarInput(
      prev,
      prev + ch,
      this.warRoom.currentWords,
    );
    this.callbacks.onWarRoomChange?.(this.warRoom);
  }

  public backspaceWarRoom(): void {
    if (!this.atWar || !this.warRoom.active) return;
    this.warRoom.inputText = this.warRoom.inputText.slice(0, -1);
    this.callbacks.onWarRoomChange?.(this.warRoom);
  }

  public submitWarRoom(): WarRoomCheckResult {
    if (!this.atWar || !this.warRoom.active) {
      return { outcome: 'continue', correct: false };
    }

    const result = submitWarRoomResponse(this.warRoom, this.rng);

    if (result.outcome === 'empty') {
      this.callbacks.onWarRoomChange?.(this.warRoom);
      return result;
    }

    if (result.correct) {
      this.callbacks.onSfx?.('enter');
    } else {
      this.callbacks.onSfx?.('fail');
    }

    if (result.outcome === 'player_won') {
      const prevCrown = this.crownTier;
      this.snakeTrophies += 1;
      const newCrown = this.crownTier;

      const defeatedId = this.warRoom.snakeId;
      const snake = this.snakes.find((s) => s.id === defeatedId);
      if (snake) {
        snake.dying = true;
        snake.dieElapsed = 0;
        const px = hexToPixel(snake.x, snake.y);
        this.spawnPopup('SNAKE DEFEATED!', '#99e550', px.x + 10, px.y - 10);
      }
      if (newCrown > prevCrown) {
        const ppx = hexToPixel(this.player.x, this.player.y);
        this.spawnPopup(
          `${getCrownName(newCrown)}!`,
          '#fbf236',
          ppx.x + 10,
          ppx.y - 18,
        );
      }
      this.atWar = false;
      this.gameIsRunning = true;
      this.checkLetters();
      this.turnStartMs = this.nowMs();
      this.callbacks.onWarRoomChange?.(this.warRoom);
      // Check if another snake is also adjacent
      this.checkSnakes();
    } else if (result.outcome === 'player_lost') {
      this.atWar = false;
      this.callbacks.onWarRoomChange?.(this.warRoom);
      this.finishGame(false);
    } else {
      this.callbacks.onWarRoomChange?.(this.warRoom);
    }

    return result;
  }

  private registerReactionTime(): void {
    const t = Math.max(1, Math.round(this.nowMs() - this.turnStartMs));
    this.timeLast = t;
    if (this.timeHi >= t) {
      this.timeHi = t;
    }
    this.timers.push(t);
  }

  public getCurrentTurnMs(): number {
    if (!this.gameIsRunning || this.atWar) return 0;
    return Math.max(0, Math.round(this.nowMs() - this.turnStartMs));
  }

  /**
   * Exact score calculation matching game.tscn `calculate_score()`.
   */
  public calculateScore(): number {
    const scoreHi = this.timeHi < 1000 ? POINTS_HI * (1000 - this.timeHi) : 0;
    const scoreFail = this.fails * POINTS_FAIL;
    const scoreShrooms =
      this.fails === 0
        ? this.shrooms * POINTS_SHROOM * POINTS_NO_FAIL_RATIO
        : this.shrooms * POINTS_SHROOM;
    return this.baseScore + scoreHi + scoreFail + scoreShrooms;
  }

  public calculateAverageSpeed(): number {
    if (this.timers.length === 0) return 0;
    const total = this.timers.reduce((sum, val) => sum + val, 0);
    return Math.round(total / this.timers.length);
  }

  private finishGame(win: boolean): void {
    const finalScore = this.calculateScore();
    this.gameIsRunning = false;
    const summary: GameOverSummary = {
      win,
      score: finalScore,
      shrooms: this.shrooms,
      averageSpeed: this.calculateAverageSpeed(),
      fails: this.fails,
      bestReaction: this.timeHi < 9999 ? this.timeHi : 0,
      mapId: this.currentMap.id,
    };
    this.finishedSummary = summary;
    this.callbacks.onGameOver?.(summary);
  }

  public getPlayerRenderPixel(): { x: number; y: number } {
    const base = hexToPixel(this.player.x, this.player.y);
    if (!this.moveAnim) return base;
    const t = Math.min(1, this.moveAnim.elapsed / this.moveAnim.duration);
    const dest = getNeighborCoord(this.player.x, this.player.y, this.moveAnim.direction);
    const end = hexToPixel(dest.x, dest.y);
    return {
      x: this.moveAnim.startPixelX + (end.x - this.moveAnim.startPixelX) * t,
      y: this.moveAnim.startPixelY + (end.y - this.moveAnim.startPixelY) * t,
    };
  }

  private spawnPopup(text: string, color: string, x: number, y: number): void {
    this.popups.push({
      id: this.nextPopupId++,
      text,
      color,
      x,
      y,
      elapsed: 0,
      duration: 0.85,
    });
  }

  private openWordSearch(gate: GateTile, direction: Direction): void {
    const gridSize = this.currentMap.wordSearchGridSize ?? 10;
    this.callbacks.onSfx?.('enter');
    this.gameIsRunning = false;
    this.atWordSearch = true;
    this.pendingGateDirection = direction;
    this.wordSearch = startWordSearch(gate.id, gridSize, this.rng);
    this.callbacks.onWordSearchChange?.(this.wordSearch);
  }

  public moveWordSearchCursor(dRow: number, dCol: number): boolean {
    if (!this.atWordSearch || !this.wordSearch.active) return false;
    const moved = moveWordSearchCursor(this.wordSearch, dRow, dCol);
    this.callbacks.onWordSearchChange?.(this.wordSearch);
    return moved;
  }

  public backspaceWordSearch(): boolean {
    if (!this.atWordSearch || !this.wordSearch.active) return false;
    const changed = backspaceWordSearch(this.wordSearch);
    if (changed) {
      this.callbacks.onWordSearchChange?.(this.wordSearch);
    }
    return changed;
  }

  public clearWordSearchSelection(): void {
    if (!this.atWordSearch || !this.wordSearch.active) return;
    clearWordSearchSelection(this.wordSearch);
    this.callbacks.onWordSearchChange?.(this.wordSearch);
  }

  public typeWordSearchKey(rawChar: string): WordSearchKeyResult {
    if (!this.atWordSearch || !this.wordSearch.active) {
      return { accepted: false, matched: false, word: null, completed: false };
    }

    const result = typeWordSearchChar(this.wordSearch, rawChar);
    if (result.matched) {
      this.callbacks.onSfx?.(result.completed ? 'win' : 'enter');
    } else if (result.accepted) {
      this.callbacks.onSfx?.('jump');
    } else {
      this.callbacks.onSfx?.('fail');
    }

    if (result.completed) {
      this.unlockPendingGate();
    } else {
      this.callbacks.onWordSearchChange?.(this.wordSearch);
    }
    return result;
  }

  public submitWordSearch(start: GridCoord, end: GridCoord): WordSearchSubmitResult {
    if (!this.atWordSearch || !this.wordSearch.active) {
      return { matched: false, word: null, completed: false };
    }

    const result = submitWordSearchSelection(this.wordSearch, start, end);
    if (result.matched) {
      this.callbacks.onSfx?.(result.completed ? 'win' : 'enter');
    } else {
      this.callbacks.onSfx?.('fail');
    }

    if (result.completed) {
      this.unlockPendingGate();
    } else {
      this.callbacks.onWordSearchChange?.(this.wordSearch);
    }

    return result;
  }

  private unlockPendingGate(): void {
    const gate = this.gates.find((g) => g.id === this.wordSearch.gateId);
    if (gate) {
      gate.unlocked = true;
      this.terrain.set(cellKey(gate.x, gate.y), TILE_GATE_OPEN);
      this.rebuildSortedTiles();
      const px = hexToPixel(gate.x, gate.y);
      this.spawnPopup('GATE OPEN!', '#fbf236', px.x + 10, px.y - 10);
    }

    const dir = this.pendingGateDirection;
    this.pendingGateDirection = null;
    this.atWordSearch = false;
    this.gameIsRunning = true;
    this.callbacks.onWordSearchChange?.(this.wordSearch);

    // Step smoothly onto the newly opened gate tile
    if (dir) {
      const dirMeta = DIRECTION_OFFSETS.find((d) => d.direction === dir)!;
      this.player.frame = dirMeta.frame;
      this.player.flipH = dirMeta.flipH;
      const startPx = hexToPixel(this.player.x, this.player.y);
      this.moveAnim = {
        direction: dir,
        elapsed: 0,
        duration: MOVE_ANIM_DURATION_SEC,
        startPixelX: startPx.x,
        startPixelY: startPx.y,
      };
    } else {
      this.checkLetters();
      this.turnStartMs = this.nowMs();
    }
  }

  public cancelWordSearch(): void {
    if (!this.atWordSearch) return;
    this.atWordSearch = false;
    this.pendingGateDirection = null;
    this.wordSearch = createIdleWordSearchState();
    this.gameIsRunning = true;
    this.turnStartMs = this.nowMs();
    this.callbacks.onWordSearchChange?.(this.wordSearch);
  }

  public exportSnapshot(): EngineSnapshot {
    const activeIdx = this.activeRoadWalk
      ? this.roadBranches.indexOf(this.activeRoadWalk.branch)
      : -1;
    return {
      mapId: this.currentMap.id,
      terrain: [...this.terrain.entries()],
      player: { ...this.player },
      snakes: this.snakes.map((s) => ({ ...s })),
      shroomsList: this.shroomsList.map((sh) => ({ ...sh })),
      letters: this.letters.map((l) => ({ ...l })),
      triggers: this.triggers.map((t) => ({ ...t })),
      gates: this.gates.map((g) => ({ ...g })),
      roadBranches: this.roadBranches.map((b) => ({
        ...b,
        steps: b.steps.map((st) => ({ ...st })),
      })),
      activeRoadBranchIndex: activeIdx >= 0 ? activeIdx : null,
      roadOrigin: this.roadOrigin ? { ...this.roadOrigin } : null,
      gameIsRunning: this.gameIsRunning,
      atWar: this.atWar,
      warRoom: {
        ...this.warRoom,
        currentWords: [...this.warRoom.currentWords],
      },
      atWordSearch: this.atWordSearch,
      wordSearch: {
        ...this.wordSearch,
        grid: this.wordSearch.grid.map((row) => [...row]),
        words: this.wordSearch.words.map((w) => ({
          ...w,
          cells: w.cells.map((c) => ({ ...c })),
        })),
        cursor: { ...this.wordSearch.cursor },
        anchor: this.wordSearch.anchor ? { ...this.wordSearch.anchor } : null,
        activeCells: this.wordSearch.activeCells.map((c) => ({ ...c })),
      },
      pendingGateDirection: this.pendingGateDirection,
      atForestRun: this.atForestRun,
      forestRun: {
        ...this.forestRun,
        letters: this.forestRun.letters.map((l) => ({ ...l })),
        smokeParticles: this.forestRun.smokeParticles.map((p) => ({ ...p })),
      },
      playerColorTier: this.playerColorTier,
      snakeTrophies: this.snakeTrophies,
      lastForestShroomMilestone: this.lastForestShroomMilestone,
      baseScore: this.baseScore,
      shrooms: this.shrooms,
      fails: this.fails,
      dirty: this.dirty,
      gameMode: this.gameMode,
      gameModeWin: this.gameModeWin,
      timeLast: this.timeLast,
      timeHi: this.timeHi,
      timers: [...this.timers],
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      finishedSummary: this.finishedSummary ? { ...this.finishedSummary } : null,
    };
  }

  public loadSnapshot(snapshot: EngineSnapshot): boolean {
    const mapMeta = PLAYABLE_MAPS.find((m) => m.id === snapshot.mapId);
    if (!mapMeta) return false;

    this.currentMap = mapMeta;
    this.terrain = new Map<string, number>(snapshot.terrain);
    this.player = { ...snapshot.player };
    this.snakes = snapshot.snakes.map((s) => ({ ...s }));
    this.shroomsList = snapshot.shroomsList.map((sh) => ({ ...sh }));
    this.letters = snapshot.letters.map((l) => ({ ...l }));
    this.triggers = snapshot.triggers.map((t) => ({ ...t }));
    this.gates = snapshot.gates.map((g) => ({ ...g }));
    this.popups = [];
    this.fadingRoadLetters = [];
    this.moveAnim = null;
    this.shakeTime = 0;

    this.roadNetwork = buildCityRoadNetwork(
      this.terrain,
      { x: mapMeta.startX, y: mapMeta.startY },
      this.triggers.map((t) => ({ x: t.x, y: t.y })),
    );
    this.roadBranches = snapshot.roadBranches.map((b) => ({
      ...b,
      steps: b.steps.map((st) => ({ ...st })),
    }));
    this.activeRoadWalk =
      snapshot.activeRoadBranchIndex !== null &&
      this.roadBranches[snapshot.activeRoadBranchIndex]
        ? { branch: this.roadBranches[snapshot.activeRoadBranchIndex] }
        : null;
    this.pendingRoadStep = null;
    this.roadOrigin = snapshot.roadOrigin ? { ...snapshot.roadOrigin } : null;

    this.gameIsRunning = snapshot.gameIsRunning;
    this.atWar = snapshot.atWar;
    this.warRoom = {
      ...snapshot.warRoom,
      currentWords: [...snapshot.warRoom.currentWords],
    };
    this.atWordSearch = snapshot.atWordSearch;
    this.wordSearch = {
      ...snapshot.wordSearch,
      grid: snapshot.wordSearch.grid.map((row) => [...row]),
      words: snapshot.wordSearch.words.map((w) => ({
        ...w,
        cells: w.cells.map((c) => ({ ...c })),
      })),
      cursor: { ...snapshot.wordSearch.cursor },
      anchor: snapshot.wordSearch.anchor ? { ...snapshot.wordSearch.anchor } : null,
      activeCells: snapshot.wordSearch.activeCells.map((c) => ({ ...c })),
    };
    this.pendingGateDirection = snapshot.pendingGateDirection;
    this.atForestRun = snapshot.atForestRun;
    this.forestRun = {
      ...snapshot.forestRun,
      letters: snapshot.forestRun.letters.map((l) => ({ ...l })),
      smokeParticles: snapshot.forestRun.smokeParticles.map((p) => ({ ...p })),
    };

    this.playerColorTier = snapshot.playerColorTier;
    this.snakeTrophies = snapshot.snakeTrophies;
    this.lastForestShroomMilestone = snapshot.lastForestShroomMilestone;
    this.baseScore = snapshot.baseScore;
    this.shrooms = snapshot.shrooms;
    this.fails = snapshot.fails;
    this.dirty = snapshot.dirty;
    this.gameMode = snapshot.gameMode;
    this.gameModeWin = snapshot.gameModeWin;
    this.timeLast = snapshot.timeLast;
    this.timeHi = snapshot.timeHi;
    this.timers = [...snapshot.timers];
    this.cameraX = snapshot.cameraX;
    this.cameraY = snapshot.cameraY;
    this.finishedSummary = snapshot.finishedSummary ? { ...snapshot.finishedSummary } : null;

    this.rebuildSortedTiles();
    this.turnStartMs = this.nowMs();

    this.callbacks.onWarRoomChange?.(this.warRoom);
    this.callbacks.onWordSearchChange?.(this.wordSearch);
    this.callbacks.onForestRunChange?.(this.forestRun);
    this.callbacks.onModeChange?.(this.gameMode);
    return true;
  }

  public getHudSnapshot(): GameHudSnapshot {
    return {
      running: this.gameIsRunning,
      score: this.gameIsRunning || this.finishedSummary ? this.calculateScore() : null,
      shrooms: this.shrooms,
      fails: this.fails,
      timeLast: this.timeLast,
      timeHi: this.timeHi,
      timeCurrent: this.getCurrentTurnMs(),
      mode: this.gameMode,
      triggersVisited: this.triggers.filter((t) => t.visited).length,
      triggersTotal: this.triggers.length,
      triggers: this.triggers,
      atWar: this.atWar,
      warRoom: this.warRoom,
      atWordSearch: this.atWordSearch,
      wordSearch: this.wordSearch,
      atForestRun: this.atForestRun,
      forestRun: this.forestRun,
      playerColorTier: this.playerColorTier,
      snakeTrophies: this.snakeTrophies,
      crownTier: this.crownTier,
    };
  }
}
