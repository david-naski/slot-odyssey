/**
 * BackgroundView — the two full-screen backdrops (base game: the palace at
 * dusk; bonus: the palace at night), cover-fitted, with a cross-fade, plus a
 * slow drift of glowing petals / lantern sparks drawn in code.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { glowTexture, theme } from "../resources/assets";
import type { Layout } from "../util/Layout";

const PARTICLES = 28;
/** Portrait shows this share of the cropped width's right half: the cliffs and temple instead of open water. */
const PORTRAIT_PAN = 0.65;

export function portraitShift(s: PIXI.Sprite, l: Layout): number {
  return Math.max(0, (s.texture.width * s.scale.x) / 2 - l.halfWidth) * PORTRAIT_PAN;
}

export default class BackgroundView extends PIXI.Container {
  private readonly main: PIXI.Sprite;
  private readonly bonus: PIXI.Sprite;
  private readonly motes = new PIXI.Container();
  private fade: gsap.core.Tween | null = null;
  private half = { w: 960, h: 540 };

  constructor() {
    super();
    this.main = new PIXI.Sprite(theme("BG_MAIN"));
    this.bonus = new PIXI.Sprite(theme("BG_BONUS"));
    for (const s of [this.main, this.bonus]) s.anchor.set(0.5);
    this.bonus.alpha = 0;
    this.addChild(this.main, this.bonus, this.motes);
    for (let i = 0; i < PARTICLES; i++) this.spawn(true);
  }

  /** One drifting mote: rises slowly, sways, fades, and respawns. */
  private spawn(anywhere = false): void {
    const m = new PIXI.Sprite(glowTexture());
    m.anchor.set(0.5);
    m.blendMode = "add";
    m.tint = Math.random() < 0.5 ? 0xffb35c : 0xff7a9a;
    const size = 6 + Math.random() * 14;
    m.scale.set(size / 128);
    m.alpha = 0;
    m.x = (Math.random() * 2 - 1) * this.half.w;
    m.y = anywhere ? (Math.random() * 2 - 1) * this.half.h : this.half.h + 20;
    this.motes.addChild(m);
    const life = 9 + Math.random() * 8;
    gsap.to(m, { alpha: 0.5 + Math.random() * 0.4, duration: 1.5 });
    gsap.to(m, { y: m.y - this.half.h * (0.8 + Math.random()), duration: life, ease: "none" });
    gsap.to(m, { x: m.x + (Math.random() - 0.5) * 160, duration: life / 3, yoyo: true, repeat: 3, ease: "sine.inOut" });
    gsap.to(m, {
      alpha: 0,
      duration: 1.5,
      delay: life - 1.5,
      onComplete: () => {
        gsap.killTweensOf(m);
        m.destroy();
        this.spawn();
      },
    });
  }

  /** Cross-fade to the bonus backdrop (or back). */
  setBonus(on: boolean): void {
    this.fade?.kill();
    this.fade = gsap.to(this.bonus, { alpha: on ? 1 : 0, duration: 0.6 });
  }

  layout(l: Layout): void {
    this.half = { w: l.halfWidth, h: l.halfHeight };
    for (const s of [this.main, this.bonus]) {
      s.scale.set(Math.max((l.halfWidth * 2) / s.texture.width, (l.halfHeight * 2) / s.texture.height));
      s.x = l.portrait ? -portraitShift(s, l) : 0;
    }
  }
}
