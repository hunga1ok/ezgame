import type { ThemeTokens } from '@ezgame/core';
import { drawRoundedRect, type ParticleSystem } from '@ezgame/kit';
import { BLOCK_HEIGHT, WORLD_WIDTH, type StackBlock, type StackTowerState } from './state.js';

export const LOGICAL_HEIGHT = 700;
const BASE_Y = 575;

export function levelToY(level: number, cameraLevel: number): number {
  return BASE_Y - (level - cameraLevel) * BLOCK_HEIGHT;
}

export function renderStackTower(
  ctx: CanvasRenderingContext2D,
  state: StackTowerState,
  theme: ThemeTokens,
  particles: ParticleSystem,
): void {
  // Subtle themed vertical gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  grad.addColorStop(0, theme.background);
  grad.addColorStop(1, theme.surface);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WORLD_WIDTH, LOGICAL_HEIGHT);

  // Decorative background grid lines for height sensation
  ctx.save();
  ctx.strokeStyle = theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.05)';
  ctx.lineWidth = 1;
  const gridOffset = (state.cameraLevel * BLOCK_HEIGHT) % 56;
  for (let y = gridOffset; y < LOGICAL_HEIGHT; y += 56) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();

  // Pedestal foundation below level 0
  const baseBlock = state.blocks[0];
  if (baseBlock) {
    const pedestalY = levelToY(0, state.cameraLevel) + BLOCK_HEIGHT;
    if (pedestalY < LOGICAL_HEIGHT) {
      ctx.fillStyle = theme.surfaceAlt;
      ctx.fillRect(baseBlock.x, pedestalY, baseBlock.width, LOGICAL_HEIGHT - pedestalY + 20);
    }
  }

  // Stacked blocks
  for (const block of state.blocks) {
    const y = levelToY(block.level, state.cameraLevel);
    if (y > LOGICAL_HEIGHT + 40 || y < -50) continue;
    drawBlock(ctx, block.x, y, block.width, BLOCK_HEIGHT, block.hue);
  }

  // Perfect placement pulses
  for (const pulse of state.pulses) {
    const y = levelToY(pulse.level, state.cameraLevel);
    const expand = pulse.progress * 26;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - pulse.progress);
    ctx.strokeStyle = `hsl(${pulse.hue}, 95%, 72%)`;
    ctx.lineWidth = 3 * (1 - pulse.progress * 0.5);
    drawRoundedRect(
      ctx,
      pulse.x - expand / 2,
      y - expand / 4,
      pulse.width + expand,
      BLOCK_HEIGHT + expand / 2,
      8,
    );
    ctx.stroke();
    ctx.restore();
  }

  // Active moving block
  if (!state.isOver) {
    const m = state.moving;
    const my = levelToY(m.level, state.cameraLevel);
    drawBlock(ctx, m.x, my, m.width, BLOCK_HEIGHT, m.hue, true);

    // Subtle alignment guide shadow on top of previous block
    const prev = state.blocks[state.blocks.length - 1]!;
    if (Math.abs(m.x - prev.x) <= 6) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, m.x, my, m.width, BLOCK_HEIGHT, 6);
      ctx.fill();
      ctx.restore();
    }
  }

  // Falling trimmed pieces
  for (const p of state.falling) {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.translate(p.x + p.width / 2, p.y + p.height / 2);
    ctx.rotate(p.rotation);
    drawBlock(ctx, -p.width / 2, -p.height / 2, p.width, p.height, p.hue);
    ctx.restore();
  }

  // Combo indicator banner
  if (state.combo >= 2 && !state.isOver) {
    ctx.save();
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.accent;
    ctx.fillText(`🔥 PERFECT STREAK x${state.combo}`, WORLD_WIDTH / 2, 118);
    ctx.restore();
  }

  // Tap hint at level 1
  if (state.blocks.length === 1 && !state.isOver) {
    ctx.save();
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.textMuted;
    ctx.fillText('TAP ANYWHERE TO DROP', WORLD_WIDTH / 2, LOGICAL_HEIGHT - 44);
    ctx.restore();
  }

  particles.render(ctx);
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  hue: number,
  highlight = false,
): void {
  const topColor = `hsl(${hue}, 82%, ${highlight ? 66 : 60}%)`;
  const sideColor = `hsl(${hue}, 78%, 46%)`;

  ctx.save();
  // Main body
  drawRoundedRect(ctx, x, y, w, h, 5);
  ctx.fillStyle = sideColor;
  ctx.fill();

  // Top bevel sheen for 2.5D layered depth
  drawRoundedRect(ctx, x, y, w, h * 0.56, 5);
  ctx.fillStyle = topColor;
  ctx.fill();

  // Specular edge line
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x + 4, y + 2, Math.max(0, w - 8), 2);
  ctx.restore();
}

export function getTopBlockCenter(block: StackBlock, cameraLevel: number): { x: number; y: number } {
  return {
    x: block.x + block.width / 2,
    y: levelToY(block.level, cameraLevel),
  };
}
