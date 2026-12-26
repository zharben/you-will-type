export function getCrownName(crownTier: number): string {
  if (crownTier <= 0) return '';
  if (crownTier === 1) return 'GOLD CIRCLET';
  if (crownTier === 2) return 'JEWELED CROWN';
  if (crownTier === 3) return 'ROYAL CROWN';
  if (crownTier === 4) return 'IMPERIAL CROWN';
  const roman = ['V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const suffix = roman[crownTier - 5] ?? String(crownTier);
  return `SOVEREIGN CROWN ${suffix}`;
}

/**
 * Draws a progressively larger, more elaborate pixel-art crown centered above a character's head.
 * - tier 0: no crown
 * - tier 1 (3 snakes): small 3-point gold circlet
 * - tier 2 (6 snakes): larger jeweled gold crown (ruby + cyan gems)
 * - tier 3 (9 snakes): grand 5-point royal crown with crimson velvet cap & pearl tips
 * - tier 4+ (12+ snakes): imperial sovereign crown with orb finial & animated sparkles
 */
export function drawPixelCrown(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  headTopY: number,
  crownTier: number,
  scale = 1,
  timeSec = 0,
): void {
  if (crownTier <= 0) return;

  const visualTier = Math.min(crownTier, 4);
  const bonusScale = crownTier > 4 ? Math.min(0.28, (crownTier - 4) * 0.08) : 0;
  const s = scale * (1 + bonusScale);

  ctx.save();
  ctx.translate(Math.round(centerX), Math.round(headTopY));
  ctx.scale(s, s);

  if (visualTier === 1) {
    // Small classic 3-point gold crown
    ctx.fillStyle = '#22140c';
    ctx.fillRect(-5, -4, 10, 4);
    ctx.fillStyle = '#df7126';
    ctx.fillRect(-4, -2, 8, 2);
    ctx.fillStyle = '#fbf236';
    ctx.fillRect(-4, -3, 8, 1);
    // 3 peaks
    ctx.fillRect(-4, -5, 2, 2);
    ctx.fillRect(-1, -6, 2, 3);
    ctx.fillRect(2, -5, 2, 2);
    // Bright highlight tip
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-1, -6, 1, 1);
  } else if (visualTier === 2) {
    // Wider taller jeweled crown
    ctx.fillStyle = '#22140c';
    ctx.fillRect(-7, -5, 14, 5);
    ctx.fillStyle = '#df7126';
    ctx.fillRect(-6, -2, 12, 2);
    ctx.fillStyle = '#fbf236';
    ctx.fillRect(-6, -4, 12, 2);
    // 3 tall ornate peaks
    ctx.fillRect(-6, -7, 3, 3);
    ctx.fillRect(-1.5, -9, 3, 5);
    ctx.fillRect(3, -7, 3, 3);
    // Pearls / tips
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-5, -7, 1, 1);
    ctx.fillRect(0, -9, 1, 1);
    ctx.fillRect(4, -7, 1, 1);
    // Ruby & sapphire gems on band
    ctx.fillStyle = '#d95763';
    ctx.fillRect(-1, -3, 2, 2);
    ctx.fillStyle = '#5fcde4';
    ctx.fillRect(-5, -3, 2, 1);
    ctx.fillRect(3, -3, 2, 1);
  } else if (visualTier === 3) {
    // Grand 5-point royal crown with crimson velvet cap
    // Velvet inner cap
    ctx.fillStyle = '#8f2035';
    ctx.fillRect(-6, -7, 12, 5);
    ctx.fillStyle = '#b52a45';
    ctx.fillRect(-4, -8, 8, 3);
    // Dark outline base
    ctx.fillStyle = '#22140c';
    ctx.fillRect(-8, -5, 16, 5);
    // Gold band & rim
    ctx.fillStyle = '#df7126';
    ctx.fillRect(-7, -2, 14, 2);
    ctx.fillStyle = '#fbf236';
    ctx.fillRect(-7, -4, 14, 2);
    // 5 peaks
    ctx.fillRect(-8, -8, 2, 4);
    ctx.fillRect(-4, -9, 2, 5);
    ctx.fillRect(-1, -11, 2, 7);
    ctx.fillRect(2, -9, 2, 5);
    ctx.fillRect(6, -8, 2, 4);
    // Pearl tips
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-8, -9, 2, 1);
    ctx.fillRect(-4, -10, 2, 1);
    ctx.fillRect(-1, -12, 2, 1);
    ctx.fillRect(2, -10, 2, 1);
    ctx.fillRect(6, -9, 2, 1);
    // Jewels (emerald, ruby, cyan)
    ctx.fillStyle = '#d95763';
    ctx.fillRect(-1, -3, 2, 2);
    ctx.fillStyle = '#99e550';
    ctx.fillRect(-5, -3, 2, 2);
    ctx.fillStyle = '#5fcde4';
    ctx.fillRect(3, -3, 2, 2);
  } else {
    // Tier 4+: Imperial Sovereign Crown with velvet dome, orb finial & shimmering halo
    // Subtle pulsing golden halo behind crown
    const pulse = 0.28 + 0.18 * Math.sin(timeSec * 5);
    ctx.fillStyle = `rgba(251, 242, 54, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -7, 11, 0, Math.PI * 2);
    ctx.fill();

    // Tall royal crimson dome
    ctx.fillStyle = '#73162a';
    ctx.fillRect(-8, -9, 16, 7);
    ctx.fillStyle = '#a8223d';
    ctx.fillRect(-6, -11, 12, 5);
    ctx.fillStyle = '#d93855';
    ctx.fillRect(-3, -12, 6, 3);

    // Golden arch ribs over dome
    ctx.fillStyle = '#fbf236';
    ctx.fillRect(-1, -12, 2, 8);
    ctx.fillRect(-5, -10, 1, 6);
    ctx.fillRect(4, -10, 1, 6);

    // Orb & cross finial
    ctx.fillStyle = '#fbf236';
    ctx.fillRect(-2, -14, 4, 2);
    ctx.fillRect(-1, -17, 2, 4);
    ctx.fillRect(-3, -16, 6, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-1, -17, 1, 1);

    // Wide imperial gold band
    ctx.fillStyle = '#22140c';
    ctx.fillRect(-9, -5, 18, 5);
    ctx.fillStyle = '#df7126';
    ctx.fillRect(-8, -2, 16, 2);
    ctx.fillStyle = '#fbf236';
    ctx.fillRect(-8, -4, 16, 2);

    // 5 ornate flared peaks
    ctx.fillRect(-9, -9, 2, 5);
    ctx.fillRect(-5, -10, 2, 6);
    ctx.fillRect(-1, -11, 2, 7);
    ctx.fillRect(3, -10, 2, 6);
    ctx.fillRect(7, -9, 2, 5);

    // Rich jeweled band
    ctx.fillStyle = '#d95763';
    ctx.fillRect(-1, -3, 2, 2);
    ctx.fillStyle = '#5fcde4';
    ctx.fillRect(-6, -3, 2, 2);
    ctx.fillRect(4, -3, 2, 2);
    ctx.fillStyle = '#99e550';
    ctx.fillRect(-3, -3, 1, 2);
    ctx.fillRect(2, -3, 1, 2);

    // Animated sparkle dots twinkling around the crown
    const sp = Math.sin(timeSec * 7) > 0 ? 1 : 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-10 + sp, -12 - sp, 1.5, 1.5);
    ctx.fillRect(9 - sp, -11 + sp, 1.5, 1.5);
    ctx.fillRect(0, -19 + sp, 1.5, 1.5);
  }

  ctx.restore();
}
