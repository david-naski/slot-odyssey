/**
 * HeroIconsView — the H1 (Odysseus) / H2 (Athena) medallions under the panel. A hero's icon
 * lights up the first time that hero pays in the current chain (base spin) or
 * feature (free spins). playDrops plays its power (H1: a second wild, H2: one more
 * multiplier step) in the same cascade and then `resetIcon()`s it.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { glowTexture, theme } from "../resources/assets";
import { audio } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";

export const HERO_SYMBOLS = ["1", "2"] as const;
export const H1 = 0;
export const H2 = 1;
const ICON_W = 150;
const GAP = 34;
/** Gap during free spins: room for the sun counter between the two medallions. */
export const FS_GAP = 210;
/** The medallion ring is as wide as the art; crests rise above it, so the ring centre sits ICON_W / 2 above the bottom. */
const RING_FROM_BOTTOM = 0.5;

class HeroIcon extends PIXI.Container {
  private readonly dark: PIXI.Sprite;
  private readonly lit: PIXI.Sprite;
  private readonly flash: PIXI.Sprite;
  private readonly glow: PIXI.Sprite;
  private readonly rays: PIXI.Sprite;
  active = false;

  constructor(index: number) {
    super();
    const art = (name: string): PIXI.Sprite => {
      const s = new PIXI.Sprite(theme(name));
      const k = ICON_W / s.texture.width;
      s.anchor.set(0.5, 1 - (RING_FROM_BOTTOM * s.texture.width) / s.texture.height);
      s.scale.set(k);
      return s;
    };
    this.glow = new PIXI.Sprite(glowTexture());
    this.glow.anchor.set(0.5);
    this.glow.blendMode = "add";
    this.glow.tint = 0xff9a1a;
    this.glow.alpha = 0;
    this.rays = new PIXI.Sprite(glowTexture());
    this.rays.anchor.set(0.5);
    this.rays.blendMode = "add";
    this.rays.tint = 0xfff0b0;
    this.rays.alpha = 0;
    this.dark = art(`ICON_H${index + 1}_OFF`);
    this.lit = art(`ICON_H${index + 1}`);
    this.lit.alpha = 0;
    this.flash = art(`ICON_H${index + 1}`);
    this.flash.blendMode = "add";
    this.flash.alpha = 0;
    this.addChild(this.glow, this.rays, this.dark, this.lit, this.flash);
  }

  activate(quick: boolean): void {
    if (this.active) return;
    this.active = true;
    const d = quick ? 0.35 : 1;
    const k = this.lit.scale.x;
    gsap.killTweensOf([this.lit, this.lit.scale, this.flash, this.glow, this.glow.scale, this.rays, this.rays.scale, this.scale]);
    gsap.to(this.lit, { alpha: 1, duration: 0.15 * d });
    gsap.fromTo(this.lit.scale, { x: k * 1.45, y: k * 1.45 }, { x: k, y: k, duration: 0.55 * d, ease: "back.out(2.6)" });
    gsap.fromTo(this.flash, { alpha: 1 }, { alpha: 0, duration: 0.6 * d, ease: "power2.in" });
    gsap.fromTo(this.rays, { alpha: 1 }, { alpha: 0, duration: 0.7 * d, ease: "power2.out" });
    gsap.fromTo(this.rays.scale, { x: 0.6, y: 0.6 }, { x: 4.2, y: 4.2, duration: 0.7 * d, ease: "power2.out" });
    gsap.fromTo(this.scale, { x: 1, y: 1 }, { x: 1.08, y: 1.08, duration: 0.12 * d, yoyo: true, repeat: 1 });
    gsap.fromTo(this.glow, { alpha: 0 }, { alpha: 0.85, duration: 0.3 * d });
    this.glow.scale.set(2.6);
    gsap.to(this.glow.scale, { x: 3.1, y: 3.1, duration: 0.9, yoyo: true, repeat: -1, ease: "sine.inOut", delay: 0.3 * d });
  }

  /** Back to the passive look; `instant` skips the fade (a new round starting). */
  deactivate(instant: boolean): void {
    if (!this.active) return;
    this.active = false;
    const k = this.dark.scale.x;
    gsap.killTweensOf([this.lit, this.lit.scale, this.flash, this.glow, this.glow.scale, this.rays, this.rays.scale, this.scale]);
    this.lit.scale.set(k);
    this.scale.set(1);
    this.flash.alpha = 0;
    this.rays.alpha = 0;
    if (instant) {
      this.lit.alpha = 0;
      this.glow.alpha = 0;
      return;
    }
    gsap.to([this.lit, this.glow], { alpha: 0, duration: 0.45, ease: "power1.out" });
  }
}

export default class HeroIconsView extends PIXI.Container {
  private readonly icons: HeroIcon[];
  /** Called with each icon index that lights (the info board shows that hero's tip). */
  onLit: ((index: number) => void) | null = null;

  constructor() {
    super();
    this.icons = HERO_SYMBOLS.map((_, i) => {
      const icon = new HeroIcon(i);
      icon.x = (i - (HERO_SYMBOLS.length - 1) / 2) * (ICON_W + GAP);
      this.addChild(icon);
      return icon;
    });
  }

  /** Moves the medallions apart (free spins) or back together. */
  spread(on: boolean): void {
    const gap = on ? FS_GAP : GAP;
    this.icons.forEach((icon, i) => {
      gsap.to(icon, { x: (i - (HERO_SYMBOLS.length - 1) / 2) * (ICON_W + gap), duration: 0.5, ease: "power2.inOut" });
    });
  }

  /** Lights the icons of the heroes in `symbols` that are still dark; returns the indexes that lit. */
  activate(symbols: readonly string[], quick: boolean): number[] {
    const lit: number[] = [];
    HERO_SYMBOLS.forEach((id, i) => {
      if (!symbols.includes(id) || this.icons[i].active) return;
      this.icons[i].activate(quick);
      lit.push(i);
    });
    if (lit.length) audio.play(SFX.wildBonus);
    for (const i of lit) this.onLit?.(i);
    return lit;
  }

  /** One hero's power has played: its icon goes dark. */
  resetIcon(index: number): void {
    this.icons[index].deactivate(false);
  }

  reset(instant = false): void {
    for (const icon of this.icons) icon.deactivate(instant);
  }

  /** The centre of icon `index`'s medallion. */
  iconGlobal(index: number): PIXI.Point {
    return this.icons[index].getGlobalPosition();
  }
}
