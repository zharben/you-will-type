import {
  PLAYER_COLOR_FILTERS,
  UNIT_H,
  UNIT_W,
} from './constants';
import { drawPixelCrown } from './crownRenderer';
import {
  FOREST_GROUND_Y,
  FOREST_H,
  FOREST_PLAYER_X,
  FOREST_W,
} from './forestRun';
import type { ForestFlamingLetter, ForestRunState } from './types';

function wrapOffset(offset: number, span: number): number {
  return ((offset % span) + span) % span;
}

/**
 * Renders the side-scrolling pixel-art forest mini-game scene onto `canvas`.
 */
export function renderForestRunScene(
  canvas: HTMLCanvasElement,
  unitsImg: HTMLImageElement | null,
  state: ForestRunState,
  playerColorTier: number,
  timeSec: number,
  crownTier = 0,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (canvas.width !== FOREST_W || canvas.height !== FOREST_H) {
    canvas.width = FOREST_W;
    canvas.height = FOREST_H;
  }

  ctx.imageSmoothingEnabled = false;

  // 1. Twilight forest sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, FOREST_GROUND_Y);
  sky.addColorStop(0, '#14262e');
  sky.addColorStop(0.55, '#204542');
  sky.addColorStop(1, '#31644b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, FOREST_W, FOREST_GROUND_Y);

  // Soft moon glow in upper right
  ctx.fillStyle = 'rgba(251, 242, 166, 0.14)';
  ctx.beginPath();
  ctx.arc(388, 48, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbf2b8';
  ctx.beginPath();
  ctx.arc(388, 48, 16, 0, Math.PI * 2);
  ctx.fill();

  // Gentle fireflies drifting across the forest
  for (let i = 0; i < 12; i++) {
    const fx = wrapOffset(i * 53 - state.scrollX * 0.25 + Math.sin(timeSec * 1.4 + i) * 14, FOREST_W);
    const fy = 40 + (i * 29) % 108 + Math.cos(timeSec * 1.8 + i * 2) * 5;
    const alpha = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 3.5 + i * 1.7));
    ctx.fillStyle = `rgba(218, 255, 132, ${alpha.toFixed(2)})`;
    ctx.fillRect(Math.round(fx), Math.round(fy), 2, 2);
  }

  // 2. Far parallax pine silhouettes
  const farSpan = 96;
  const farShift = wrapOffset(state.scrollX * 0.2, farSpan);
  ctx.fillStyle = '#1b3a34';
  for (let x = -farSpan; x <= FOREST_W + farSpan; x += farSpan) {
    const bx = Math.round(x - farShift);
    ctx.fillRect(bx + 18, 108, 10, 68);
    ctx.beginPath();
    ctx.moveTo(bx + 23, 52);
    ctx.lineTo(bx + 2, 118);
    ctx.lineTo(bx + 44, 118);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx + 23, 38);
    ctx.lineTo(bx + 8, 88);
    ctx.lineTo(bx + 38, 88);
    ctx.closePath();
    ctx.fill();

    ctx.fillRect(bx + 66, 116, 8, 60);
    ctx.beginPath();
    ctx.moveTo(bx + 70, 72);
    ctx.lineTo(bx + 50, 126);
    ctx.lineTo(bx + 90, 126);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Midground lush forest trunks and leafy canopies
  const midSpan = 120;
  const midShift = wrapOffset(state.scrollX * 0.55, midSpan);
  for (let x = -midSpan; x <= FOREST_W + midSpan; x += midSpan) {
    const bx = Math.round(x - midShift);
    // Trunk
    ctx.fillStyle = '#3b2820';
    ctx.fillRect(bx + 28, 64, 18, FOREST_GROUND_Y - 64);
    ctx.fillStyle = '#52382c';
    ctx.fillRect(bx + 31, 64, 5, FOREST_GROUND_Y - 64);
    // Canopy layers
    ctx.fillStyle = '#265c36';
    ctx.fillRect(bx + 2, 26, 70, 42);
    ctx.fillStyle = '#387e42';
    ctx.fillRect(bx + 8, 14, 56, 36);
    ctx.fillStyle = '#55a24d';
    ctx.fillRect(bx + 14, 18, 28, 12);

    // Secondary bush
    ctx.fillStyle = '#2a6637';
    ctx.fillRect(bx + 78, FOREST_GROUND_Y - 22, 34, 22);
    ctx.fillStyle = '#3d8a45';
    ctx.fillRect(bx + 82, FOREST_GROUND_Y - 26, 26, 12);
    // Tiny forest berries / highlights
    ctx.fillStyle = '#df7126';
    ctx.fillRect(bx + 88, FOREST_GROUND_Y - 14, 3, 3);
    ctx.fillRect(bx + 101, FOREST_GROUND_Y - 19, 3, 3);
  }

  // 4. Scrolling forest floor
  ctx.fillStyle = '#4e3322';
  ctx.fillRect(0, FOREST_GROUND_Y, FOREST_W, FOREST_H - FOREST_GROUND_Y);
  ctx.fillStyle = '#3d7d3a';
  ctx.fillRect(0, FOREST_GROUND_Y, FOREST_W, 8);
  ctx.fillStyle = '#6abe30';
  ctx.fillRect(0, FOREST_GROUND_Y, FOREST_W, 3);

  const gSpan = 32;
  const gShift = wrapOffset(state.scrollX, gSpan);
  for (let x = -gSpan; x <= FOREST_W + gSpan; x += gSpan) {
    const gx = Math.round(x - gShift);
    ctx.fillStyle = '#7ad43f';
    ctx.fillRect(gx + 4, FOREST_GROUND_Y - 3, 3, 3);
    ctx.fillRect(gx + 9, FOREST_GROUND_Y - 2, 2, 2);
    ctx.fillStyle = '#382216';
    ctx.fillRect(gx + 14, FOREST_GROUND_Y + 14, 8, 4);
    ctx.fillStyle = '#6a4832';
    ctx.fillRect(gx + 2, FOREST_GROUND_Y + 24, 6, 3);
  }

  // 5. Flaming letters rushing from the right (hide puffed letters instantly)
  for (const letter of state.letters) {
    if (letter.state === 'puffed') continue;
    drawFlamingLetter(ctx, letter);
  }

  // 5.5. Back half of smoke puffs behind the leaping player
  for (let i = 0; i < state.smokeParticles.length; i += 2) {
    drawSmokeParticle(ctx, state.smokeParticles[i]);
  }

  // 6. Player character (running + forward leap through the smoke!)
  const leapArc =
    state.playerJumpProgress > 0
      ? Math.sin(state.playerJumpProgress * Math.PI)
      : 0;
  const leapForward = leapArc * 28;
  const leapLift = leapArc * 22;
  const runBob = state.playerJumpProgress > 0 ? 0 : Math.sin(state.playerRunPhase * Math.PI * 2) * 3;
  const px = FOREST_PLAYER_X + leapForward;
  const py = FOREST_GROUND_Y - 38 - leapLift + runBob;

  // Motion speed lines while leaping through the smoke
  if (state.playerJumpProgress > 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(Math.round(px - 18), Math.round(py + 12), 14, 2);
    ctx.fillRect(Math.round(px - 24), Math.round(py + 22), 18, 2);
    ctx.fillRect(Math.round(px - 12), Math.round(py + 30), 10, 2);
  }

  // Ground shadow follows the forward leap
  const shadowScale = Math.max(0.65, 1 - leapLift / 80);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(px + 20, FOREST_GROUND_Y + 2, 16 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const filter = PLAYER_COLOR_FILTERS[playerColorTier % PLAYER_COLOR_FILTERS.length];
  ctx.save();
  if (filter !== 'none') {
    ctx.filter = filter;
  }
  if (unitsImg) {
    // Frame 8 (row 2, col 0) is the side-facing hop/run pose from units.png
    const frame = state.playerJumpProgress > 0 ? 7 : 8;
    const col = frame % 4;
    const row = Math.floor(frame / 4);
    ctx.drawImage(
      unitsImg,
      col * UNIT_W,
      row * UNIT_H,
      UNIT_W,
      UNIT_H,
      Math.round(px),
      Math.round(py),
      40,
      40,
    );
  } else {
    ctx.fillStyle = '#5fcde4';
    ctx.fillRect(Math.round(px + 8), Math.round(py + 6), 24, 30);
  }
  ctx.restore();

  // Draw earned crown perched above the runner's head
  if (crownTier > 0) {
    drawPixelCrown(ctx, px + 20, py + 4, crownTier, 1.55, timeSec);
  }

  // 6.5. Front half of smoke puffs billowing around the player as they leap through!
  for (let i = 1; i < state.smokeParticles.length; i += 2) {
    drawSmokeParticle(ctx, state.smokeParticles[i]);
  }

  // 7. Damage flash when burned by a flaming letter
  if (state.hitFlashTimer > 0) {
    const a = Math.min(0.45, state.hitFlashTimer * 0.9);
    ctx.fillStyle = `rgba(217, 57, 74, ${a.toFixed(2)})`;
    ctx.fillRect(0, 0, FOREST_W, FOREST_H);
  }
}

function drawSmokeParticle(
  ctx: CanvasRenderingContext2D,
  p: { x: number; y: number; radius: number; life: number; maxLife: number; color: string },
): void {
  const t = Math.min(1, p.life / p.maxLife);
  const alpha = Math.max(0, 1 - t * t);
  ctx.save();
  ctx.globalAlpha = alpha * 0.9;
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.arc(Math.round(p.x), Math.round(p.y), Math.max(1, p.radius), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlamingLetter(ctx: CanvasRenderingContext2D, letter: ForestFlamingLetter): void {
  const x = Math.round(letter.x);
  const baseY = FOREST_GROUND_Y + 2;
  const f1 = Math.sin(letter.flamePhase) * 4;
  const f2 = Math.cos(letter.flamePhase * 1.4) * 5;
  const alpha = letter.state === 'hit' ? 0.35 : 1;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground scorch glow
  ctx.fillStyle = 'rgba(255, 115, 24, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x, baseY, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer red flame silhouette
  ctx.fillStyle = '#d9372a';
  ctx.beginPath();
  ctx.moveTo(x - 16, baseY);
  ctx.lineTo(x - 18, baseY - 22 + f1);
  ctx.lineTo(x - 9, baseY - 38 - f2);
  ctx.lineTo(x, baseY - 50 + f1);
  ctx.lineTo(x + 10, baseY - 36 + f2);
  ctx.lineTo(x + 18, baseY - 22 - f1);
  ctx.lineTo(x + 16, baseY);
  ctx.closePath();
  ctx.fill();

  // Mid orange flame
  ctx.fillStyle = '#f57f17';
  ctx.beginPath();
  ctx.moveTo(x - 12, baseY);
  ctx.lineTo(x - 12, baseY - 20 - f1 * 0.6);
  ctx.lineTo(x, baseY - 40 + f2 * 0.7);
  ctx.lineTo(x + 12, baseY - 20 + f1 * 0.6);
  ctx.lineTo(x + 12, baseY);
  ctx.closePath();
  ctx.fill();

  // Inner yellow core
  ctx.fillStyle = '#fff176';
  ctx.fillRect(x - 7, baseY - 14, 14, 12);

  // High-contrast enlarged letter badge right inside the flame so the glyph is unmistakable
  ctx.fillStyle = '#120d16';
  ctx.fillRect(x - 13, baseY - 35, 26, 26);
  ctx.strokeStyle = '#fbf236';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(x - 13, baseY - 35, 26, 26);

  ctx.font = 'bold 19px "04B_03", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000000';
  ctx.fillText(letter.char, x + 1, baseY - 21);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(letter.char, x, baseY - 22);

  ctx.restore();
}
