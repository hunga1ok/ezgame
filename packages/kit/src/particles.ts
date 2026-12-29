export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  shape: 'circle' | 'square';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

/**
 * Pooled particle & floating text effects for crisp 60fps mobile juice without GC spikes.
 */
export class ParticleSystem {
  private pool: Particle[];
  private texts: FloatingText[] = [];

  constructor(maxParticles = 180) {
    this.pool = Array.from({ length: maxParticles }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      life: 0,
      maxLife: 1,
      color: '#ffffff',
      gravity: 400,
      shape: 'square',
    }));
  }

  burst(
    x: number,
    y: number,
    color: string,
    count = 14,
    options?: { speed?: number; size?: number; gravity?: number; shape?: 'circle' | 'square' },
  ): void {
    const speed = options?.speed ?? 190;
    const size = options?.size ?? 6;
    const gravity = options?.gravity ?? 420;
    const shape = options?.shape ?? 'square';

    let spawned = 0;
    for (let i = 0; i < this.pool.length && spawned < count; i++) {
      const p = this.pool[i]!;
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const mag = speed * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * mag;
      p.vy = Math.sin(angle) * mag - 45;
      p.size = size * (0.65 + Math.random() * 0.7);
      p.maxLife = 0.45 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.color = color;
      p.gravity = gravity;
      p.shape = shape;
      spawned++;
    }
  }

  popText(x: number, y: number, text: string, color = '#ffffff', size = 20): void {
    this.texts.push({
      x,
      y,
      vy: -65,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
      size,
    });
  }

  update(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]!;
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= 0.94;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const s = p.size * (0.4 + 0.6 * alpha);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.restore();
    }

    for (const t of this.texts) {
      const alpha = Math.max(0, Math.min(1, (t.life / t.maxLife) * 1.4));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${t.size}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillText(t.text, t.x, t.y + 2);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  clear(): void {
    for (const p of this.pool) p.active = false;
    this.texts.length = 0;
  }
}
