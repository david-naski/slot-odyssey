/**
 * The two bonus popups, both screen-centred overlays owned by the game scene:
 *
 *   BonusIntroView  the free-spins card (CARD_FS) with what the bonus does.
 *   TotalWinView    the TOTAL WIN title with the bonus win counting up.
 *
 * PLACEHOLDERS until the popup / total-win art (art T3 round 9, animator T6):
 * the card is the scatter tile and the TOTAL WIN title is gold text.
 *
 * `show()` resolves once the popup is fully in (the state then waits for a
 * tap); `hide()` resolves once it is gone; `hideNow()` is the idempotent
 * teardown a state calls from `exit()`.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, glowTexture, theme } from "../assets/assets";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import { buildRays } from "./WinTitles";

const TAP_STYLE: Partial<PIXI.TextStyleOptions> = {
  fontSize: 34,
  align: "center",
  fontFamily: FONTS.text,
  fontWeight: "bold",
  fill: 0xffffff,
  stroke: { color: 0x000000, width: 5, join: "round" },
};

function darkLayer(): PIXI.Graphics {
  const g = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill(0x000000);
  g.alpha = 0.72;
  return g;
}

export class BonusIntroView extends PIXI.Container {
  private readonly box = new PIXI.Container();
  private readonly rays = buildRays();
  private readonly card = new PIXI.Sprite();
  private readonly heading: PIXI.Text;
  private readonly body: PIXI.Text;
  private readonly tap: PIXI.Text;
  private tween: gsap.core.Tween | null = null;
  private spin: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.card.anchor.set(0.5);
    this.card.position.set(-260, 0);
    this.rays.position.copyFrom(this.card.position);
    this.heading = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontWeight: "bold", fontSize: 64, fill: 0xffd84a, align: "left", stroke: { color: 0x3a0d05, width: 8, join: "round" } },
    });
    this.heading.anchor.set(0, 0.5);
    this.heading.position.set(30, -190);
    this.body = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 32, fill: 0xffffff, align: "left", wordWrap: true, wordWrapWidth: 560, lineHeight: 44, stroke: { color: 0x000000, width: 4, join: "round" } },
    });
    this.body.anchor.set(0, 0);
    this.body.position.set(30, -120);
    this.tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    this.tap.anchor.set(0.5);
    this.tap.position.set(0, 400);
    this.box.addChild(this.rays, this.card, this.heading, this.body, this.tap);
    this.addChild(darkLayer(), this.box);
    this.visible = false;
  }

  layout(l: Layout): void {
    if (l.portrait) {
      this.box.scale.set(1.05);
      this.card.position.set(0, -440);
      this.heading.anchor.set(0.5, 0.5);
      this.heading.position.set(0, 0);
      this.body.anchor.set(0.5, 0);
      this.body.style.align = "center";
      this.body.position.set(0, 60);
      this.tap.position.set(0, 470);
    } else {
      this.box.scale.set(1);
      this.card.position.set(-260, 0);
      this.heading.anchor.set(0, 0.5);
      this.heading.position.set(30, -190);
      this.body.anchor.set(0, 0);
      this.body.style.align = "left";
      this.body.position.set(30, -120);
      this.tap.position.set(0, 400);
    }
    this.rays.position.copyFrom(this.card.position);
  }

  show(cardArt: string, name: string, body: string, color: number): Promise<void> {
    this.hideNow();
    this.card.texture = theme(cardArt);
    this.card.scale.set(560 / this.card.texture.height);
    this.heading.text = name;
    this.heading.style.fill = color;
    this.body.text = body;
    this.visible = true;
    this.alpha = 0;
    this.spin = gsap.to(this.rays, { angle: "+=360", duration: 18, ease: "none", repeat: -1 });
    const s = this.card.scale.x;
    gsap.fromTo(this.card.scale, { x: s * 0.4, y: s * 0.4 }, { x: s, y: s, duration: 0.55, ease: "back.out(1.8)" });
    gsap.fromTo(this.card, { angle: -8 }, { angle: 0, duration: 0.55, ease: "back.out(2)" });
    gsap.fromTo(this.tap, { alpha: 0.4 }, { alpha: 1, duration: 0.7, yoyo: true, repeat: -1 });
    return new Promise((resolve) => {
      this.tween = gsap.to(this, { alpha: 1, duration: 0.35, onComplete: resolve });
    });
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    this.tween?.kill();
    return new Promise((resolve) => {
      this.tween = gsap.to(this, {
        alpha: 0,
        duration: 0.3,
        onComplete: () => {
          this.hideNow();
          resolve();
        },
      });
    });
  }

  hideNow(): void {
    this.tween?.kill();
    this.tween = null;
    this.spin?.kill();
    this.spin = null;
    gsap.killTweensOf(this.tap);
    this.visible = false;
  }
}

const COUNT_S = 2.5;

export class TotalWinView extends PIXI.Container {
  private readonly dark = darkLayer();
  private readonly box = new PIXI.Container();
  private readonly rays = buildRays(0xffc04a);
  private readonly halo: PIXI.Sprite;
  private readonly banner: PIXI.Text;
  private readonly amount: PIXI.BitmapText;
  private readonly extra: PIXI.Text;
  private readonly tap: PIXI.Text;
  private count: gsap.core.Tween | null = null;
  private timer: gsap.core.Tween | null = null;
  private spin: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.halo = new PIXI.Sprite(glowTexture());
    this.halo.anchor.set(0.5);
    this.halo.tint = 0xffb347;
    this.halo.blendMode = "add";
    this.halo.scale.set(8);
    this.halo.alpha = 0.5;
    this.banner = new PIXI.Text({
      text: "TOTAL WIN",
      style: { fontFamily: FONTS.text, fontSize: 140, fill: 0xffd76a, letterSpacing: 6, stroke: { color: 0x4a2a06, width: 16, join: "round" }, dropShadow: { color: 0x000000, alpha: 0.55, blur: 10, distance: 8, angle: Math.PI / 2 } },
    });
    this.banner.anchor.set(0.5);
    this.banner.y = -60;
    this.amount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: 30 } });
    this.amount.anchor.set(0.5);
    this.amount.scale.set(2.1);
    this.amount.y = 140;
    this.extra = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontWeight: "bold", fontSize: 30, fill: 0xffe9a8, align: "center", stroke: { color: 0x000000, width: 5, join: "round" } },
    });
    this.extra.anchor.set(0.5, 0);
    this.extra.y = 240;
    this.tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    this.tap.anchor.set(0.5);
    this.tap.y = 470;
    this.box.addChild(this.rays, this.halo, this.banner, this.amount, this.extra, this.tap);
    this.addChild(this.dark, this.box);
    this.visible = false;
  }

  layout(l: Layout): void {
    this.box.scale.set(l.portrait ? 1.15 : 0.95);
    this.box.y = l.portrait ? -80 : -20;
  }

  /** Plays in and counts up to `total`; `lines` (jackpots won) show under it. Resolves when the count has finished. */
  show(total: number, lines: string[] = []): Promise<void> {
    this.hideNow();
    this.visible = true;
    this.alpha = 1;
    this.tap.visible = false;
    this.extra.text = lines.join("\n");
    this.amount.text = fmtPlain(0);
    this.spin = gsap.to(this.rays, { angle: "+=360", duration: 16, ease: "none", repeat: -1 });
    const s = this.banner.scale.x;
    gsap.fromTo(this.banner.scale, { x: s * 0.3, y: s * 0.3 }, { x: s, y: s, duration: 0.6, ease: "back.out(2)" });
    return new Promise((resolve) => {
      const obj = { v: 0 };
      this.count = gsap.to(obj, {
        v: total,
        duration: COUNT_S,
        delay: 0.5,
        ease: "power1.out",
        onUpdate: () => {
          this.amount.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          this.amount.text = fmtPlain(total);
          gsap.fromTo(this.amount.scale, { x: 2.6, y: 2.6 }, { x: 2.1, y: 2.1, duration: 0.4, ease: "back.out(2)" });
          this.tap.visible = true;
          resolve();
        },
      });
    });
  }

  /** Jump the count to its end (a tap during the count). */
  skip(): void {
    this.count?.progress(1);
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    this.tap.visible = false;
    return new Promise((resolve) => {
      this.timer = gsap.to(this, {
        alpha: 0,
        duration: 0.4,
        onComplete: () => {
          this.hideNow();
          resolve();
        },
      });
    });
  }

  hideNow(): void {
    this.count?.kill();
    this.count = null;
    this.timer?.kill();
    this.timer = null;
    this.spin?.kill();
    this.spin = null;
    this.visible = false;
  }
}
