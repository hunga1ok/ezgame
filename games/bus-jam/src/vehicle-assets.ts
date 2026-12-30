import { clamp, drawRoundedRect } from '@ezgame/kit';
import { BUS_COLORS, type BusColorId, type Direction, type VehicleKind } from './state.js';

export interface VehiclePaintPalette {
  highlight: string;
  roof: string;
  main: string;
  side: string;
  rim: string;
  stripe: string;
}

export const VEHICLE_PAINT: Record<BusColorId, VehiclePaintPalette> = {
  cyan: {
    highlight: '#cffafe',
    roof: '#22d3ee',
    main: '#06b6d4',
    side: '#0891b2',
    rim: '#155e75',
    stripe: '#ecfeff',
  },
  red: {
    highlight: '#fee2e2',
    roof: '#f87171',
    main: '#ef4444',
    side: '#dc2626',
    rim: '#991b1b',
    stripe: '#fef2f2',
  },
  yellow: {
    highlight: '#fef9c3',
    roof: '#facc15',
    main: '#eab308',
    side: '#ca8a04',
    rim: '#854d0e',
    stripe: '#fffbeb',
  },
  green: {
    highlight: '#dcfce7',
    roof: '#4ade80',
    main: '#22c55e',
    side: '#16a34a',
    rim: '#166534',
    stripe: '#f0fdf4',
  },
  purple: {
    highlight: '#f3e8ff',
    roof: '#c084fc',
    main: '#a855f7',
    side: '#9333ea',
    rim: '#6b21a8',
    stripe: '#faf5ff',
  },
  orange: {
    highlight: '#ffedd5',
    roof: '#fb923c',
    main: '#f97316',
    side: '#ea580c',
    rim: '#9a3412',
    stripe: '#fff7ed',
  },
  pink: {
    highlight: '#fce7f3',
    roof: '#f472b6',
    main: '#ec4899',
    side: '#db2777',
    rim: '#9d174d',
    stripe: '#fdf2f8',
  },
};

interface CachedSprite {
  canvas: HTMLCanvasElement;
  padX: number;
  padY: number;
  logicalW: number;
  logicalH: number;
}

const spriteCache = new Map<string, CachedSprite>();
const SPRITE_DPR = 2;

export function getVehicleAccentColor(color: BusColorId): string {
  return VEHICLE_PAINT[color].roof ?? BUS_COLORS[color].roof;
}

/**
 * Renders a realistic, cached 2.5D top-down vehicle sprite oriented along `angleRad`
 * (where `angleRad = -Math.PI / 2` points UP, `0` points RIGHT, etc.).
 * `chassisW` = vehicle width across axles, `chassisH` = vehicle length from nose to tail.
 */
