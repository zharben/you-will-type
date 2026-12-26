import {
  CLEAR_COLOR,
  DIE_ANIM_DURATION_SEC,
  PLAYER_COLOR_FILTERS,
  TILE_BARRIER,
  TILE_GATE_LOCKED,
  TILE_GATE_OPEN,
  TILE_H,
  TILE_ROAD_AUTO,
  TILE_TRIGGER,
  TILE_TRIGGER_EMPTY,
  TILE_W,
  TILESET_REGIONS,
  UNIT_H,
  UNIT_W,
} from './constants';
import { drawPixelCrown } from './crownRenderer';
import { GameEngine } from './engine';
import { decodeGodotTileData, getSortedTiles, hexToPixel, type DecodedTile } from './hex';
import { GAME_OVER_TILE_DATA, MENU_TILE_DATA } from './maps';
import type { LetterSlot, SceneName, WorldEntity } from './types';

export interface SpriteAssets {
  hexes: HTMLImageElement;
  units: HTMLImageElement;
  selectors: HTMLImageElement;
  filmgrain: HTMLImageElement;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export async function loadSpriteAssets(): Promise<SpriteAssets> {
  const [hexes, units, selectors, filmgrain] = await Promise.all([
    loadImage('./assets/sprites/hexes.png'),
    loadImage('./assets/sprites/units.png'),
    loadImage('./assets/sprites/selectors.png'),
    loadImage('./assets/sprites/filmgrain.png'),
  ]);
  return { hexes, units, selectors, filmgrain };
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: SpriteAssets;

  private menuTiles: DecodedTile[];
  private gameOverTiles: DecodedTile[];
  private menuCameraX = 110;
  private menuCameraTargetX = 110;
  private grainTick = 0;

  public retroGrain = true;

  constructor(canvas: HTMLCanvasElement, assets: SpriteAssets) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = ctx;
    this.assets = assets;
    this.menuTiles = getSortedTiles(decodeGodotTileData(MENU_TILE_DATA));
    this.gameOverTiles = getSortedTiles(decodeGodotTileData(GAME_OVER_TILE_DATA));
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(cssWidth * dpr));
    const h = Math.max(1, Math.floor(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  public setMenuCameraStage(stage: 'menu' | 'briefing' | 'ready'): void {
    if (stage === 'menu') {
      this.menuCameraTargetX = 110;
    } else {
      // Smoothly pan right over the menu island matching menu.tscn anims/intro
      this.menuCameraTargetX = 370;
    }
  }

  public render(scene: SceneName, engine: GameEngine, timeSec: number, dtSec: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (cw === 0 || ch === 0) return;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = CLEAR_COLOR;
    ctx.fillRect(0, 0, cw, ch);

    if (scene === 'intro') {
      ctx.fillStyle = '#181425';
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
      return;
    }

    if (scene === 'menu' || scene === 'briefing' || scene === 'ready') {
      this.renderMenuBackdrop(timeSec, dtSec);
    } else if (scene === 'gameover') {
      this.renderGameOverBackdrop(timeSec);
    } else {
      this.renderGameWorld(engine, timeSec);
    }

    // Subtle vignette & retro grain overlay (faithful to blur.tscn + old_film.tscn without hurting legibility)
    this.renderPostAtmosphere(timeSec, scene === 'gameover');
    ctx.restore();
  }

  private computeZoom(cw: number, ch: number, forBackdrop = false): number {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssMin = Math.min(cw / dpr, ch / dpr);
    // Keep ~10-14 hexes across on 10" tablets & phones, crisp 4x on desktop (matching zoom 0.25 in game.tscn!)
    let cssScale: number;
    if (forBackdrop) {
      cssScale = Math.max(2.5, Math.min(4.5, cssMin / 165));
    } else {
      cssScale = Math.max(3.0, Math.min(4.8, cssMin / 118));
    }
    return Math.max(2, Math.round(cssScale * dpr));
  }

  private renderMenuBackdrop(timeSec: number, dtSec: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const zoom = this.computeZoom(cw, ch, true);

    const lerp = 1 - Math.exp(-3.2 * Math.min(dtSec, 0.1));
    this.menuCameraX += (this.menuCameraTargetX - this.menuCameraX) * lerp;
    const camY = 92 + Math.sin(timeSec * 0.6) * 2.5;

    ctx.save();
    ctx.translate(Math.round(cw * 0.5), Math.round(ch * 0.5));
    ctx.scale(zoom, zoom);
    ctx.translate(-Math.round(this.menuCameraX), -Math.round(camY));

    this.drawTileList(this.menuTiles);

    // Decorative animated entities from menu.tscn (shrooms, penguin, snake)
    const bob = Math.floor(timeSec * 3.5) % 2 === 0 ? 0 : 1;
    this.drawUnitSprite(50, 62 + bob, 3, 5, false, 1); // red shroom
    this.drawUnitSprite(120, 102 + bob, 1, 4, false, 1); // brown shroom
    this.drawUnitSprite(130, 62 + bob, 6, 4, false, 1); // penguin
    this.drawUnitSprite(-10, 90 + bob, 2, 5, true, 1); // snake

    ctx.restore();
  }

  private renderGameOverBackdrop(timeSec: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const zoom = this.computeZoom(cw, ch, true);

    ctx.save();
    ctx.translate(Math.round(cw * 0.5), Math.round(ch * 0.5));
    ctx.scale(zoom, zoom);
    ctx.translate(-90 - Math.round(Math.sin(timeSec * 0.35) * 8), -74);
    this.drawTileList(this.gameOverTiles);
    ctx.restore();

    // Soft darkening scrim so Game Over / Victory panels pop clearly
    ctx.fillStyle = 'rgba(20, 18, 34, 0.42)';
    ctx.fillRect(0, 0, cw, ch);
  }

  private renderGameWorld(engine: GameEngine, timeSec: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const zoom = this.computeZoom(cw, ch, false);

    // Screen shake on typo
    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTime > 0) {
      const mag = (engine.shakeTime / 0.22) * 3.5;
      shakeX = Math.sin(timeSec * 90) * mag;
      shakeY = Math.cos(timeSec * 110) * mag * 0.6;
    }

    ctx.save();
    ctx.translate(Math.round(cw * 0.5 + shakeX * zoom * 0.35), Math.round(ch * 0.5 + shakeY * zoom * 0.35));
    ctx.scale(zoom, zoom);
    ctx.translate(-Math.round(engine.cameraX), -Math.round(engine.cameraY));

    // 1. Hex terrain tiles (back-to-front y-sorted)
    this.drawTileList(engine.sortedTiles);

    // 1.5. Seamless city-to-city road paths tucked cleanly under city temples & gate arches
    this.drawRoadNetwork(engine);

    // 2. Subtle pulsing highlight halo on unvisited city triggers and locked gates
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5);
    for (const trig of engine.triggers) {
      if (trig.visited) continue;
      const p = hexToPixel(trig.x, trig.y);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.22 + pulse * 0.35).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x + 2.5, p.y + 2.5, TILE_W - 5, TILE_H - 7);
      ctx.restore();
    }
    for (const gate of engine.gates) {
      if (gate.unlocked) continue;
      const p = hexToPixel(gate.x, gate.y);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 242, 54, ${(0.35 + pulse * 0.5).toFixed(2)})`;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(p.x + 2.5, p.y + 1.5, TILE_W - 5, TILE_H - 5);
      ctx.restore();
    }

    // 3. Y-sorted entities (shrooms, snakes, player)
    const drawables: Array<{ sortY: number; draw: () => void }> = [];

    for (const shroom of engine.shroomsList) {
      if (shroom.removed) continue;
      const p = hexToPixel(shroom.x, shroom.y);
      drawables.push({
        sortY: p.y,
        draw: () => this.drawWorldEntity(shroom, p.x, p.y),
      });
    }

    for (const snake of engine.snakes) {
      if (snake.removed) continue;
      const endP = hexToPixel(snake.x, snake.y);
      let drawX = endP.x;
      let drawY = endP.y;
      if (
        snake.moveFromX !== undefined &&
        snake.moveFromY !== undefined &&
        snake.moveProgress !== undefined &&
        snake.moveProgress < 1
      ) {
        const t = snake.moveProgress;
        drawX = snake.moveFromX + (endP.x - snake.moveFromX) * t;
        drawY = snake.moveFromY + (endP.y - snake.moveFromY) * t - Math.sin(t * Math.PI) * 3;
      }
      drawables.push({
        sortY: drawY,
        draw: () => this.drawWorldEntity(snake, drawX, drawY),
      });
    }

    // Player entity
    const playerPx = engine.getPlayerRenderPixel();
    drawables.push({
      sortY: playerPx.y + 0.5,
      draw: () => this.drawPlayer(engine, timeSec),
    });

    drawables.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawables) {
      item.draw();
    }

    // 4. Floating keycap letters around the player (hidden during hop, war room, word search, or forest run)
    if (!engine.moveAnim && !engine.atWar && !engine.atWordSearch && !engine.atForestRun && engine.gameIsRunning) {
      const basePx = hexToPixel(engine.player.x, engine.player.y);
      const roadDirs = new Set(engine.roadBranches.map((b) => b.direction));
      for (const slot of engine.letters) {
        if (!slot.visible) continue;
        if (roadDirs.has(slot.direction)) continue;
        this.drawLetterSelector(basePx.x + slot.offsetX, basePx.y + slot.offsetY, slot);
      }
      this.drawRoadWordSteps(engine, timeSec);
    }

    // 4.5. Fading trailing letters when flipping road directions
    if (engine.fadingRoadLetters.length > 0) {
      this.drawFadingRoadLetters(engine);
    }

    // 5. Micro-feedback popups (+1000, MISS, SHROOM, MODE UP)
    for (const popup of engine.popups) {
      const t = popup.elapsed / popup.duration;
      const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      const py = popup.y - t * 14;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '8px "04B_03", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(popup.text, Math.round(popup.x) + 1, Math.round(py) + 1);
      ctx.fillStyle = popup.color;
      ctx.fillText(popup.text, Math.round(popup.x), Math.round(py));
      ctx.restore();
    }

    ctx.restore();

    // 6. Screen-space offscreen city compass markers (helps tremendously on tablets & phones!)
    if (!engine.atWar && !engine.atWordSearch && !engine.atForestRun && engine.gameIsRunning) {
      this.renderOffscreenCityArrows(engine, zoom, timeSec);
    }
  }

  private drawRoadNetwork(engine: GameEngine): void {
    const edges = engine.roadNetwork.edges;
    if (edges.length === 0) return;
    const ctx = this.ctx;
    const hexImg = this.assets.hexes;

    const center = (x: number, y: number) => {
      const p = hexToPixel(x, y);
      return { x: p.x + 10, y: p.y + 8.5 };
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Warm tan dirt roadbed so paths read cleanly across grass, dunes, and woods
    ctx.strokeStyle = '#d09e68';
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    for (const edge of edges) {
      const a = center(edge.from.x, edge.from.y);
      const b = center(edge.to.x, edge.to.y);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    // 2. Crisp dark-slate road line matching the original tileset's road art
    ctx.strokeStyle = '#1b1a2e';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (const edge of edges) {
      const a = center(edge.from.x, edge.from.y);
      const b = center(edge.to.x, edge.to.y);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    ctx.restore();

    // Re-stamp city temples, start platform, and gate arches over the road endpoints
    for (const tile of engine.sortedTiles) {
      if (tile.tileId === TILE_GATE_LOCKED || tile.tileId === TILE_GATE_OPEN) {
        const p = hexToPixel(tile.x, tile.y);
        this.drawGateHex(p.x, p.y, tile.tileId === TILE_GATE_OPEN);
      } else if (TILE_TRIGGER.includes(tile.tileId) || tile.tileId === TILE_TRIGGER_EMPTY) {
        const region = TILESET_REGIONS[tile.tileId];
        if (region) {
          const p = hexToPixel(tile.x, tile.y);
          ctx.drawImage(hexImg, region.x, region.y, region.w, region.h, p.x, p.y, TILE_W, TILE_H);
        }
      }
    }
  }

  private drawTileList(tiles: readonly DecodedTile[]): void {
    const ctx = this.ctx;
    const hexImg = this.assets.hexes;
    const groundRegion = TILESET_REGIONS[3];
    for (const tile of tiles) {
      const p = hexToPixel(tile.x, tile.y);
      if (tile.tileId === TILE_BARRIER) {
        if (groundRegion) {
          ctx.drawImage(hexImg, groundRegion.x, groundRegion.y, groundRegion.w, groundRegion.h, p.x, p.y, TILE_W, TILE_H);
        }
        this.drawBarrierHex(p.x, p.y);
        continue;
      }
      if (tile.tileId === TILE_GATE_LOCKED || tile.tileId === TILE_GATE_OPEN) {
        if (groundRegion) {
          ctx.drawImage(hexImg, groundRegion.x, groundRegion.y, groundRegion.w, groundRegion.h, p.x, p.y, TILE_W, TILE_H);
        }
        this.drawGateHex(p.x, p.y, tile.tileId === TILE_GATE_OPEN);
        continue;
      }
      if (tile.tileId === TILE_ROAD_AUTO) {
        if (groundRegion) {
          ctx.drawImage(hexImg, groundRegion.x, groundRegion.y, groundRegion.w, groundRegion.h, p.x, p.y, TILE_W, TILE_H);
        }
        continue;
      }
      const region = TILESET_REGIONS[tile.tileId];
      if (!region) continue;
      ctx.drawImage(hexImg, region.x, region.y, region.w, region.h, p.x, p.y, TILE_W, TILE_H);
    }
  }

  private drawBarrierHex(x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    // Solid dark fortified stone wall block with battlements
    ctx.fillStyle = '#222034';
    ctx.fillRect(x + 2, y + 3, 16, 13);
    ctx.fillStyle = '#454259';
    ctx.fillRect(x + 3, y + 4, 14, 10);
    // Battlement notches on top edge
    ctx.fillStyle = '#696580';
    ctx.fillRect(x + 2, y + 1, 4, 4);
    ctx.fillRect(x + 8, y + 1, 4, 4);
    ctx.fillRect(x + 14, y + 1, 4, 4);
    // Subtle brick courses
    ctx.fillStyle = '#2c293f';
    ctx.fillRect(x + 3, y + 8, 14, 1);
    ctx.fillRect(x + 7, y + 5, 1, 3);
    ctx.fillRect(x + 12, y + 5, 1, 3);
    ctx.fillRect(x + 5, y + 9, 1, 4);
    ctx.fillRect(x + 10, y + 9, 1, 4);
    ctx.fillRect(x + 14, y + 9, 1, 4);
    // Highlight bevel
    ctx.fillStyle = '#8b86a3';
    ctx.fillRect(x + 2, y + 1, 4, 1);
    ctx.fillRect(x + 8, y + 1, 4, 1);
    ctx.fillRect(x + 14, y + 1, 4, 1);
    ctx.restore();
  }

  private drawGateHex(x: number, y: number, unlocked: boolean): void {
    const ctx = this.ctx;
    ctx.save();
    // Stone gate pillars left & right + lintel
    ctx.fillStyle = '#222034';
    ctx.fillRect(x + 1, y + 2, 5, 14);
    ctx.fillRect(x + 14, y + 2, 5, 14);
    ctx.fillRect(x + 1, y + 1, 18, 4);
    ctx.fillStyle = '#696580';
    ctx.fillRect(x + 2, y + 3, 3, 12);
    ctx.fillRect(x + 15, y + 3, 3, 12);
    ctx.fillRect(x + 2, y + 2, 16, 2);

    if (!unlocked) {
      // Closed iron portcullis bars + glowing gold padlock
      ctx.fillStyle = '#1b1a24';
      ctx.fillRect(x + 5, y + 4, 10, 11);
      ctx.fillStyle = '#8c8a9e';
      ctx.fillRect(x + 6, y + 4, 1, 11);
      ctx.fillRect(x + 9, y + 4, 1, 11);
      ctx.fillRect(x + 12, y + 4, 1, 11);
      ctx.fillRect(x + 5, y + 8, 10, 1);
      // Gold padlock center
      ctx.fillStyle = '#fbf236';
      ctx.fillRect(x + 7, y + 7, 6, 5);
      ctx.fillStyle = '#df7126';
      ctx.fillRect(x + 9, y + 9, 2, 2);
      ctx.fillStyle = '#fbf236';
      ctx.fillRect(x + 8, y + 5, 4, 2);
      ctx.fillStyle = '#1b1a24';
      ctx.fillRect(x + 9, y + 6, 2, 1);
    } else {
      // Open golden threshold glow
      ctx.fillStyle = 'rgba(153, 229, 80, 0.35)';
      ctx.fillRect(x + 5, y + 5, 10, 10);
      ctx.fillStyle = '#99e550';
      ctx.fillRect(x + 6, y + 14, 8, 1);
    }
    ctx.restore();
  }

  private drawWorldEntity(ent: WorldEntity, px: number, py: number): void {
    const bob = ent.animPhase >= 0.2 && ent.animPhase < 0.4 ? 1 : 0;
    let spriteOffsetY = -4 + bob;
    let opacity = 1;

    if (ent.dying) {
      const t = Math.min(1, ent.dieElapsed / DIE_ANIM_DURATION_SEC);
      spriteOffsetY = -4 - t * 20;
      opacity = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
    }

    this.drawUnitSprite(
      Math.round(px + 2),
      Math.round(py + spriteOffsetY),
      ent.frame,
      ent.dying ? -1 : ent.shadowFrame,
      ent.flipH,
      Math.max(0, opacity),
      Math.round(px + 2),
      Math.round(py - 4),
    );
  }

  public getUnitsImage(): HTMLImageElement {
    return this.assets.units;
  }

  private drawPlayer(engine: GameEngine, timeSec: number): void {
    const ent = engine.player;
    const basePx = hexToPixel(ent.x, ent.y);
    const colorFilter =
      PLAYER_COLOR_FILTERS[engine.playerColorTier % PLAYER_COLOR_FILTERS.length];

    if (!engine.moveAnim) {
      const bob = ent.animPhase >= 0.2 && ent.animPhase < 0.4 ? 1 : 0;
      const sx = Math.round(basePx.x + 2);
      const sy = Math.round(basePx.y - 4 + bob);
      this.drawUnitSprite(
        sx,
        sy,
        ent.frame,
        ent.shadowFrame,
        ent.flipH,
        1,
        Math.round(basePx.x + 2),
        Math.round(basePx.y - 4),
        colorFilter,
      );
      if (engine.crownTier > 0) {
        drawPixelCrown(this.ctx, sx + UNIT_W / 2, sy + 2, engine.crownTier, 0.72, timeSec);
      }
      return;
    }

    // Hop arc animation matching entity.tscn move_a/d/q/e/z/c
    const anim = engine.moveAnim;
    const t = Math.min(1, anim.elapsed / anim.duration);
    const curPx = engine.getPlayerRenderPixel();
    const arcLift = Math.sin(t * Math.PI) * 6.5;
    const sx = Math.round(curPx.x + 2);
    const sy = Math.round(curPx.y - 4 - arcLift);

    this.drawUnitSprite(
      sx,
      sy,
      ent.frame,
      ent.shadowFrame,
      ent.flipH,
      1,
      Math.round(curPx.x + 2),
      Math.round(curPx.y - 4),
      colorFilter,
    );
    if (engine.crownTier > 0) {
      drawPixelCrown(this.ctx, sx + UNIT_W / 2, sy + 2, engine.crownTier, 0.72, timeSec);
    }
  }

  private drawUnitSprite(
    sx: number,
    sy: number,
    frame: number,
    shadowFrame: number,
    flipH: boolean,
    opacity: number,
    shadowX = sx,
    shadowY = sy,
    spriteFilter = 'none',
  ): void {
    const ctx = this.ctx;
    const img = this.assets.units;

    ctx.save();
    ctx.globalAlpha = opacity;

    // Draw ground shadow first (from units.png 4x4 grid of 16x16 sprites)
    if (shadowFrame >= 0) {
      const shCol = shadowFrame % 4;
      const shRow = Math.floor(shadowFrame / 4);
      ctx.drawImage(
        img,
        shCol * UNIT_W,
        shRow * UNIT_H,
        UNIT_W,
        UNIT_H,
        shadowX,
        shadowY,
        UNIT_W,
        UNIT_H,
      );
    }

    const col = frame % 4;
    const row = Math.floor(frame / 4);
    if (spriteFilter !== 'none') {
      ctx.filter = spriteFilter;
    }
    if (flipH) {
      ctx.translate(sx + UNIT_W, sy);
      ctx.scale(-1, 1);
      ctx.drawImage(img, col * UNIT_W, row * UNIT_H, UNIT_W, UNIT_H, 0, 0, UNIT_W, UNIT_H);
    } else {
      ctx.drawImage(img, col * UNIT_W, row * UNIT_H, UNIT_W, UNIT_H, sx, sy, UNIT_W, UNIT_H);
    }

    ctx.restore();
  }

  /**
   * Renders a high-contrast uppercase glyph and draws a crisp diagonal slash through '0'
   * so zero is unmistakably distinguishable from 'O' at every screen size.
   */
  private drawGlyph(
    ctx: CanvasRenderingContext2D,
    rawChar: string,
    cx: number,
    cy: number,
    fontSize: number,
    color: string,
    bold = false,
  ): void {
    const ch = rawChar.toUpperCase();
    ctx.font = `${bold ? 'bold ' : ''}${fontSize}px "04B_03", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(ch, cx, cy);

    if (ch === '0') {
      const rx = fontSize * 0.24;
      const ry = fontSize * 0.28;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.05, fontSize * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy + ry - 0.5);
      ctx.lineTo(cx + rx, cy - ry - 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawRoadWordSteps(engine: GameEngine, timeSec: number): void {
    const ctx = this.ctx;
    const pulse = Math.sin(timeSec * 6) * 0.8;

    for (const branch of engine.roadBranches) {
      const limit = branch.expanded ? branch.steps.length : branch.stepIndex + 1;
      for (let i = branch.stepIndex; i < limit; i++) {
        const step = branch.steps[i];
        if (!step) continue;
        const p = hexToPixel(step.x, step.y);
        const cx = Math.round(p.x + 10 + step.offsetX);
        const isNext = i === branch.stepIndex;
        const cy = Math.round(p.y + 8 + step.offsetY + (isNext ? pulse : 0));

        ctx.save();
        // Enlarged high-contrast keycap badge sitting directly on the road hex
        const bw = isNext ? (branch.expanded ? 16 : 15) : 14;
        const bh = isNext ? (branch.expanded ? 16 : 15) : 14;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        ctx.fillRect(cx - bw / 2 + 1, cy - bh / 2 + 1, bw, bh);

        if (isNext && branch.expanded) {
          ctx.fillStyle = '#0e1e2e';
          ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
          ctx.strokeStyle = '#5fcde4';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
        } else if (isNext && !branch.expanded) {
          // Collapsed "other direction" first letter (typeable to flip!)
          ctx.fillStyle = '#2c1f35';
          ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
          ctx.strokeStyle = '#e8a86b';
          ctx.lineWidth = 1.25;
          ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
        } else {
          // Upcoming word step along the road
          ctx.fillStyle = '#1e180c';
          ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
          ctx.strokeStyle = '#fbf236';
          ctx.lineWidth = 1.15;
          ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
        }

        const fontSize = isNext ? (branch.expanded ? 11 : 10) : 9.5;
        const color = isNext
          ? branch.expanded
            ? '#ffffff'
            : '#ffe6bd'
          : '#fff7a6';
        this.drawGlyph(ctx, step.char, cx, cy + 0.5, fontSize, color, true);
        ctx.restore();
      }
    }
  }

  private drawFadingRoadLetters(engine: GameEngine): void {
    const ctx = this.ctx;
    for (const fl of engine.fadingRoadLetters) {
      const t = Math.min(1, fl.elapsed / fl.duration);
      const alpha = Math.max(0, 1 - t);
      const p = hexToPixel(fl.x, fl.y);
      const cx = Math.round(p.x + 10 + fl.offsetX);
      const cy = Math.round(p.y + 8 + fl.offsetY - t * 6);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#1e180c';
      ctx.fillRect(cx - 7, cy - 7, 14, 14);
      ctx.strokeStyle = '#fbf236';
      ctx.lineWidth = 1.15;
      ctx.strokeRect(cx - 7, cy - 7, 14, 14);
      this.drawGlyph(ctx, fl.char, cx, cy + 0.5, 9.5, '#fff7a6', true);
      ctx.restore();
    }
  }

  private drawLetterSelector(px: number, py: number, slot: LetterSlot): void {
    const ctx = this.ctx;
    const sel = this.assets.selectors;

    // Matching letter.tscn animation: bounces vertically between y=-2 and y=0
    const phase = slot.animPhase;
    let bounceY = -2;
    if (phase < 0.2) {
      bounceY = -2 + (phase / 0.2) * 2;
    } else if (phase < 0.3) {
      bounceY = 0 - ((phase - 0.2) / 0.1) * 2;
    }

    const drawX = Math.round(px);
    const drawY = Math.round(py);

    // Shadow keycap base (selectors.png left half: 0, 0, 20, 22)
    ctx.drawImage(sel, 0, 0, 20, 22, drawX, drawY, 20, 22);

    // White keycap top (selectors.png right half: 20, 0, 20, 22)
    const capY = Math.round(drawY + bounceY);
    ctx.drawImage(sel, 20, 0, 20, 22, drawX, capY, 20, 22);

    // Crisp bold uppercase character centered inside keycap (with slashed zero)
    ctx.save();
    this.drawGlyph(ctx, slot.letter, drawX + 10, capY + 10, 11, '#181425', true);
    ctx.restore();
  }

  private renderOffscreenCityArrows(engine: GameEngine, zoom: number, timeSec: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pad = 26 * dpr;

    const cityColors: Record<number, string> = {
      21: '#5fcde4', // blue city
      22: '#fbf236', // gold city
      23: '#99e550', // green city
    };

    const pulse = 1 + Math.sin(timeSec * 6) * 0.12;

    for (const trig of engine.triggers) {
      if (trig.visited) continue;
      const worldP = hexToPixel(trig.x, trig.y);
      const sx = cw * 0.5 + (worldP.x + 10 - engine.cameraX) * zoom;
      const sy = ch * 0.5 + (worldP.y + 10 - engine.cameraY) * zoom;

      // Only draw edge arrow if city is outside the visible canvas bounds
      if (sx >= pad && sx <= cw - pad && sy >= pad && sy <= ch - pad) {
        continue;
      }

      const dx = sx - cw * 0.5;
      const dy = sy - ch * 0.5;
      const angle = Math.atan2(dy, dx);

      const maxX = cw * 0.5 - pad;
      const maxY = ch * 0.5 - pad;
      const scale = Math.min(
        Math.abs(dx) > 0.001 ? maxX / Math.abs(dx) : Infinity,
        Math.abs(dy) > 0.001 ? maxY / Math.abs(dy) : Infinity,
      );
      const ax = cw * 0.5 + dx * scale;
      const ay = ch * 0.5 + dy * scale;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.scale(pulse, pulse);

      const sz = 9 * dpr;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.75, -sz * 0.65);
      ctx.lineTo(-sz * 0.4, 0);
      ctx.lineTo(-sz * 0.75, sz * 0.65);
      ctx.closePath();

      ctx.fillStyle = cityColors[trig.tileId] ?? '#fbf236';
      ctx.strokeStyle = '#181425';
      ctx.lineWidth = 2 * dpr;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderPostAtmosphere(timeSec: number, strongVignette: boolean): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    // Radial edge vignette matching vidgete.png / tilt-shift feel
    const grad = ctx.createRadialGradient(
      cw * 0.5,
      ch * 0.5,
      Math.min(cw, ch) * (strongVignette ? 0.28 : 0.38),
      cw * 0.5,
      ch * 0.5,
      Math.max(cw, ch) * 0.72,
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, strongVignette ? 'rgba(15, 13, 28, 0.58)' : 'rgba(15, 13, 28, 0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);

    // Subtle animated film grain at 12fps matching old_film.tscn
    if (this.retroGrain && this.assets.filmgrain.complete) {
      const tick = Math.floor(timeSec * 12);
      if (tick !== this.grainTick) {
        this.grainTick = tick;
      }
      const ox = -((this.grainTick * 73) % 256);
      const oy = -((this.grainTick * 41) % 256);
      ctx.save();
      ctx.globalAlpha = 0.055;
      ctx.globalCompositeOperation = 'screen';
      const tileSize = 512;
      for (let x = ox; x < cw; x += tileSize) {
        for (let y = oy; y < ch; y += tileSize) {
          ctx.drawImage(this.assets.filmgrain, x, y);
        }
      }
      ctx.restore();
    }
  }
}
