/**
 * IntroScene — the splash after loading: the logo, the free-spins card, the
 * three features in one line each, the max win and "Tap Anywhere to Continue".
 * `whenContinued()` resolves on the tap / key — the gesture that unlocks audio.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, theme } from "../assets/assets";
import type { Layout } from "../util/Layout";
import LogoView from "../views/LogoView";
import type { Scene } from "./Scene";

const FEATURES = [
  ["CASCADES", "Winning ways leave, symbols fall, and every cascade leaves a Trojan Horse wild behind."],
  ["MULTIPLIER", "x1 · x2 · x4 · x8 · x16 … every winning cascade doubles the shield, with no limit."],
  ["FREE SPINS", "3+ ships: 7 spins, +2 per extra scatter. The multiplier never resets."],
];

export default class IntroScene implements Scene {
  readonly view = new PIXI.Container();
  private readonly background: PIXI.Sprite;
  private readonly logo = new LogoView(620);
  private readonly card: PIXI.Sprite;
  private readonly lines = new PIXI.Container();
  private readonly maxWin: PIXI.Text;
  private readonly tap: PIXI.Text;
  private readonly tweens: gsap.core.Tween[] = [];
  private continued: (() => void) | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === "Space" || e.code === "Enter") this.finish();
  };

  constructor(maxWin: number) {
    this.background = new PIXI.Sprite(theme("BG_MAIN"));
    this.background.anchor.set(0.5);
    const dim = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill({ color: 0x000000, alpha: 0.45 });
    this.card = new PIXI.Sprite(theme("CARD_FS"));
    this.card.anchor.set(0.5);
    this.card.scale.set(440 / this.card.texture.height);

    const text = (value: string, size: number, fill: number, width: number, align: "left" | "center" = "left"): PIXI.Text =>
      new PIXI.Text({
        text: value,
        style: { fontSize: size, align, wordWrap: true, wordWrapWidth: width, fontFamily: FONTS.text, fontWeight: "bold", fill, stroke: { color: 0x0d0a26, width: 5, join: "round" } },
      });
    FEATURES.forEach(([title, body], i) => {
      const t = text(title, 34, 0xffd84a, 560);
      t.y = i * 120;
      const b = text(body, 25, 0xffffff, 560);
      b.y = i * 120 + 40;
      this.lines.addChild(t, b);
    });
    this.maxWin = text(`Win up to ${maxWin.toLocaleString("en-US")}x your bet!`, 52, 0xfad035, 1400, "center");
    this.maxWin.anchor.set(0.5);
    this.tap = text("Tap Anywhere to Continue", 36, 0xffffff, 1400, "center");
    this.tap.anchor.set(0.5);
    this.tweens.push(gsap.to(this.tap, { alpha: 0.4, duration: 0.8, yoyo: true, repeat: -1 }));
    this.tweens.push(gsap.to(this.card, { y: "-=8", duration: 1.6, yoyo: true, repeat: -1, ease: "sine.inOut" }));

    this.view.addChild(this.background, dim, this.logo, this.card, this.lines, this.maxWin, this.tap);
    this.view.eventMode = "static";
    this.view.hitArea = new PIXI.Rectangle(-4096, -4096, 8192, 8192);
    this.view.on("pointertap", () => this.finish());
    window.addEventListener("keydown", this.onKey);
  }

  whenContinued(): Promise<void> {
    return new Promise((resolve) => {
      this.continued = resolve;
    });
  }

  private finish(): void {
    const resolve = this.continued;
    this.continued = null;
    resolve?.();
  }

  layout(l: Layout): void {
    const t = this.background.texture;
    this.background.scale.set(Math.max((l.halfWidth * 2) / t.width, (l.halfHeight * 2) / t.height));
    gsap.killTweensOf(this.card);
    if (l.portrait) {
      this.logo.position.set(0, -690);
      this.logo.scale.set(1);
      this.card.position.set(0, -250);
      this.lines.position.set(-280, 30);
      this.lines.scale.set(1);
      this.maxWin.position.set(0, 520);
      this.tap.position.set(0, 680);
    } else {
      this.logo.position.set(-430, -250);
      this.logo.scale.set(0.8);
      this.card.position.set(-430, 160);
      this.card.scale.set(330 / this.card.texture.height);
      this.lines.position.set(-80, -270);
      this.lines.scale.set(1);
      this.maxWin.position.set(200, 220);
      this.tap.position.set(0, 420);
    }
    this.tweens.push(gsap.to(this.card, { y: "-=8", duration: 1.6, yoyo: true, repeat: -1, ease: "sine.inOut" }));
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    this.continued = null;
    for (const t of this.tweens) t.kill();
    gsap.killTweensOf(this.card);
    this.logo.dispose();
  }
}
