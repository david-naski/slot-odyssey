/**
 * LightParticles — the heroes' light shot: a white-gold bolt with a star flare
 * that flies between two global points shedding sparkles and light streaks,
 * then flashes and throws rays where it hits. Additive only, no gravity.
 * Driven by gsap's ticker; it only runs while particles are alive.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { glowTexture } from "../resources/assets";

interface Particle {
  s: PIXI.Sprite;
  vx: number;
  vy: number;
  age: number;
  life: number;
  sx: number;
  sy: number;
  /** Streaks stretch along their velocity; sparkles stay round. */
  streak: boolean;
}

/** White-hot → pale gold → sky blue as a particle fades. */
const COOL: [number, number][] = [
  [0, 0xffffff],
  [0.35, 0xfff0b8],
  [1, 0x8fd0ff],
];
const MAX_PARTICLES = 700;
const DRAG = 3.2;

function cool(t: number): number {
  for (let i = 1; i < COOL.length; i++) {
    const [t1, c1] = COOL[i];
    if (t <= t1) {
      const [t0, c0] = COOL[i - 1];
      const k = (t - t0) / (t1 - t0);
      const ch = (sh: number): number => Math.round(((c0 >> sh) & 255) + (((c1 >> sh) & 255) - ((c0 >> sh) & 255)) * k);
      return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    }
  }
  return COOL[COOL.length - 1][1];
}

export default class LightParticles extends PIXI.Container {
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
      p.vy *= damp;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.tint = cool(t);
      p.s.alpha = t < 0.1 ? t / 0.1 : 1 - t;
      const k = 1 - 0.7 * t;
      if (p.streak) {
        const speed = Math.hypot(p.vx, p.vy);
        p.s.rotation = Math.atan2(p.vy, p.vx);
        p.s.scale.set(p.sx * k * Math.max(0.4, Math.min(1.6, speed / 400)), p.sy * k);
      } else {
        p.s.scale.set(p.sx * k);
      }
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

  private spawn(x: number, y: number, vx: number, vy: number, life: number, sx: number, sy = sx, streak = false): void {
    if (this.live.length >= MAX_PARTICLES) return;
    let s = this.free.pop();
    if (!s) {
      s = new PIXI.Sprite(glowTexture());
      s.anchor.set(0.5);
      s.blendMode = "add";
    }
    s.position.set(x, y);
    s.rotation = 0;
    s.scale.set(sx, sy);
    s.alpha = 0;
    this.addChild(s);
    this.live.push({ s, vx, vy, age: 0, life, sx, sy, streak });
    this.start();
  }

  /** A flash with rays and a ring of sparkles at a global point. */
  flash(global: PIXI.PointData, size = 1): void {
    const p = this.toLocal(global);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
      const v = (520 + Math.random() * 380) * size;
      this.spawn(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, 0.35 + Math.random() * 0.2, 0.55 * size, 0.08 * size, true);
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (90 + Math.random() * 300) * size;
      this.spawn(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, 0.5 + Math.random() * 0.4, (0.08 + Math.random() * 0.12) * size);
    }
    const ring = new PIXI.Sprite(glowTexture());
    ring.anchor.set(0.5);
    ring.blendMode = "add";
    ring.tint = 0xfff4c8;
    ring.position.copyFrom(p);
    this.addChild(ring);
    gsap.fromTo(ring.scale, { x: 0.4 * size, y: 0.4 * size }, { x: 2.6 * size, y: 2.6 * size, duration: 0.4, ease: "power2.out" });
    gsap.fromTo(ring, { alpha: 1 }, { alpha: 0, duration: 0.4, ease: "power1.in", onComplete: () => ring.destroy() });
  }

  /**
   * A bolt of light flies from one global point to another; resolves on the
   * hit (after its flash has started).
   */
  shot(from: PIXI.PointData, to: PIXI.PointData, opts: { quick?: boolean; size?: number; bow?: number } = {}): Promise<void> {
    const size = opts.size ?? 1;
    const a = this.toLocal(from);
    const b = this.toLocal(to);
    const bow = opts.bow ?? 0.12;
    const mid = { x: (a.x + b.x) / 2 + (b.y - a.y) * bow, y: (a.y + b.y) / 2 - Math.abs(b.x - a.x) * bow - 30 };
    const duration = opts.quick ? 0.28 : 0.55;
    const at = (t: number): PIXI.PointData => {
      const u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * mid.x + t * t * b.x, y: u * u * a.y + 2 * u * t * mid.y + t * t * b.y };
    };
    const glow = (tint: number, sx: number, sy = sx): PIXI.Sprite => {
      const s = new PIXI.Sprite(glowTexture());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.tint = tint;
      s.scale.set(sx, sy);
      return s;
    };
    // The head: a white core in a gold halo with a turning four-point star.
    const head = new PIXI.Container();
    const star = new PIXI.Container();
    star.addChild(glow(0xfff6d0, 1.5, 0.09), glow(0xfff6d0, 0.09, 1.5));
    head.addChild(glow(0xffcf5a, 1.25), star, glow(0xffffff, 0.45));
    head.scale.set(size);
    head.position.copyFrom(a);
    this.addChild(head);
    this.flash(this.toGlobal(a), 0.45 * size);
    const p = { t: 0 };
    let last: PIXI.PointData = { x: a.x, y: a.y };
    return new Promise((resolve) => {
      gsap.to(p, {
        t: 1,
        duration,
        ease: "power2.in",
        onUpdate: () => {
          const now = at(p.t);
          const dx = now.x - last.x;
          const dy = now.y - last.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const n = Math.min(30, 1 + Math.ceil(len / (9 * size)));
          for (let i = 0; i < n; i++) {
            const k = i / n;
            const x = last.x + dx * k;
            const y = last.y + dy * k;
            const side = (Math.random() - 0.5) * 160;
            this.spawn(x, y, (-dy / len) * side - (dx / len) * 40, (dx / len) * side - (dy / len) * 40, 0.3 + Math.random() * 0.35, (0.06 + Math.random() * 0.1) * size);
          }
          this.spawn(now.x, now.y, (dx / len) * 60, (dy / len) * 60, 0.22, Math.min(1.4, len / 60) * size, 0.12 * size, true);
          head.position.copyFrom(now);
          star.rotation += 0.18;
          head.scale.set((0.92 + Math.random() * 0.16) * size);
          last = now;
        },
        onComplete: () => {
          head.destroy({ children: true });
          this.flash(this.toGlobal(b), size);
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
