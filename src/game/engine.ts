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
  type FloatingPopup,
  type ForestRunState,
  type GameHudSnapshot,
  type GameModeValue,
  type GameOverSummary,
  type GateTile,
  type GridCoord,
  type LetterSlot,
  type PlayerMoveAnim,
  type SfxName,
  type TriggerTile,
  type WarRoomState,
  type WordSearchState,
  type WorldEntity,
} from './types';
import {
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
  public popups: FloatingPopup[] = [];

  public gameIsRunning = false;
  public atWar = false;
  public warRoom: WarRoomState = createIdleWarRoomState();
  public atWordSearch = false;
  public wordSearch: WordSearchState = createIdleWordSearchState();
  public atForestRun = false;
  public forestRun: ForestRunState = createIdleForestRunState();
  public playerColorTier = 0;
  private forestMiniGameTriggered = false;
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

  public startNewGame(mapId?: string, preserveColor = false): void {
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

    this.baseScore = 0;
    this.shrooms = 0;
    this.fails = 0;
    this.dirty = false;

    this.gameMode = GameMode.LETTERS;
    this.gameModeWin = GameMode.HARDCODE;
    this.atWar = false;
    this.warRoom = createIdleWarRoomState();
    this.atWordSearch = false;
    this.wordSearch = createIdleWordSearchState();
    this.atForestRun = false;
    this.forestRun = createIdleForestRunState();
    this.forestMiniGameTriggered = false;
    if (!preserveColor) {
      this.playerColorTier = 0;
    }
    this.pendingGateDirection = null;
    this.moveAnim = null;
    this.finishedSummary = null;
    this.shakeTime = 0;

    this.timeLast = 0;
    this.timeHi = 9999;
    this.timers = [];

    this.player = this.createPlayerEntity(mapMeta.startX, mapMeta.startY);
    this.letters = this.createLetterSlots();

    this.autoSpawnEntities();
    this.roadNetwork = buildCityRoadNetwork(
      this.terrain,
      { x: mapMeta.startX, y: mapMeta.startY },
      this.triggers.map((t) => ({ x: t.x, y: t.y })),
    );
    this.rebuildSortedTiles();

    this.randomizeLetters();
    this.checkLetters();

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
    return this.letters.filter((s) => s.visible).map((s) => s.letter);
  }

  public getSlotForLetter(letter: string): LetterSlot | undefined {
    const lower = letter.toLowerCase();
    return this.letters.find((s) => s.visible && s.letter === lower);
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

    const matchedSlot = this.getSlotForLetter(hit);
    if (matchedSlot) {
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

    // Typo / wrong letter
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

    if (
      collectedAny &&
      !this.forestMiniGameTriggered &&
      this.shrooms >= FOREST_SHROOM_TRIGGER &&
      !this.atWar &&
      !this.atWordSearch &&
      this.gameIsRunning
    ) {
      this.openForestRun();
    }
  }

  public openForestRun(): void {
    if (this.atForestRun) return;
    this.forestMiniGameTriggered = true;
    this.gameIsRunning = false;
    this.atForestRun = true;
    this.forestRun = startForestRunState(this.rng);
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
    this.warRoom.inputText = text;
    this.callbacks.onWarRoomChange?.(this.warRoom);
  }

  public appendWarRoomChar(ch: string): void {
    if (!this.atWar || !this.warRoom.active) return;
    if (this.warRoom.inputText.length >= 80) return;
    this.warRoom.inputText += ch;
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
      const defeatedId = this.warRoom.snakeId;
      const snake = this.snakes.find((s) => s.id === defeatedId);
      if (snake) {
        snake.dying = true;
        snake.dieElapsed = 0;
        const px = hexToPixel(snake.x, snake.y);
        this.spawnPopup('SNAKE DEFEATED!', '#99e550', px.x + 10, px.y - 10);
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
    };
  }
}
