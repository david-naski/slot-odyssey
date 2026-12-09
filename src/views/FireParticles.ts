/**
 * FireParticles — a small additive particle system for fire: fireballs that fly
 * between two global points trailing flame, and flame bursts. Particles cool
 * from white-hot through gold and orange to ember red while they rise and shrink.
 * Driven by gsap's ticker; it only runs while particles are alive.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { flameTexture, glowTexture } from "../resources/assets";

interface Particle {
  s: PIXI.Sprite;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  spin: number;
  peak: number;
}

const HEAT: [number, number][] = [
  [0, 0xffe08a],
  [0.1, 0xffa424],
  [0.32, 0xff5a0c],
  [0.62, 0xc01e08],
  [1, 0x3a0802],
];
const MAX_PARTICLES = 900;
/** Upward pull (px/s²) so flames lick up as they cool. */
const BUOYANCY = 260;
const DRAG = 2.2;
/** Most flames blend normally so they read on the bright beach; a share are additive for the hot glow. */
const ADDITIVE_SHARE = 0.35;

function heat(t: number): number {
  for (let i = 1; i < HEAT.length; i++) {
    const [t1, c1] = HEAT[i];
    if (t <= t1) {
      const [t0, c0] = HEAT[i - 1];
      const k = (t - t0) / (t1 - t0);
      const ch = (sh: number): number => Math.round(((c0 >> sh) & 255) + (((c1 >> sh) & 255) - ((c0 >> sh) & 255)) * k);
      return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    }
  }
  return HEAT[HEAT.length - 1][1];
}

export default class FireParticles extends PIXI.Container {
  private live: Particle[] = [];
  private free: PIXI.Sprite[] = [];
  private ticking = false;

  private readonly tick = (_time: number, deltaMs: number): void => {
    const dt = Math.min(deltaMs, 50) / 1000;
    const damp = Math.exp(-DRAG * dt);
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        this.recycle(p.s);
        this.live.splice(i, 1);
        continue;
      }
      p.vx *= damp;
      p.vy = p.vy * damp - BUOYANCY * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.rotation += p.spin * dt;
      p.s.tint = heat(t);
      p.s.alpha = p.peak * (t < 0.08 ? t / 0.08 : 1 - t * t);
      p.s.scale.set(p.size * (1 - 0.65 * t));
    }
    if (!this.live.length) this.stop();
  };

  private start(): void {
    if (this.ticking) return;
    this.ticking = true;
    gsap.ticker.add(this.tick);
  }

  private stop(): void {
    if (!this.ticking) return;
    this.ticking = false;
    gsap.ticker.remove(this.tick);
  }

  private recycle(s: PIXI.Sprite): void {
    s.parent?.removeChild(s);
    this.free.push(s);
  }

  private spawn(x: number, y: number, vx: number, vy: number, life: number, size: number): void {
    if (this.live.length >= MAX_PARTICLES) return;
    let s = this.free.pop();
    if (!s) {
      s = new PIXI.Sprite(flameTexture());
      s.anchor.set(0.5);
    }
    const additive = Math.random() < ADDITIVE_SHARE;
    s.blendMode = additive ? "add" : "normal";
    s.position.set(x, y);
    s.scale.set(size);
    s.alpha = 0;
    this.addChild(s);
    this.live.push({ s, vx, vy, age: 0, life, size, spin: (Math.random() - 0.5) * 6, peak: additive ? 0.7 : 0.9 });
    this.start();
  }

  /** A ring of flame bursting out of a global point. */
  burst(global: PIXI.PointData, size = 1, count = 46): void {
    const p = this.toLocal(global);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (160 + Math.random() * 380) * size;
      this.spawn(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v - 60, 0.45 + Math.random() * 0.45, (0.35 + Math.random() * 0.5) * size);
    }
    for (let i = 0; i < 3; i++) this.spawn(p.x, p.y, 0, 0, 0.35, (1.4 + i * 0.6) * size);
  }

  /**
   * A fireball flies from one global point to another along an arc, shedding
   * flame; resolves when it hits (after its burst has started).
   */
  fireball(from: PIXI.PointData, to: PIXI.PointData, opts: { quick?: boolean; size?: number; bow?: number } = {}): Promise<void> {
    const size = opts.size ?? 1;
    const a = this.toLocal(from);
    const b = this.toLocal(to);
    const bow = opts.bow ?? 0.25;
    const mid = { x: (a.x + b.x) / 2 + (b.y - a.y) * bow, y: (a.y + b.y) / 2 - Math.abs(b.x - a.x) * bow - 60 };
    const duration = opts.quick ? 0.3 : 0.75;
    const at = (t: number): PIXI.PointData => {
      const u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * mid.x + t * t * b.x, y: u * u * a.y + 2 * u * t * mid.y + t * t * b.y };
    };
    // The head: a hot white-yellow core over an additive orange halo.
    const head = new PIXI.Container();
    const halo = new PIXI.Sprite(glowTexture());
    halo.anchor.set(0.5);
    halo.blendMode = "add";
    halo.tint = 0xff8a20;
    halo.scale.set(1.3);
    const core = new PIXI.Sprite(flameTexture());
    core.anchor.set(0.5);
    core.tint = 0xfff0b0;
    core.scale.set(0.9);
    head.addChild(halo, core);
    head.scale.set(size);
    head.position.copyFrom(a);
    this.addChild(head);
    const p = { t: 0 };
    let last: PIXI.PointData = { x: a.x, y: a.y };
    return new Promise((resolve) => {
      gsap.to(p, {
        t: 1,
        duration,
        ease: "power1.in",
        onUpdate: () => {
          const now = at(p.t);
          const dx = now.x - last.x;
          const dy = now.y - last.y;
          // Flame shed along the segment travelled this frame, so fast flight still leaves a continuous trail.
          const len = Math.max(1, Math.hypot(dx, dy));
          const n = Math.min(40, 2 + Math.ceil(len / (7 * size)));
          for (let i = 0; i < n; i++) {
            const k = i / n;
            this.spawn(
              last.x + dx * k + (Math.random() - 0.5) * 14 * size,
              last.y + dy * k + (Math.random() - 0.5) * 14 * size,
              (-dx / len) * 140 + (Math.random() - 0.5) * 90,
              (-dy / len) * 140 + (Math.random() - 0.5) * 90,
              0.4 + Math.random() * 0.4,
              (0.4 + Math.random() * 0.45) * size,
            );
          }
          head.position.copyFrom(now);
          head.scale.set((0.9 + Math.random() * 0.25) * size);
          last = now;
        },
        onComplete: () => {
          head.destroy({ children: true });
          this.burst(this.toGlobal(b), size);
          resolve();
        },
      });
    });
  }

  clear(): void {
    for (const p of this.live) this.recycle(p.s);
    this.live = [];
    this.stop();
  }
}
