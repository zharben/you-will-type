import './style.css';
import { AudioManager } from './game/audio';
import { MODE_LABELS } from './game/constants';
import { drawPixelCrown, getCrownName } from './game/crownRenderer';
import { GameEngine } from './game/engine';
import { renderForestRunScene } from './game/forestRunRenderer';
import { getTopNineScores, saveHighScore } from './game/highScores';
import { getNextMap, PLAYABLE_MAPS, type PlayableMapMeta } from './game/maps';
import { GameRenderer, loadSpriteAssets } from './game/renderer';
import {
  clearAppState,
  loadAppState,
  saveAppState,
  SAVE_STATE_VERSION,
} from './game/saveState';
import {
  GameMode,
  type ForestRunState,
  type GameOverSummary,
  type GameSettings,
  type SceneName,
  type WarRoomState,
  type WordSearchState,
} from './game/types';
import { normalizeWarText } from './game/warRoom';
import { VirtualKeyboard, type VirtualKeyboardLayout } from './ui/virtualKeyboard';

const SETTINGS_KEY = 'you-will-type:settings:v1';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
}

function loadSettings(): GameSettings {
  const defaults: GameSettings = {
    sfxEnabled: true,
    musicEnabled: true,
    snakesMoveOnTypo: true,
    retroGrain: true,
    keyboardMode: 'auto',
    splitKeyboard: false,
    selectedMapId: PLAYABLE_MAPS[0].id,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

function persistSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function renderKeycapLogo(container: HTMLElement, words: string[]): void {
  container.innerHTML = '';
  let idx = 0;
  for (const word of words) {
    const wordEl = document.createElement('span');
    wordEl.className = 'keycap-word';
    for (const ch of word) {
      const tile = document.createElement('span');
      tile.className = 'keycap-tile';
      tile.textContent = ch.toUpperCase();
      tile.style.animationDelay = `${((idx * 0.13) % 0.9).toFixed(2)}s`;
      wordEl.appendChild(tile);
      idx++;
    }
    container.appendChild(wordEl);
  }
}

class YouWillTypeApp {
  private settings: GameSettings = loadSettings();
  private audio = new AudioManager();
  private engine: GameEngine;
  private renderer: GameRenderer | null = null;
  private vkb: VirtualKeyboard;

  private scene: SceneName = 'intro';
  private introTimerIds: number[] = [];
  private readyTimerIds: number[] = [];
  private hudBounceTimer: number | null = null;
  private lastGameOver: GameOverSummary | null = null;
  private pendingNextMap: PlayableMapMeta | null = null;
  private preservePlayerColorOnStart = false;
  private nickValue = '';
  private lastAutoSaveMs = 0;

  // DOM Elements
  private appEl = document.getElementById('app')!;
  private stageWrap = document.getElementById('stage-wrap')!;
  private canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  private brandPill = document.getElementById('brand-pill')!;
  private progressStrip = document.getElementById('game-progress-strip')!;
  private modeBadge = document.getElementById('mode-badge')!;
  private mapBadge = document.getElementById('map-badge')!;
  private cityTracker = document.getElementById('city-tracker')!;
  private cityPips: HTMLElement[] = [];
  private cityTriggersKey = '';

  private btnToggleKb = document.getElementById('btn-toggle-kb')!;
  private btnToggleSfx = document.getElementById('btn-toggle-sfx')!;
  private btnToggleMusic = document.getElementById('btn-toggle-music')!;
  private btnBackMenu = document.getElementById('btn-back-menu')!;
  private btnFullscreen = document.getElementById('btn-fullscreen')!;

  private sceneIntro = document.getElementById('scene-intro')!;
  private introSplashes = document.getElementById('intro-splashes')!;
  private splashP1x = document.getElementById('splash-p1x')!;
  private splashAseprite = document.getElementById('splash-aseprite')!;
  private splashTech = document.getElementById('splash-tech')!;
  private introCredits = document.getElementById('intro-credits')!;
  private btnIntroMenu = document.getElementById('btn-intro-menu')!;
  private btnIntroSkip = document.getElementById('btn-intro-skip')!;

  private sceneMenu = document.getElementById('scene-menu')!;
  private highscoresList = document.getElementById('highscores-list')!;
  private btnMenuPlay = document.getElementById('btn-menu-play')!;
  private btnMenuCredits = document.getElementById('btn-menu-credits')!;

  private sceneBriefing = document.getElementById('scene-briefing')!;
  private mapSelector = document.getElementById('map-selector')!;
  private btnToggleStalk = document.getElementById('btn-toggle-stalk')!;
  private btnBriefingBack = document.getElementById('btn-briefing-back')!;
  private btnBriefingStart = document.getElementById('btn-briefing-start')!;

  private sceneReady = document.getElementById('scene-ready')!;
  private readyLogo = document.getElementById('ready-logo')!;

  private warModal = document.getElementById('war-room-modal')!;
  private warPlayerHp = document.getElementById('war-player-hp')!;
  private warSnakeHp = document.getElementById('war-snake-hp')!;
  private warWords = document.getElementById('war-words')!;
  private warInput = document.getElementById('war-input') as HTMLInputElement;
  private warMessage = document.getElementById('war-message')!;
  private warTimerPill = document.getElementById('war-timer-pill')!;
  private warTimerVal = document.getElementById('war-timer-val')!;
  private btnWarSubmit = document.getElementById('btn-war-submit')!;

  private wsModal = document.getElementById('wordsearch-modal')!;
  private wsSizeBadge = document.getElementById('ws-size-badge')!;
  private wsProgressBadge = document.getElementById('ws-progress-badge')!;
  private wsGrid = document.getElementById('ws-grid')!;
  private wsWordList = document.getElementById('ws-word-list')!;
  private wsMessage = document.getElementById('ws-message')!;
  private btnWsCancel = document.getElementById('btn-ws-cancel')!;
  private wsCellEls: HTMLElement[][] = [];
  private wsRenderedGateId: string | null = null;
  private wsCursorEl: HTMLElement | null = null;
  private wsActiveEls: HTMLElement[] = [];

  private forestModal = document.getElementById('forest-run-modal')!;
  private forestHp = document.getElementById('forest-hp')!;
  private forestProgressBadge = document.getElementById('forest-progress-badge')!;
  private forestCanvas = document.getElementById('forest-canvas') as HTMLCanvasElement;
  private forestMessage = document.getElementById('forest-message')!;
  private forestResultOverlay = document.getElementById('forest-result-overlay')!;
  private forestResultTitle = document.getElementById('forest-result-title')!;
  private forestResultSub = document.getElementById('forest-result-sub')!;
  private btnForestContinue = document.getElementById('btn-forest-continue')!;

  private sceneGameOver = document.getElementById('scene-gameover')!;
  private goWinWrap = document.getElementById('gameover-win')!;
  private goLoseWrap = document.getElementById('gameover-lose')!;
  private goBannerText = document.getElementById('gameover-banner-text')!;
  private goShrooms = document.getElementById('go-shrooms')!;
  private goScore = document.getElementById('go-score')!;
  private goSpeed = document.getElementById('go-speed')!;
  private goNextPanel = document.getElementById('go-next-panel')!;
  private goNextTitle = document.getElementById('go-next-title')!;
  private goNextSubtitle = document.getElementById('go-next-subtitle')!;
  private btnGoNext = document.getElementById('btn-go-next')!;
  private goNickPanel = document.getElementById('go-nick-panel')!;
  private goNickInput = document.getElementById('go-nick-input') as HTMLInputElement;
  private btnGoSave = document.getElementById('btn-go-save')!;
  private btnGoRetry = document.getElementById('btn-go-retry')!;

  private gameHud = document.getElementById('game-hud')!;
  private hudScoreVal = document.getElementById('hud-score-val')!;
  private hudLastVal = document.getElementById('hud-last-val')!;
  private hudSpeedVal = document.getElementById('hud-speed-val')!;
  private hudBestVal = document.getElementById('hud-best-val')!;
  private hudShroomsVal = document.getElementById('hud-shrooms-val')!;
  private hudFailsVal = document.getElementById('hud-fails-val')!;
  private hudBounceCards = Array.from(document.querySelectorAll<HTMLElement>('[data-hud-bounce]'));

  private trophyBar = document.getElementById('trophy-bar')!;
  private trophyCrownWrap = document.getElementById('trophy-crown-wrap')!;
  private trophyCrownCanvas = document.getElementById('trophy-crown-canvas') as HTMLCanvasElement;
  private trophyCrownName = document.getElementById('trophy-crown-name')!;
  private trophyIcons = document.getElementById('trophy-icons')!;
  private renderedTrophies = -1;

  private vkbDock = document.getElementById('virtual-keyboard-dock')!;

  constructor() {
    this.audio.setSfxEnabled(this.settings.sfxEnabled);
    this.audio.setMusicEnabled(this.settings.musicEnabled);

    this.engine = new GameEngine({
      snakesMoveOnTypo: this.settings.snakesMoveOnTypo,
      callbacks: {
        onSfx: (name) => this.audio.playSfx(name),
        onGuiPress: () => this.triggerHudBounce(),
        onWarRoomChange: (state) => this.syncWarRoomUI(state),
        onWordSearchChange: (state) => this.syncWordSearchUI(state),
        onForestRunChange: (state) => this.syncForestRunUI(state),
        onGameOver: (summary) => this.enterGameOver(summary),
        onModeChange: () => this.syncVirtualKeyboardVisibility(),
      },
    });

    this.vkb = new VirtualKeyboard(this.vkbDock, {
      onChar: (ch) => this.handleVirtualChar(ch),
      onBackspace: () => this.handleVirtualBackspace(),
      onSpace: () => this.handleVirtualSpace(),
      onEnter: () => this.handleVirtualEnter(),
      onToggleSplit: (split) => {
        this.settings.splitKeyboard = split;
        persistSettings(this.settings);
      },
    });
    this.vkb.setSplit(this.settings.splitKeyboard);

    renderKeycapLogo(document.getElementById('menu-logo')!, ['YOU', 'WILL', 'TYPE']);
    renderKeycapLogo(document.getElementById('gameover-logo')!, ['YOU', 'WILL', 'TYPE']);

    this.bindUIEvents();
    this.renderMapSelector();
    this.syncToolbarButtons();
    this.syncVirtualKeyboardVisibility();
  }

  public async init(): Promise<void> {
    const assets = await loadSpriteAssets();
    this.renderer = new GameRenderer(this.canvas, assets);
    this.renderer.retroGrain = this.settings.retroGrain;

    const resizeNow = () => {
      const rect = this.stageWrap.getBoundingClientRect();
      this.renderer?.resize(rect.width, rect.height);
    };
    resizeNow();

    const ro = new ResizeObserver(() => resizeNow());
    ro.observe(this.stageWrap);
    window.addEventListener('resize', resizeNow);

    // Wait briefly for custom pixel font if available
    if (document.fonts && document.fonts.ready) {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 400))]);
    }

    // Resume saved game state seamlessly on page reload (if an active game or island victory exists)
    const saved = loadAppState();
    if (saved && this.engine.loadSnapshot(saved.engine)) {
      this.settings.selectedMapId = saved.engine.mapId;
      this.renderMapSelector();
      if (saved.scene === 'island_victory' && saved.engine.finishedSummary) {
        this.enterGameOver(saved.engine.finishedSummary);
      } else {
        this.resumeLoadedGame();
      }
    } else {
      this.enterIntro();
    }
    this.startLoop();
  }

  private startLoop(): void {
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - prev) / 1000, 0.1);
      prev = now;

      if (this.scene === 'game') {
        this.engine.update(dt);
        this.syncHudValues();
        this.syncWarRoomTimer();
        if (this.engine.crownTier >= 4) {
          this.renderTopBarCrown(this.engine.crownTier, now / 1000);
        }
        if (this.engine.atForestRun) {
          renderForestRunScene(
            this.forestCanvas,
            this.renderer?.getUnitsImage() ?? null,
            this.engine.forestRun,
            this.engine.playerColorTier,
            now / 1000,
            this.engine.crownTier,
          );
        }
        // Periodically checkpoint active game status without thrashing localStorage
        if (now - this.lastAutoSaveMs >= 800) {
          this.persistActiveState(false);
          this.lastAutoSaveMs = now;
        }
      }

      this.renderer?.render(this.scene, this.engine, now / 1000, dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private shouldShowVirtualKeyboard(): boolean {
    if (this.scene === 'game') {
      if (this.engine.atWordSearch) return false;
      if (this.settings.keyboardMode === 'on') return true;
      if (this.settings.keyboardMode === 'off') return false;
      return detectTouchDevice();
    }
    if (this.scene === 'gameover' && this.lastGameOver?.win && !this.pendingNextMap) {
      if (this.settings.keyboardMode === 'on') return true;
      if (this.settings.keyboardMode === 'off') return false;
      return detectTouchDevice();
    }
    return false;
  }

  private getTargetKeyboardLayout(): VirtualKeyboardLayout {
    if (this.scene === 'gameover' && this.lastGameOver?.win) {
      return 'nick';
    }
    if (this.engine.atForestRun) {
      return 'letters';
    }
    if (this.engine.atWar) {
      return 'war';
    }
    if (this.engine.gameMode === GameMode.NUMBERS) {
      return 'numbers';
    }
    if (this.engine.gameMode === GameMode.HARDCODE) {
      return 'hardcode';
    }
    return 'letters';
  }

  private syncVirtualKeyboardVisibility(): void {
    const show = this.shouldShowVirtualKeyboard();
    if (show) {
      this.vkb.setLayout(this.getTargetKeyboardLayout());
    }
    this.vkb.setVisible(show);
    this.appEl.classList.toggle('kb-hidden', !show);

    // When virtual keyboard is shown on tablets, prevent OS soft keyboard from popping over our game keyboard
    this.warInput.readOnly = show;
    this.goNickInput.readOnly = show;

    requestAnimationFrame(() => {
      const rect = this.stageWrap.getBoundingClientRect();
      this.renderer?.resize(rect.width, rect.height);
    });
  }

  private syncToolbarButtons(): void {
    const kbLabel =
      this.settings.keyboardMode === 'auto'
        ? 'KB: AUTO'
        : this.settings.keyboardMode === 'on'
          ? 'KB: ON'
          : 'KB: OFF';
    this.btnToggleKb.textContent = kbLabel;
    this.btnToggleKb.classList.toggle('active', this.settings.keyboardMode !== 'off');

    this.btnToggleSfx.textContent = this.settings.sfxEnabled ? 'SFX: ON' : 'SFX: OFF';
    this.btnToggleSfx.classList.toggle('active', this.settings.sfxEnabled);

    this.btnToggleMusic.textContent = this.settings.musicEnabled ? 'BGM: ON' : 'BGM: OFF';
    this.btnToggleMusic.classList.toggle('active', this.settings.musicEnabled);

    this.btnToggleStalk.textContent = this.settings.snakesMoveOnTypo
      ? 'MOVE ON TYPO: ON'
      : 'MOVE ON TYPO: OFF';
    this.btnToggleStalk.classList.toggle('active', this.settings.snakesMoveOnTypo);
  }

  private renderMapSelector(): void {
    this.mapSelector.innerHTML = '';
    for (const map of PLAYABLE_MAPS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-pill' + (map.id === this.settings.selectedMapId ? ' active' : '');
      btn.textContent = map.name;
      btn.title = map.subtitle;
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playSfx('enter');
        this.settings.selectedMapId = map.id;
        persistSettings(this.settings);
        this.renderMapSelector();
      });
      this.mapSelector.appendChild(btn);
    }
  }

  private clearTimers(ids: number[]): void {
    for (const id of ids) {
      window.clearTimeout(id);
    }
    ids.length = 0;
  }

  private hideAllScenes(): void {
    this.sceneIntro.classList.add('hidden');
    this.sceneMenu.classList.add('hidden');
    this.sceneBriefing.classList.add('hidden');
    this.sceneReady.classList.add('hidden');
    this.sceneGameOver.classList.add('hidden');
    this.warModal.classList.add('hidden');
    this.wsModal.classList.add('hidden');
    this.forestModal.classList.add('hidden');
    this.gameHud.classList.add('hidden');
    this.trophyBar.classList.add('hidden');
    this.progressStrip.classList.add('hidden');
    this.btnBackMenu.classList.add('hidden');
    this.brandPill.classList.remove('hidden');
  }

  /* ===================== SCENE TRANSITIONS ===================== */

  private enterIntro(): void {
    this.clearTimers(this.introTimerIds);
    this.clearTimers(this.readyTimerIds);
    this.scene = 'intro';
    this.hideAllScenes();
    this.sceneIntro.classList.remove('hidden', 'showing-credits');
    this.introSplashes.classList.remove('hidden');
    this.introCredits.classList.add('hidden');

    this.splashP1x.classList.remove('visible');
    this.splashAseprite.classList.remove('visible');
    this.splashTech.classList.remove('visible');

    this.audio.playMusic('intro');
    this.syncVirtualKeyboardVisibility();

    // Exact 6s intro sequence from intro.tscn
    this.introTimerIds.push(
      window.setTimeout(() => this.splashP1x.classList.add('visible'), 120),
      window.setTimeout(() => this.splashP1x.classList.remove('visible'), 1250),
      window.setTimeout(() => this.splashAseprite.classList.add('visible'), 1600),
      window.setTimeout(() => this.splashAseprite.classList.remove('visible'), 2700),
      window.setTimeout(() => this.splashTech.classList.add('visible'), 3050),
      window.setTimeout(() => this.splashTech.classList.remove('visible'), 4250),
      window.setTimeout(() => {
        this.introSplashes.classList.add('hidden');
        this.sceneIntro.classList.add('showing-credits');
        this.introCredits.classList.remove('hidden');
      }, 4650),
    );
  }

  private persistActiveState(flushHop = false): void {
    if (this.scene === 'game') {
      if (flushHop && this.engine.moveAnim) {
        this.engine.flushMoveAnimation();
      }
      saveAppState({
        version: SAVE_STATE_VERSION,
        scene: 'game',
        engine: this.engine.exportSnapshot(),
        savedAt: Date.now(),
      });
    } else if (this.scene === 'gameover' && this.lastGameOver?.win && this.pendingNextMap) {
      saveAppState({
        version: SAVE_STATE_VERSION,
        scene: 'island_victory',
        engine: this.engine.exportSnapshot(),
        savedAt: Date.now(),
      });
    }
  }

  private resumeLoadedGame(): void {
    this.clearTimers(this.introTimerIds);
    this.clearTimers(this.readyTimerIds);
    this.scene = 'game';
    this.hideAllScenes();
    this.brandPill.classList.add('hidden');
    this.progressStrip.classList.remove('hidden');
    this.btnBackMenu.classList.remove('hidden');
    this.gameHud.classList.remove('hidden');

    this.renderedTrophies = -1;
    this.mapBadge.textContent = this.engine.currentMap.name;
    this.syncHudValues();
    this.syncWarRoomUI(this.engine.warRoom);
    this.syncWordSearchUI(this.engine.wordSearch);
    this.syncForestRunUI(this.engine.forestRun);
    this.audio.playMusic('game');
    this.syncVirtualKeyboardVisibility();
    this.lastAutoSaveMs = performance.now();
  }

  private enterMenu(playIntroSfx = true): void {
    clearAppState();
    this.clearTimers(this.introTimerIds);
    this.clearTimers(this.readyTimerIds);
    this.scene = 'menu';
    this.hideAllScenes();
    this.sceneMenu.classList.remove('hidden');
    this.renderer?.setMenuCameraStage('menu');

    this.renderHighScores();
    this.audio.playMusic('menu');
    if (playIntroSfx) {
      this.audio.playSfx('intro');
    }
    this.syncVirtualKeyboardVisibility();
  }

  private renderHighScores(): void {
    const scores = getTopNineScores();
    this.highscoresList.innerHTML = '';
    scores.forEach((entry, idx) => {
      const li = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'hs-rank';
      rank.textContent = `${idx + 1}.`;
      const nick = document.createElement('span');
      nick.className = 'hs-nick';
      nick.textContent = entry.nick;
      const score = document.createElement('span');
      score.className = 'hs-score';
      score.textContent = String(entry.score);
      li.append(rank, nick, score);
      this.highscoresList.appendChild(li);
    });
  }

  private enterBriefing(): void {
    this.scene = 'briefing';
    this.audio.playSfx('enter');
    this.hideAllScenes();
    this.sceneBriefing.classList.remove('hidden');
    this.renderer?.setMenuCameraStage('briefing');
    this.renderMapSelector();
    this.syncToolbarButtons();
    this.syncVirtualKeyboardVisibility();
  }

  private enterReadyCountdown(): void {
    this.clearTimers(this.readyTimerIds);
    this.scene = 'ready';
    this.audio.playSfx('enter');
    this.hideAllScenes();
    this.sceneReady.classList.remove('hidden');
    this.renderer?.setMenuCameraStage('ready');

    // Matches menu.tscn anims/start: R E A D Y followed by ., ., .
    renderKeycapLogo(this.readyLogo, ['READY...']);
    const tiles = Array.from(this.readyLogo.querySelectorAll<HTMLElement>('.keycap-tile'));
    // Hide the 3 dots initially
    for (let i = 5; i < tiles.length; i++) {
      tiles[i].style.visibility = 'hidden';
    }

    this.readyTimerIds.push(
      window.setTimeout(() => {
        if (tiles[5]) tiles[5].style.visibility = 'visible';
        this.audio.playSfx('jump');
      }, 360),
      window.setTimeout(() => {
        if (tiles[6]) tiles[6].style.visibility = 'visible';
        this.audio.playSfx('jump');
      }, 720),
      window.setTimeout(() => {
        if (tiles[7]) tiles[7].style.visibility = 'visible';
        this.audio.playSfx('jump');
      }, 1080),
      window.setTimeout(() => {
        this.enterGame();
      }, 1420),
    );
  }

  private enterGame(): void {
    this.clearTimers(this.readyTimerIds);
    this.scene = 'game';
    this.hideAllScenes();
    this.brandPill.classList.add('hidden');
    this.progressStrip.classList.remove('hidden');
    this.btnBackMenu.classList.remove('hidden');
    this.gameHud.classList.remove('hidden');

    this.engine.snakesMoveOnTypo = this.settings.snakesMoveOnTypo;
    this.engine.startNewGame(this.settings.selectedMapId, this.preservePlayerColorOnStart);
    this.preservePlayerColorOnStart = false;
    this.renderedTrophies = -1;
    this.mapBadge.textContent = this.engine.currentMap.name;

    this.audio.playMusic('game');
    this.syncHudValues();
    this.syncVirtualKeyboardVisibility();
    this.persistActiveState(false);
    this.lastAutoSaveMs = performance.now();
  }

  private enterGameOver(summary: GameOverSummary): void {
    this.lastGameOver = summary;
    this.pendingNextMap = summary.win ? getNextMap(summary.mapId) : null;
    this.scene = 'gameover';
    this.hideAllScenes();
    this.sceneGameOver.classList.remove('hidden');
    this.audio.playMusic('end');

    if (summary.win) {
      const completedMap = PLAYABLE_MAPS.find((m) => m.id === summary.mapId);
      const mapLabel = completedMap?.name ?? 'ISLAND';

      this.goWinWrap.classList.remove('hidden');
      this.goLoseWrap.classList.add('hidden');
      this.goShrooms.textContent = String(summary.shrooms);
      this.goScore.textContent = String(summary.score);
      this.goSpeed.textContent = `${summary.averageSpeed} MS`;

      if (this.pendingNextMap) {
        this.goBannerText.textContent = `${mapLabel} CLEARED · VICTORY!`;
        this.goNextPanel.classList.remove('hidden');
        this.goNickPanel.classList.add('hidden');
        this.goNextTitle.textContent = `NEXT: ${this.pendingNextMap.name}`;
        this.goNextSubtitle.textContent = this.pendingNextMap.subtitle;
        this.btnGoNext.textContent = `NEXT > ${this.pendingNextMap.name} ↵`;
        this.persistActiveState(false);
      } else {
        clearAppState();
        this.goBannerText.textContent = 'ALL ISLANDS CLEARED · VICTORY!';
        this.goNextPanel.classList.add('hidden');
        this.goNickPanel.classList.remove('hidden');
        this.nickValue = '';
        this.goNickInput.value = '';
      }
    } else {
      clearAppState();
      this.goWinWrap.classList.add('hidden');
      this.goLoseWrap.classList.remove('hidden');
    }

    this.syncVirtualKeyboardVisibility();

    if (summary.win && !this.pendingNextMap && !this.vkb.isVisible()) {
      window.setTimeout(() => this.goNickInput.focus(), 60);
    }
  }

  private startNextIsland(): void {
    const nextMap = this.pendingNextMap;
    if (!nextMap) return;
    this.pendingNextMap = null;
    this.preservePlayerColorOnStart = true;
    this.settings.selectedMapId = nextMap.id;
    persistSettings(this.settings);
    this.renderMapSelector();
    this.audio.playSfx('enter');
    this.enterReadyCountdown();
  }

  private saveAndReturnToMenu(): void {
    if (this.lastGameOver?.win) {
      const nick = this.goNickInput.value.trim() || this.nickValue.trim();
      saveHighScore(nick || 'UNKN', this.lastGameOver.score);
      this.audio.playSfx('enter');
    }
    this.enterMenu(false);
  }

  /* ===================== HUD & WAR ROOM SYNC ===================== */

  private triggerHudBounce(): void {
    if (this.hudBounceTimer !== null) {
      window.clearTimeout(this.hudBounceTimer);
    }
    for (const card of this.hudBounceCards) {
      card.classList.add('hud-bounce');
    }
    this.hudBounceTimer = window.setTimeout(() => {
      for (const card of this.hudBounceCards) {
        card.classList.remove('hud-bounce');
      }
      this.hudBounceTimer = null;
    }, 140);
  }

  private renderTopBarCrown(crownTier: number, timeSec: number): void {
    const cctx = this.trophyCrownCanvas.getContext('2d');
    if (!cctx || crownTier <= 0) return;
    const w = this.trophyCrownCanvas.width;
    const h = this.trophyCrownCanvas.height;
    cctx.clearRect(0, 0, w, h);
    cctx.imageSmoothingEnabled = false;

    const visualTier = Math.min(crownTier, 4);
    const scale =
      visualTier === 1 ? 2.4 :
      visualTier === 2 ? 1.9 :
      visualTier === 3 ? 1.6 :
      1.15;
    const baseY =
      visualTier === 1 ? 22 :
      visualTier === 2 ? 24 :
      visualTier === 3 ? 25 :
      26;
    drawPixelCrown(cctx, w * 0.5, baseY, crownTier, scale, timeSec);
  }

  private syncHudValues(): void {
    const snap = this.engine.getHudSnapshot();
    this.hudScoreVal.textContent = snap.score !== null ? String(snap.score) : '-';
    this.hudLastVal.textContent = `${snap.timeLast} MS`;
    this.hudSpeedVal.textContent = `${snap.timeCurrent} MS`;
    this.hudBestVal.textContent = snap.timeHi < 9999 ? `${snap.timeHi} MS` : '-- MS';
    this.hudShroomsVal.textContent = String(snap.shrooms);
    this.hudFailsVal.textContent = String(snap.fails);

    this.modeBadge.textContent = `MODE: ${MODE_LABELS[snap.mode]}`;
    this.modeBadge.classList.toggle('mode-numbers', snap.mode === GameMode.NUMBERS);
    this.modeBadge.classList.toggle('mode-hardcode', snap.mode === GameMode.HARDCODE);

    const triggersKey = snap.triggers.map((t) => `${t.x},${t.y}:${t.tileId}`).join('|');
    if (this.cityTriggersKey !== triggersKey) {
      this.cityTriggersKey = triggersKey;
      this.cityTracker.innerHTML = '';
      this.cityTracker.classList.toggle('compact', snap.triggers.length > 5);
      this.cityPips = snap.triggers.map((trig, idx) => {
        const pip = document.createElement('span');
        pip.className = 'city-pip';
        pip.dataset.tile = String(trig.tileId);
        const colorName = trig.tileId === 21 ? 'Blue' : trig.tileId === 22 ? 'Gold' : 'Green';
        pip.title = `City ${idx + 1} (${colorName})`;
        this.cityTracker.appendChild(pip);
        return pip;
      });
    }

    for (let i = 0; i < snap.triggers.length; i++) {
      this.cityPips[i].classList.toggle('visited', snap.triggers[i].visited);
    }

    // Update top-of-screen Snake Trophy / Crown bar
    if (snap.snakeTrophies <= 0) {
      this.trophyBar.classList.add('hidden');
      this.renderedTrophies = 0;
    } else {
      this.trophyBar.classList.remove('hidden');
      if (this.renderedTrophies !== snap.snakeTrophies) {
        this.renderedTrophies = snap.snakeTrophies;
        const remainder = snap.snakeTrophies % 3;

        if (snap.crownTier > 0) {
          this.trophyCrownWrap.classList.remove('hidden');
          this.trophyCrownName.textContent = getCrownName(snap.crownTier);
          this.renderTopBarCrown(snap.crownTier, performance.now() / 1000);
        } else {
          this.trophyCrownWrap.classList.add('hidden');
        }

        // Show only snakes toward the next crown; when a crown is earned (multiple of 3), snakes disappear!
        this.trophyIcons.innerHTML = '';
        for (let i = 0; i < remainder; i++) {
          const icon = document.createElement('span');
          icon.className = 'sprite-unit unit-snake trophy-snake-icon';
          icon.title = `Snake Trophy ${i + 1} / 3 toward next crown`;
          this.trophyIcons.appendChild(icon);
        }
      }
    }
  }

  private syncWarRoomTimer(): void {
    const wr = this.engine.warRoom;
    if (!wr.active) return;
    if (wr.timeRemainingSec === null) {
      this.warTimerVal.textContent = 'UNLIMITED';
      this.warTimerPill.classList.remove('timer-warning', 'timer-danger');
      return;
    }
    const secs = Math.ceil(wr.timeRemainingSec);
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    this.warTimerVal.textContent = `${mins}:${String(rem).padStart(2, '0')} (${secs}S)`;
    this.warTimerPill.classList.toggle('timer-warning', secs <= 30 && secs > 10);
    this.warTimerPill.classList.toggle('timer-danger', secs <= 10);
  }

  private syncWarRoomUI(state: WarRoomState): void {
    if (!state.active) {
      this.warModal.classList.add('hidden');
      if (this.scene === 'game') {
        this.gameHud.classList.remove('hidden');
      }
      this.syncVirtualKeyboardVisibility();
      return;
    }

    this.warModal.classList.remove('hidden');
    this.gameHud.classList.add('hidden');

    // Hearts
    this.warPlayerHp.innerHTML = '';
    for (let i = 0; i < state.playerHp; i++) {
      const h = document.createElement('span');
      h.className = 'heart-sprite heart-player';
      this.warPlayerHp.appendChild(h);
    }

    this.warSnakeHp.innerHTML = '';
    for (let i = 0; i < state.snakeHp; i++) {
      const h = document.createElement('span');
      h.className = 'heart-sprite heart-snake';
      this.warSnakeHp.appendChild(h);
    }

    // Highlight typed progress against snake's target string (ignoring spaces as in original!)
    const targetDisplay = state.currentString.toUpperCase();
    const typedNorm = normalizeWarText(state.inputText);
    this.warWords.innerHTML = '';
    let normIdx = 0;
    for (let i = 0; i < targetDisplay.length; i++) {
      const ch = targetDisplay[i];
      const span = document.createElement('span');
      span.textContent = ch;
      if (ch === ' ') {
        span.className = normIdx <= typedNorm.length && normIdx > 0 && typedNorm.length >= normIdx ? 'war-char-ok' : 'war-char-pending';
      } else if (normIdx < typedNorm.length) {
        const expected = ch.toLowerCase();
        span.className = typedNorm[normIdx] === expected ? 'war-char-ok' : 'war-char-bad';
        normIdx++;
      } else {
        span.className = 'war-char-pending';
      }
      if (ch === '0') {
        span.classList.add('slashed-zero');
      }
      this.warWords.appendChild(span);
    }

    if (this.warInput.value !== state.inputText) {
      this.warInput.value = state.inputText;
    }

    this.warMessage.textContent = state.message;
    this.warMessage.className = `war-message msg-${state.messageKind}`;
    this.syncWarRoomTimer();

    this.syncVirtualKeyboardVisibility();
    if (!this.vkb.isVisible()) {
      this.warInput.focus();
    }
  }

  private clearWordSearchDynamicClasses(): void {
    if (this.wsCursorEl) {
      this.wsCursorEl.classList.remove('ws-cursor');
      this.wsCursorEl = null;
    }
    for (const el of this.wsActiveEls) {
      el.classList.remove('ws-active');
    }
    this.wsActiveEls = [];
  }

  private syncWordSearchUI(state: WordSearchState): void {
    if (!state.active) {
      this.wsModal.classList.add('hidden');
      this.wsRenderedGateId = null;
      this.clearWordSearchDynamicClasses();
      if (this.scene === 'game' && !this.engine.atWar) {
        this.gameHud.classList.remove('hidden');
      }
      this.syncVirtualKeyboardVisibility();
      return;
    }

    this.wsModal.classList.remove('hidden');
    this.gameHud.classList.add('hidden');
    this.syncVirtualKeyboardVisibility();

    this.wsSizeBadge.textContent = `${state.gridSize}×${state.gridSize}`;
    this.wsProgressBadge.textContent = `${state.foundCount} / ${state.totalWords}`;
    this.wsMessage.textContent = state.message;
    this.wsMessage.className = 'ws-message';
    if (state.messageKind === 'correct') this.wsMessage.classList.add('correct');
    if (state.messageKind === 'wrong') this.wsMessage.classList.add('wrong');

    // Rebuild grid DOM only when opening a new gate challenge (smooth on 35×35!)
    if (this.wsRenderedGateId !== state.gateId) {
      this.wsRenderedGateId = state.gateId;
      this.clearWordSearchDynamicClasses();
      this.wsGrid.innerHTML = '';
      this.wsGrid.style.setProperty('--ws-size', String(state.gridSize));
      const cellPx =
        state.gridSize <= 10 ? 32 :
        state.gridSize <= 15 ? 26 :
        state.gridSize <= 20 ? 22 :
        state.gridSize <= 25 ? 19 :
        state.gridSize <= 30 ? 17 :
        15;
      const fontPx =
        state.gridSize <= 10 ? 15 :
        state.gridSize <= 15 ? 13 :
        state.gridSize <= 20 ? 11 :
        state.gridSize <= 25 ? 10 :
        state.gridSize <= 30 ? 9 :
        8;
      this.wsGrid.style.setProperty('--ws-cell', `${cellPx}px`);
      this.wsGrid.style.setProperty('--ws-font', `${fontPx}px`);

      const frag = document.createDocumentFragment();
      this.wsCellEls = [];
      for (let r = 0; r < state.gridSize; r++) {
        const rowEls: HTMLElement[] = [];
        for (let c = 0; c < state.gridSize; c++) {
          const cell = document.createElement('div');
          cell.className = 'ws-cell';
          cell.textContent = state.grid[r][c];
          frag.appendChild(cell);
          rowEls.push(cell);
        }
        this.wsCellEls.push(rowEls);
      }
      this.wsGrid.appendChild(frag);
    }

    // Highlight active typed sequence and current cursor cell
    this.clearWordSearchDynamicClasses();
    for (const c of state.activeCells) {
      const el = this.wsCellEls[c.row]?.[c.col];
      if (el) {
        el.classList.add('ws-active');
        this.wsActiveEls.push(el);
      }
    }
    const curEl = this.wsCellEls[state.cursor.row]?.[state.cursor.col];
    if (curEl) {
      curEl.classList.add('ws-cursor');
      this.wsCursorEl = curEl;
      curEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    // Highlight found words on the grid
    for (const w of state.words) {
      if (!w.found) continue;
      for (const c of w.cells) {
        this.wsCellEls[c.row]?.[c.col]?.classList.add('ws-found');
      }
    }

    // Update target word list
    this.wsWordList.innerHTML = '';
    for (const w of state.words) {
      const li = document.createElement('li');
      li.className = 'ws-word-item' + (w.found ? ' found' : '');
      li.textContent = w.word;
      this.wsWordList.appendChild(li);
    }
  }

  private syncForestRunUI(state: ForestRunState): void {
    if (!state.active) {
      this.forestModal.classList.add('hidden');
      this.forestResultOverlay.classList.add('hidden');
      if (this.scene === 'game' && !this.engine.atWar && !this.engine.atWordSearch) {
        this.gameHud.classList.remove('hidden');
      }
      this.syncVirtualKeyboardVisibility();
      return;
    }

    this.forestModal.classList.remove('hidden');
    this.gameHud.classList.add('hidden');
    this.syncVirtualKeyboardVisibility();

    this.forestHp.innerHTML = '';
    for (let i = 0; i < state.hp; i++) {
      const h = document.createElement('span');
      h.className = 'heart-sprite heart-player';
      this.forestHp.appendChild(h);
    }

    this.forestProgressBadge.textContent = `CLEARED ${state.jumpedCount} / ${state.targetJumps}`;
    this.forestMessage.textContent = state.message;
    this.forestMessage.className = 'forest-message';
    if (state.status === 'won') {
      this.forestMessage.classList.add('correct');
      this.forestResultTitle.textContent = 'FOREST CLEARED!';
      this.forestResultTitle.className = 'forest-result-title won';
      this.forestResultSub.textContent = 'NEW CHARACTER COLOR UNLOCKED!';
      this.forestResultOverlay.classList.remove('hidden');
    } else if (state.status === 'lost') {
      this.forestMessage.classList.add('wrong');
      this.forestResultTitle.textContent = 'MINI-GAME LOST';
      this.forestResultTitle.className = 'forest-result-title lost';
      this.forestResultSub.textContent = 'ALL 3 HEARTS LOST · BACK TO THE ISLAND';
      this.forestResultOverlay.classList.remove('hidden');
    } else {
      this.forestResultOverlay.classList.add('hidden');
    }
  }

  /* ===================== INPUT HANDLERS ===================== */

  private handleVirtualChar(ch: string): void {
    this.audio.unlock();

    if (this.scene === 'game') {
      if (this.engine.atForestRun) {
        if (this.engine.forestRun.status === 'playing' && /^[a-z]$/i.test(ch)) {
          const ev = this.engine.handleForestRunKey(ch);
          if (ev === 'jump' || ev === 'won') this.vkb.flashKey(ch, 'hit');
          else if (ev === 'miss') this.vkb.flashKey(ch, 'miss');
        }
        return;
      }
      if (this.engine.atWordSearch) {
        if (/^[a-z]$/i.test(ch)) {
          this.engine.typeWordSearchKey(ch);
        }
        return;
      }
      if (this.engine.atWar) {
        this.engine.appendWarRoomChar(ch);
        this.vkb.flashKey(ch, 'hit');
      } else {
        const res = this.engine.handleMoveKey(ch);
        if (res === 'hit') this.vkb.flashKey(ch, 'hit');
        else if (res === 'miss') this.vkb.flashKey(ch, 'miss');
      }
      return;
    }

    if (this.scene === 'gameover' && this.lastGameOver?.win) {
      if (this.nickValue.length < 8 && /^[a-z0-9]$/i.test(ch)) {
        this.nickValue += ch.toUpperCase();
        this.goNickInput.value = this.nickValue;
        this.audio.playSfx('jump');
        this.vkb.flashKey(ch, 'hit');
      }
    }
  }

  private handleVirtualBackspace(): void {
    this.audio.unlock();
    if (this.scene === 'game' && this.engine.atWar) {
      this.engine.backspaceWarRoom();
      return;
    }
    if (this.scene === 'gameover' && this.lastGameOver?.win) {
      this.nickValue = this.nickValue.slice(0, -1);
      this.goNickInput.value = this.nickValue;
    }
  }

  private handleVirtualSpace(): void {
    this.audio.unlock();
    if (this.scene === 'game' && this.engine.atWar) {
      this.engine.appendWarRoomChar(' ');
    }
  }

  private handleVirtualEnter(): void {
    this.audio.unlock();
    if (this.scene === 'game' && this.engine.atWar) {
      this.engine.submitWarRoom();
      return;
    }
    if (this.scene === 'gameover') {
      if (this.lastGameOver?.win && this.pendingNextMap) {
        this.startNextIsland();
      } else {
        this.saveAndReturnToMenu();
      }
    }
  }

  private handlePhysicalKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.audio.unlock();

    // Escape clears in-progress word search selection, exits word search, or returns to menu
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.scene === 'game' && this.engine.atWordSearch) {
        if (this.engine.wordSearch.typedPrefix.length > 0) {
          this.engine.clearWordSearchSelection();
        } else {
          this.engine.cancelWordSearch();
        }
        this.audio.playSfx('enter');
      } else if (this.scene === 'game' || this.scene === 'briefing' || this.scene === 'ready') {
        this.enterMenu(false);
      } else if (this.scene === 'intro') {
        this.enterMenu(true);
      }
      return;
    }

    if (this.scene === 'intro') {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.enterMenu(true);
      }
      return;
    }

    if (this.scene === 'menu') {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.enterBriefing();
      }
      return;
    }

    if (this.scene === 'briefing') {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.enterReadyCountdown();
      } else if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (PLAYABLE_MAPS[idx]) {
          this.settings.selectedMapId = PLAYABLE_MAPS[idx].id;
          persistSettings(this.settings);
          this.renderMapSelector();
          this.audio.playSfx('enter');
        }
      }
      return;
    }

    if (this.scene === 'ready') {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.enterGame();
      }
      return;
    }

    if (this.scene === 'game') {
      if (this.engine.atForestRun) {
        if (this.engine.forestRun.status !== 'playing') {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.engine.closeForestRun();
          }
        } else if (e.key.length === 1 && /^[a-z]$/i.test(e.key)) {
          e.preventDefault();
          const ev = this.engine.handleForestRunKey(e.key);
          if (ev === 'jump' || ev === 'won') this.vkb.flashKey(e.key, 'hit');
          else if (ev === 'miss') this.vkb.flashKey(e.key, 'miss');
        }
        return;
      }
      if (this.engine.atWordSearch) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.engine.moveWordSearchCursor(-1, 0);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.engine.moveWordSearchCursor(1, 0);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this.engine.moveWordSearchCursor(0, -1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.engine.moveWordSearchCursor(0, 1);
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          this.engine.backspaceWordSearch();
        } else if (e.key.length === 1 && /^[a-z]$/i.test(e.key)) {
          e.preventDefault();
          this.engine.typeWordSearchKey(e.key);
        }
        return;
      }
      if (this.engine.atWar) {
        // If native input isn't focused (e.g. tablet with BT keyboard + readonly), handle directly!
        const inputFocused = document.activeElement === this.warInput && !this.warInput.readOnly;
        if (e.key === 'Enter') {
          e.preventDefault();
          this.engine.submitWarRoom();
        } else if (!inputFocused) {
          if (e.key === 'Backspace') {
            e.preventDefault();
            this.engine.backspaceWarRoom();
          } else if (e.key === ' ') {
            e.preventDefault();
            this.engine.appendWarRoomChar(' ');
          } else if (e.key.length === 1 && /^[a-z0-9]$/i.test(e.key)) {
            e.preventDefault();
            this.engine.appendWarRoomChar(e.key);
            this.vkb.flashKey(e.key, 'hit');
          }
        }
        return;
      }

      if (e.key.length === 1 && /^[a-z0-9]$/i.test(e.key)) {
        e.preventDefault();
        const res = this.engine.handleMoveKey(e.key);
        if (res === 'hit') this.vkb.flashKey(e.key, 'hit');
        else if (res === 'miss') this.vkb.flashKey(e.key, 'miss');
      }
      return;
    }

    if (this.scene === 'gameover') {
      if (this.lastGameOver?.win && this.pendingNextMap) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.startNextIsland();
        }
        return;
      }
      const nickFocused = document.activeElement === this.goNickInput && !this.goNickInput.readOnly;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.saveAndReturnToMenu();
      } else if (this.lastGameOver?.win && !nickFocused) {
        if (e.key === 'Backspace') {
          e.preventDefault();
          this.handleVirtualBackspace();
        } else if (e.key.length === 1 && /^[a-z0-9]$/i.test(e.key)) {
          e.preventDefault();
          this.handleVirtualChar(e.key);
        }
      } else if (!this.lastGameOver?.win && e.key === ' ') {
        e.preventDefault();
        this.enterMenu(false);
      }
    }
  }

  private bindUIEvents(): void {
    window.addEventListener('keydown', (e) => this.handlePhysicalKeyDown(e));
    window.addEventListener('pagehide', () => this.persistActiveState(true));
    window.addEventListener('beforeunload', () => this.persistActiveState(true));

    // Unlock Web Audio on first pointer gesture anywhere
    const unlockOnce = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });

    // Top bar controls
    this.btnToggleKb.addEventListener('click', () => {
      this.audio.unlock();
      const order: Array<GameSettings['keyboardMode']> = ['auto', 'on', 'off'];
      const next = order[(order.indexOf(this.settings.keyboardMode) + 1) % order.length];
      this.settings.keyboardMode = next;
      persistSettings(this.settings);
      this.syncToolbarButtons();
      this.syncVirtualKeyboardVisibility();
      this.audio.playSfx('enter');
    });

    this.btnToggleSfx.addEventListener('click', () => {
      this.audio.unlock();
      this.settings.sfxEnabled = !this.settings.sfxEnabled;
      this.audio.setSfxEnabled(this.settings.sfxEnabled);
      persistSettings(this.settings);
      this.syncToolbarButtons();
      if (this.settings.sfxEnabled) this.audio.playSfx('enter');
    });

    this.btnToggleMusic.addEventListener('click', () => {
      this.audio.unlock();
      this.settings.musicEnabled = !this.settings.musicEnabled;
      this.audio.setMusicEnabled(this.settings.musicEnabled);
      persistSettings(this.settings);
      this.syncToolbarButtons();
    });

    this.btnBackMenu.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('enter');
      this.enterMenu(false);
    });

    this.btnFullscreen.addEventListener('click', () => {
      this.audio.unlock();
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        void document.exitFullscreen?.().catch(() => {});
      }
    });

    // Intro controls
    this.btnIntroMenu.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('enter');
      this.enterMenu(true);
    });
    this.btnIntroSkip.addEventListener('click', () => {
      this.audio.unlock();
      this.enterMenu(true);
    });
    this.sceneIntro.addEventListener('click', (e) => {
      if (e.target === this.sceneIntro || this.introSplashes.contains(e.target as Node)) {
        this.audio.unlock();
        this.enterMenu(true);
      }
    });

    // Menu controls
    this.btnMenuPlay.addEventListener('click', () => {
      this.audio.unlock();
      this.enterBriefing();
    });
    this.btnMenuCredits.addEventListener('click', () => {
      this.audio.unlock();
      this.enterIntro();
    });

    // Briefing controls
    this.btnToggleStalk.addEventListener('click', () => {
      this.audio.unlock();
      this.settings.snakesMoveOnTypo = !this.settings.snakesMoveOnTypo;
      persistSettings(this.settings);
      this.syncToolbarButtons();
      this.audio.playSfx('enter');
    });
    this.btnBriefingBack.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('enter');
      this.enterMenu(false);
    });
    this.btnBriefingStart.addEventListener('click', () => {
      this.audio.unlock();
      this.enterReadyCountdown();
    });

    // War Room native input sync (for desktop / physical keyboard users)
    this.warInput.addEventListener('input', () => {
      this.engine.setWarRoomInput(this.warInput.value);
    });
    this.btnWarSubmit.addEventListener('click', () => {
      this.audio.unlock();
      this.engine.submitWarRoom();
    });

    // Word Search close button (grid interaction is keyboard-driven)
    this.btnWsCancel.addEventListener('click', () => {
      this.audio.unlock();
      this.engine.cancelWordSearch();
      this.audio.playSfx('enter');
    });

    // Forest Run continue button
    this.btnForestContinue.addEventListener('click', () => {
      this.audio.unlock();
      this.engine.closeForestRun();
    });

    // Game Over controls
    this.goNickInput.addEventListener('input', () => {
      this.nickValue = this.goNickInput.value
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 8);
      this.goNickInput.value = this.nickValue;
    });
    this.btnGoNext.addEventListener('click', () => {
      this.audio.unlock();
      this.startNextIsland();
    });
    this.btnGoSave.addEventListener('click', () => {
      this.audio.unlock();
      this.saveAndReturnToMenu();
    });
    this.btnGoRetry.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('enter');
      this.enterMenu(false);
    });
  }
}

const app = new YouWillTypeApp();
void app.init();