export function drawDetailedVehicle(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  chassisW: number,
  chassisH: number,
  color: BusColorId,
  kind: VehicleKind,
  angleRad: number,
  options: {
    capacity: number;
    passengers?: number;
    parkedMode?: boolean;
    dirForArrow?: Direction;
    isDark?: boolean;
    showHeadlightBeams?: boolean;
  },
): void {
  const sprite = getOrCreateChassisSprite(kind, color, chassisW, chassisH);
  const rotation = angleRad + Math.PI / 2; // Canonical sprite faces UP (-PI/2)

  ctx.save();
  ctx.translate(centerX, centerY);

  // 1. Soft directional ground contact shadow (offset slightly down-right in world space)
  ctx.save();
  ctx.translate(2.5, 5);
  ctx.rotate(rotation);
  drawRoundedRect(ctx, -chassisW / 2, -chassisH / 2, chassisW, chassisH, kind === 'coach' ? 9 : 11);
  ctx.fillStyle = options.isDark ? 'rgba(0, 0, 0, 0.48)' : 'rgba(15, 23, 42, 0.26)';
  ctx.fill();
  ctx.restore();

  // 2. Optional headlight beams (e.g. departing full bus!)
  if (options.showHeadlightBeams) {
    ctx.save();
    ctx.rotate(rotation);
    const beamGrad = ctx.createLinearGradient(0, -chassisH / 2, 0, -chassisH / 2 - 48);
    beamGrad.addColorStop(0, 'rgba(254, 249, 195, 0.6)');
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-chassisW * 0.36, -chassisH / 2 + 2);
    ctx.lineTo(-chassisW * 0.72, -chassisH / 2 - 48);
    ctx.lineTo(chassisW * 0.72, -chassisH / 2 - 48);
    ctx.lineTo(chassisW * 0.36, -chassisH / 2 + 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 3. Stamp cached HiDPI realistic vehicle chassis
  ctx.save();
  ctx.rotate(rotation);
  ctx.drawImage(
    sprite.canvas,
    -sprite.logicalW / 2,
    -sprite.logicalH / 2,
    sprite.logicalW,
    sprite.logicalH,
  );
  ctx.restore();

  // 4. Dynamic crisp UI overlay on top of roof (arrow + capacity OR live seat counter)
  if (options.parkedMode) {
    const passengers = options.passengers ?? 0;
    const seatsLeft = Math.max(0, options.capacity - passengers);
    ctx.save();
    ctx.rotate(rotation);

    // Bold high-contrast roof badge (inspired by viral Bus Jam number on bus roof!)
    const pillW = options.capacity >= 10 ? 26 : 22;
    const pillH = 18;
    const pillY = kind === 'coach' ? -4 : -3;

    drawRoundedRect(ctx, -pillW / 2, pillY - pillH / 2 + 1.2, pillW, pillH, 6);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();

    drawRoundedRect(ctx, -pillW / 2, pillY - pillH / 2, pillW, pillH, 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(seatsLeft), 0, pillY + 0.5);

    // Live boarding fill progress bar beneath badge
    const barW = Math.min(26, chassisW - 10);
    const barH = 4.5;
    const barY = pillY + pillH / 2 + 4;
    const pct = options.capacity > 0 ? clamp(passengers / options.capacity, 0, 1) : 0;
    drawRoundedRect(ctx, -barW / 2, barY, barW, barH, 2.2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.fill();
    if (pct > 0) {
      drawRoundedRect(ctx, -barW / 2, barY, Math.max(4, barW * pct), barH, 2.2);
      ctx.fillStyle = '#4ade80';
      ctx.fill();
    }
    ctx.restore();
  } else if (options.dirForArrow) {
    // Embossed directional arrow centered nicely on cabin roof
    const arrowOffsetAlongAxis =
      kind === 'sedan' ? 2 : kind === 'suv' ? 3 : kind === 'minibus' ? -2 : -3;
    ctx.save();
    ctx.rotate(rotation);
    drawEmbossedRoofArrow(ctx, 0, arrowOffsetAlongAxis, clamp(chassisW * 0.28, 7, 10.5));
    ctx.restore();

    // Upright seat-capacity pill badge tucked cleanly near the rear-right corner (always readable upright!)
    const badgeR = options.capacity >= 10 ? 8.8 : 7.8;
    const rearOffsetX = Math.cos(angleRad + Math.PI) * (chassisH * 0.32) + Math.cos(angleRad + Math.PI / 2) * (chassisW * 0.25);
    const rearOffsetY = Math.sin(angleRad + Math.PI) * (chassisH * 0.32) + Math.sin(angleRad + Math.PI / 2) * (chassisW * 0.25);

    ctx.save();
    ctx.beginPath();
    ctx.arc(rearOffsetX, rearOffsetY, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = options.capacity >= 10 ? '900 9.5px system-ui, -apple-system, sans-serif' : '900 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(options.capacity), rearOffsetX, rearOffsetY + 0.5);
    ctx.restore();
  }

  ctx.restore();
}

function getOrCreateChassisSprite(
  kind: VehicleKind,
  color: BusColorId,
  w: number,
  h: number,
): CachedSprite {
  const rw = Math.max(20, Math.round(w));
  const rh = Math.max(30, Math.round(h));
  const key = `${kind}:${color}:${rw}x${rh}`;
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const padX = 8;
  const padY = 10;
  const logicalW = rw + padX * 2;
  const logicalH = rh + padY * 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalW * SPRITE_DPR);
  canvas.height = Math.round(logicalH * SPRITE_DPR);
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.scale(SPRITE_DPR, SPRITE_DPR);
    ctx.translate(padX, padY);
    const pal = VEHICLE_PAINT[color];

    switch (kind) {
      case 'sedan':
        renderSedanBlueprint(ctx, rw, rh, pal);
        break;
      case 'suv':
        renderSuvBlueprint(ctx, rw, rh, pal);
        break;
      case 'minibus':
        renderMinibusBlueprint(ctx, rw, rh, pal);
        break;
      case 'coach':
        renderCoachBlueprint(ctx, rw, rh, pal);
        break;
    }
  }

  const entry: CachedSprite = { canvas, padX, padY, logicalW, logicalH };
  spriteCache.set(key, entry);
  return entry;
}

/**
 * 1) XE CON 4 CHỖ — Sleek aerodynamic sedan with tapered hood, curved panoramic glass,
 *    wipers, wing mirrors, door seams, distinct trunk deck, projector LEDs & ruby taillights.
 */
function renderSedanBlueprint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: VehiclePaintPalette,
): void {
  // 4 rubber tires tucked into arches
  drawAxleWheels(ctx, w, [h * 0.22, h * 0.77], 11, 3.6);

  // Sculpted side wing mirrors
  drawSideMirrors(ctx, w, h * 0.34, pal.side, 4.5, 4);

  // Front & rear dark bumpers + tiny white license plates
  drawRoundedRect(ctx, 4, -1.5, w - 8, 5, 2.5);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  drawRoundedRect(ctx, w * 0.36, -1.2, w * 0.28, 2.2, 1);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  drawRoundedRect(ctx, 5, h - 3.5, w - 10, 4.5, 2.2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  // Lower metallic body shell (tapered sedan silhouette)
  drawRoundedRect(ctx, 0.5, 0.5, w - 1, h - 1, 11);
  ctx.fillStyle = pal.rim;
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(0, 0, w, 0);
  bodyGrad.addColorStop(0, pal.side);
  bodyGrad.addColorStop(0.22, pal.main);
  bodyGrad.addColorStop(0.5, pal.roof);
  bodyGrad.addColorStop(0.78, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  drawRoundedRect(ctx, 1.5, 1.5, w - 3, h - 3, 10);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Hood sculpted V-creases (nắp capo)
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.26, h * 0.06);
  ctx.lineTo(w * 0.2, h * 0.27);
  ctx.moveTo(w * 0.74, h * 0.06);
  ctx.lineTo(w * 0.8, h * 0.27);
  ctx.stroke();

  // Subtle hood & trunk panel seam lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(3, h * 0.27);
  ctx.lineTo(w - 3, h * 0.27);
  ctx.moveTo(3.5, h * 0.83);
  ctx.lineTo(w - 3.5, h * 0.83);
  // Mid door seam
  ctx.moveTo(2, h * 0.55);
  ctx.lineTo(6.5, h * 0.55);
  ctx.moveTo(w - 6.5, h * 0.55);
  ctx.lineTo(w - 2, h * 0.55);
  ctx.stroke();

  // Front radiator grille + Projector LED Headlights
  drawRoundedRect(ctx, w * 0.3, 1.5, w * 0.4, 2.8, 1.2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  drawHeadlights(ctx, w, 2, 7.5, 3.8);
  drawTaillights(ctx, w, h - 4.8, 7.5, 3.2);

  // Side window strips (left & right cabin glass)
  ctx.fillStyle = '#1e293b';
  drawRoundedRect(ctx, 3.2, h * 0.36, 3.6, h * 0.38, 1.8);
  ctx.fill();
  drawRoundedRect(ctx, w - 6.8, h * 0.36, 3.6, h * 0.38, 1.8);
  ctx.fill();

  // Curved panoramic Front Windshield + dual wipers
  drawCurvedWindshield(ctx, 5, h * 0.26, w - 10, h * 0.16, true, true);
  // Curved Rear Glass
  drawCurvedWindshield(ctx, 6, h * 0.69, w - 12, h * 0.12, false, false);

  // Raised Glossy Sedan Roof
  const rx = 6.5;
  const ry = h * 0.39;
  const rw = w - 13;
  const rh = h * 0.32;
  drawGlossyRoof(ctx, rx, ry, rw, rh, pal, 5.5);

  // Crisp outer body rim highlight
  drawRoundedRect(ctx, 1.5, 1.5, w - 3, h - 3, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/**
 * 2) XE 7–8 CHỖ — Muscular boxy SUV/MPV with metallic roof rails, panoramic sunroof,
 *    full-length tailgate cabin, wide bull-bar grille, chunkier tires & 3-row side glass.
 */
function renderSuvBlueprint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: VehiclePaintPalette,
): void {
  // Chunkier SUV tires
  drawAxleWheels(ctx, w, [h * 0.21, h * 0.78], 12.5, 4.2);

  // Beefy SUV side mirrors
  drawSideMirrors(ctx, w, h * 0.31, pal.side, 5.2, 4.5);

  // Front metallic skid-plate bumper + rear rugged bumper
  drawRoundedRect(ctx, 3, -1.5, w - 6, 5.5, 2.5);
  ctx.fillStyle = '#334155';
  ctx.fill();
  drawRoundedRect(ctx, w * 0.28, -1.2, w * 0.44, 3, 1.2);
  ctx.fillStyle = '#cbd5e1'; // brushed chrome skid accent
  ctx.fill();

  drawRoundedRect(ctx, 3, h - 3.8, w - 6, 5, 2.2);
  ctx.fillStyle = '#334155';
  ctx.fill();

  // Full boxy SUV chassis
  drawRoundedRect(ctx, 0, 0.5, w, h - 1, 9);
  ctx.fillStyle = pal.rim;
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(0, 0, w, 0);
  bodyGrad.addColorStop(0, pal.side);
  bodyGrad.addColorStop(0.18, pal.main);
  bodyGrad.addColorStop(0.5, pal.roof);
  bodyGrad.addColorStop(0.82, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  drawRoundedRect(ctx, 1.2, 1.5, w - 2.4, h - 3, 8.2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Broad muscular hood creases
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.06);
  ctx.lineTo(w * 0.22, h * 0.23);
  ctx.moveTo(w * 0.78, h * 0.06);
  ctx.lineTo(w * 0.78, h * 0.23);
  ctx.stroke();

  // Wide LED headlights + fog light dots + chunky vertical rear taillights
  drawHeadlights(ctx, w, 2, 8.5, 4);
  drawTaillights(ctx, w, h - 5, 8.5, 3.6);

  // Full 3-row side glass bands along both flanks with dark B/C pillars
  ctx.fillStyle = '#0f172a';
  drawRoundedRect(ctx, 2.6, h * 0.3, 3.8, h * 0.56, 1.6);
  ctx.fill();
  drawRoundedRect(ctx, w - 6.4, h * 0.3, 3.8, h * 0.56, 1.6);
  ctx.fill();
  // Pillar dividers
  ctx.fillStyle = pal.side;
  for (const py of [h * 0.48, h * 0.67]) {
    ctx.fillRect(2.4, py, 4.2, 2);
    ctx.fillRect(w - 6.6, py, 4.2, 2);
  }

  // Front windshield + wipers & steep Rear Tailgate glass
  drawCurvedWindshield(ctx, 4.5, h * 0.22, w - 9, h * 0.14, true, true);
  drawCurvedWindshield(ctx, 5, h * 0.84, w - 10, h * 0.09, false, false);

  // Extended Full-Length SUV Roof
  const rx = 5.8;
  const ry = h * 0.34;
  const rw = w - 11.6;
  const rh = h * 0.51;
  drawGlossyRoof(ctx, rx, ry, rw, rh, pal, 5);

  // Panoramic dark tinted glass sunroof near front of roof!
  drawCurvedWindshield(ctx, rx + 4, ry + 3, rw - 8, rh * 0.32, true, false);

  // Signature brushed-silver Roof Luggage Rails (giá nóc 2 bên xe 7-8 chỗ!)
  ctx.fillStyle = '#e2e8f0';
  drawRoundedRect(ctx, rx + 0.8, ry + 3, 2.3, rh - 6, 1.2);
  ctx.fill();
  drawRoundedRect(ctx, rx + rw - 3.1, ry + 3, 2.3, rh - 6, 1.2);
  ctx.fill();
  // Rail dark mounting brackets
  ctx.fillStyle = '#334155';
  for (const by of [ry + 5, ry + rh * 0.5, ry + rh - 7]) {
    ctx.fillRect(rx + 0.5, by, 2.8, 2.2);
    ctx.fillRect(rx + rw - 3.3, by, 2.8, 2.2);
  }

  drawRoundedRect(ctx, 1.2, 1.5, w - 2.4, h - 3, 8.2);
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/**
 * 3) XE 16 CHỖ — Commercial Minibus / Van (Ford Transit / Hyundai Solati style):
 *    Short sloped cab nose, 4 tinted side passenger windows, sliding door track,
 *    structural roof ribs, white rooftop A/C pod, amber roof marker lights & rear barn doors.
 */
function renderMinibusBlueprint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: VehiclePaintPalette,
): void {
  // Commercial heavy-duty tires
  drawAxleWheels(ctx, w, [h * 0.19, h * 0.8], 13, 4);

  // Tall commercial van side mirrors
  drawSideMirrors(ctx, w, h * 0.18, '#1e293b', 5.2, 5.5);

  // Black commercial front & rear step bumpers
  drawRoundedRect(ctx, 2.5, -1.5, w - 5, 5, 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  drawRoundedRect(ctx, 2.5, h - 3.2, w - 5, 4.5, 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  // Long van body shell
  drawRoundedRect(ctx, 0.5, 0.5, w - 1, h - 1, 8.5);
  ctx.fillStyle = pal.rim;
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(0, 0, w, 0);
  bodyGrad.addColorStop(0, pal.side);
  bodyGrad.addColorStop(0.16, pal.main);
  bodyGrad.addColorStop(0.5, pal.roof);
  bodyGrad.addColorStop(0.84, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  drawRoundedRect(ctx, 1.5, 1.5, w - 3, h - 3, 7.5);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Commercial grille + headlights + vertical van taillights
  drawRoundedRect(ctx, w * 0.25, 1.5, w * 0.5, 3, 1);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  drawHeadlights(ctx, w, 2, 7.5, 3.6);
  drawTaillights(ctx, w, h - 4.8, 7.5, 3.2);

  // Wide commercial sloped Windshield + dual wipers
  drawCurvedWindshield(ctx, 4, h * 0.11, w - 8, h * 0.11, true, true);

  // 4 distinct tinted side passenger windows per side!
  const winTop = h * 0.24;
  const winSpan = h * 0.68;
  const winCount = 4;
  const gap = 3;
  const winLen = (winSpan - gap * (winCount - 1)) / winCount;
  ctx.fillStyle = '#0f172a';
  for (let i = 0; i < winCount; i++) {
    const wy = winTop + i * (winLen + gap);
    drawRoundedRect(ctx, 2.2, wy, 3.4, winLen, 1.2);
    ctx.fill();
    drawRoundedRect(ctx, w - 5.6, wy, 3.4, winLen, 1.2);
    ctx.fill();
  }

  // Sliding side-door rail track along right flank
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(w - 1.5, h * 0.26);
  ctx.lineTo(w - 1.5, h * 0.72);
  ctx.stroke();

  // Long Commercial Roof Deck
  const rx = 5.2;
  const ry = h * 0.22;
  const rw = w - 10.4;
  const rh = h * 0.72;
  drawGlossyRoof(ctx, rx, ry, rw, rh, pal, 5);

  // Stamped structural van roof ribs
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  for (const frac of [0.16, 0.32, 0.76, 0.88]) {
    const ly = ry + rh * frac;
    ctx.beginPath();
    ctx.moveTo(rx + 3, ly);
    ctx.lineTo(rx + rw - 3, ly);
    ctx.stroke();
  }

  // White Rooftop A/C Condenser Pod (signature feature of 16-seat Transit/Solati!)
  const acW = rw * 0.68;
  const acH = 16;
  const acX = (w - acW) / 2;
  const acY = ry + rh * 0.64;
  drawRoundedRect(ctx, acX, acY + 1.5, acW, acH, 4);
  ctx.fillStyle = 'rgba(15,23,42,0.25)';
  ctx.fill();
  drawRoundedRect(ctx, acX, acY, acW, acH, 4);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Dark cooling vent slots on A/C pod
  ctx.fillStyle = '#475569';
  drawRoundedRect(ctx, acX + 4, acY + 4, acW - 8, 3, 1);
  ctx.fill();
  drawRoundedRect(ctx, acX + 4, acY + 9, acW - 8, 3, 1);
  ctx.fill();

  // Twin amber commercial roof clearance lights above windshield
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(w * 0.3, ry + 1.5, 1.8, 0, Math.PI * 2);
  ctx.arc(w * 0.7, ry + 1.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Rear barn-door split seam line at tail
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w / 2, h - 5.5);
  ctx.lineTo(w / 2, h - 1);
  ctx.stroke();

  drawRoundedRect(ctx, 1.5, 1.5, w - 3, h - 3, 7.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/**
 * 4) XE KHÁCH 32 CHỖ — Full-size Tour Coach Bus (Hyundai Universe / Thaco style):
 *    Flat panoramic nose, glowing destination LED strip, forward-swept tour mirrors,
 *    6 WHEELS (tandem rear axle!), 6 panoramic side windows, metallic livery side stripe,
 *    twin-fan white rooftop HVAC module, glass roof hatch & rear engine louver grille.
 */
function renderCoachBlueprint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: VehiclePaintPalette,
): void {
  // 6 HEAVY COACH WHEELS: 1 front steer axle + 2 rear tandem axles!
  drawAxleWheels(ctx, w, [h * 0.16, h * 0.73, h * 0.86], 13, 4.2);

  // Signature forward-swept "antenna" tour coach mirrors!
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(2, h * 0.06);
  ctx.lineTo(-3.5, h * 0.02);
  ctx.lineTo(-3.5, -2.5);
  ctx.moveTo(w - 2, h * 0.06);
  ctx.lineTo(w + 3.5, h * 0.02);
  ctx.lineTo(w + 3.5, -2.5);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  drawRoundedRect(ctx, -5.2, -4.5, 3.6, 5, 1.4);
  ctx.fill();
  drawRoundedRect(ctx, w + 1.6, -4.5, 3.6, 5, 1.4);
  ctx.fill();

  // Grand Coach Body Shell (aerodynamic flat-front rectangle with rounded corners)
  drawRoundedRect(ctx, 0.5, 0.5, w - 1, h - 1, 7.5);
  ctx.fillStyle = pal.rim;
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(0, 0, w, 0);
  bodyGrad.addColorStop(0, pal.side);
  bodyGrad.addColorStop(0.14, pal.main);
  bodyGrad.addColorStop(0.5, pal.roof);
  bodyGrad.addColorStop(0.86, pal.main);
  bodyGrad.addColorStop(1, pal.side);
  drawRoundedRect(ctx, 1.5, 1.5, w - 3, h - 3, 6.8);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Metallic white coach livery accent stripe along upper flank edges
  ctx.fillStyle = pal.stripe;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(1.5, h * 0.14, 1.8, h * 0.78);
  ctx.fillRect(w - 3.3, h * 0.14, 1.8, h * 0.78);
  ctx.globalAlpha = 1;

  // Giant Panoramic Tour-Coach Windshield right at the flat nose + dual wipers
  drawCurvedWindshield(ctx, 3.5, 3.5, w - 7, h * 0.085, true, true);

  // Glowing amber LED Route Destination Sign inside top of windshield!
  drawRoundedRect(ctx, w * 0.28, 5, w * 0.44, 2.8, 1);
  ctx.fillStyle = '#fde047';
  ctx.fill();

  // Coach quad headlights + triple tail lamps
  drawHeadlights(ctx, w, 1.2, 8, 3);
  drawTaillights(ctx, w, h - 4.2, 8.5, 3);

  // 6 long panoramic tinted coach side windows along both flanks
  const winTop = h * 0.14;
  const winSpan = h * 0.78;
  const winCount = 6;
  const gap = 2.5;
  const winLen = (winSpan - gap * (winCount - 1)) / winCount;
  ctx.fillStyle = '#0f172a';
  for (let i = 0; i < winCount; i++) {
    const wy = winTop + i * (winLen + gap);
    drawRoundedRect(ctx, 2.2, wy, 3.2, winLen, 1);
    ctx.fill();
    drawRoundedRect(ctx, w - 5.4, wy, 3.2, winLen, 1);
    ctx.fill();
  }

  // Long Streamlined Coach Roof
  const rx = 5;
  const ry = h * 0.12;
  const rw = w - 10;
  const rh = h * 0.82;
  drawGlossyRoof(ctx, rx, ry, rw, rh, pal, 4.5);

  // Streamlined White Twin-Fan Rooftop HVAC Unit (rear-center of 32-seat coach!)
  const hvacW = rw * 0.76;
  const hvacH = h * 0.24;
  const hvacX = (w - hvacW) / 2;
  const hvacY = ry + rh * 0.62;
  drawRoundedRect(ctx, hvacX, hvacY + 1.8, hvacW, hvacH, 5);
  ctx.fillStyle = 'rgba(15,23,42,0.28)';
  ctx.fill();
  drawRoundedRect(ctx, hvacX, hvacY, hvacW, hvacH, 5);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Twin circular HVAC fan grilles inside the white pod
  const fanR = Math.min(hvacW * 0.26, hvacH * 0.2);
  for (const fy of [hvacY + hvacH * 0.3, hvacY + hvacH * 0.7]) {
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(w / 2, fy, fanR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(w / 2 - fanR + 1, fy);
    ctx.lineTo(w / 2 + fanR - 1, fy);
    ctx.moveTo(w / 2, fy - fanR + 1);
    ctx.lineTo(w / 2, fy + fanR - 1);
    ctx.stroke();
  }

  // Tinted Emergency Roof Escape Hatch near front of coach roof
  const hatchW = rw * 0.56;
  const hatchH = 11;
  drawRoundedRect(ctx, (w - hatchW) / 2, ry + 7, hatchW, hatchH, 2.5);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Rear engine louver vents at the very back
  ctx.fillStyle = 'rgba(15,23,42,0.55)';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(w * 0.28, h - 8.5 + i * 2, w * 0.44, 1);
  }

  drawRoundedRect(ctx, 1.5, 1.5, w - 3, h - 3, 6.8);
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

function drawAxleWheels(
  ctx: CanvasRenderingContext2D,
  w: number,
  axleYs: readonly number[],
  tireLen: number,
  tireThick: number,
): void {
  for (const cy of axleYs) {
    const ty = cy - tireLen / 2;
    // Left tire + subtle metallic tread highlight
    drawRoundedRect(ctx, -tireThick + 1.5, ty, tireThick, tireLen, 1.8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(-tireThick + 2, ty + 2, 1.2, tireLen - 4);

    // Right tire
    drawRoundedRect(ctx, w - 1.5, ty, tireThick, tireLen, 1.8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(w + tireThick - 3.2, ty + 2, 1.2, tireLen - 4);
  }
}

function drawSideMirrors(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  color: string,
  mw: number,
  mh: number,
): void {
  ctx.fillStyle = color;
  drawRoundedRect(ctx, -mw + 1.5, y, mw, mh, 1.8);
  ctx.fill();
  drawRoundedRect(ctx, w - 1.5, y, mw, mh, 1.8);
  ctx.fill();
  // Mirror glass glint
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(-mw + 2.2, y + mh - 1.6, mw - 2, 1);
  ctx.fillRect(w - 0.5, y + mh - 1.6, mw - 2, 1);
}

function drawHeadlights(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  lw: number,
  lh: number,
): void {
  for (const lx of [3.5, w - 3.5 - lw]) {
    drawRoundedRect(ctx, lx, y, lw, lh, 1.5);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    drawRoundedRect(ctx, lx + 1.2, y + 0.6, lw - 2.4, lh - 1.4, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
}

function drawTaillights(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  lw: number,
  lh: number,
): void {
  for (const lx of [4, w - 4 - lw]) {
    drawRoundedRect(ctx, lx, y, lw, lh, 1.2);
    ctx.fillStyle = '#e11d48';
    ctx.fill();
    ctx.fillStyle = '#fda4af';
    ctx.fillRect(lx + 1.5, y + 0.8, lw - 3, 1.1);
  }
}

function drawCurvedWindshield(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isFront: boolean,
  withWipers: boolean,
): void {
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#334155');
  grad.addColorStop(0.45, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  drawRoundedRect(ctx, x, y, w, h, 3.5);
  ctx.fillStyle = grad;
  ctx.fill();

  // Glass diagonal reflection streak
  ctx.save();
  ctx.beginPath();
  drawRoundedRect(ctx, x, y, w, h, 3.5);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.16, y);
  ctx.lineTo(x + w * 0.42, y);
  ctx.lineTo(x + w * 0.18, y + h);
  ctx.lineTo(x - w * 0.04, y + h);
  ctx.closePath();
  ctx.fill();

  // Secondary thin reflection glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.52, y);
  ctx.lineTo(x + w * 0.62, y);
  ctx.lineTo(x + w * 0.42, y + h);
  ctx.lineTo(x + w * 0.34, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Subtle metallic window trim frame
  drawRoundedRect(ctx, x, y, w, h, 3.5);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Tiny windshield wipers at bottom edge of front glass
  if (isFront && withWipers) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.2, y + h - 1.5);
    ctx.lineTo(x + w * 0.42, y + h - 3.5);
    ctx.moveTo(x + w * 0.56, y + h - 1.5);
    ctx.lineTo(x + w * 0.78, y + h - 3.5);
    ctx.stroke();
  }
}

function drawGlossyRoof(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: VehiclePaintPalette,
  radius: number,
): void {
  drawRoundedRect(ctx, x, y + 1.4, w, h, radius);
  ctx.fillStyle = pal.side;
  ctx.fill();

  const roofGrad = ctx.createLinearGradient(x, y, x, y + h);
  roofGrad.addColorStop(0, pal.highlight);
  roofGrad.addColorStop(0.24, pal.roof);
  roofGrad.addColorStop(1, pal.main);
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = roofGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawEmbossedRoofArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  const s = clamp(size, 6.5, 11);
  ctx.save();
  ctx.translate(cx, cy);

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.88, -s * 0.02);
    ctx.lineTo(s * 0.36, -s * 0.02);
    ctx.lineTo(s * 0.36, s);
    ctx.lineTo(-s * 0.36, s);
    ctx.lineTo(-s * 0.36, -s * 0.02);
    ctx.lineTo(-s * 0.88, -s * 0.02);
    ctx.closePath();
  };

  ctx.save();
  ctx.translate(0, 1.5);
  trace();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.fill();
  ctx.restore();

  trace();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}
