/**
 * IntroScene — the splash after loading: the logo, the four features (each a
 * picture, a title and one line), the max win and "Tap Anywhere to Continue".
 * `whenContinued()` resolves on the tap / key — the gesture that unlocks audio.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, createSpine, glowTexture, theme } from "../resources/assets";
import type { Layout } from "../util/Layout";
import LogoView from "../views/LogoView";
import { portraitShift } from "../views/BackgroundView";
import type { Scene } from "./Scene";

const VISUAL_H = 250;
const FEATURES: [string, string][] = [
  ["MULTIPLIER", "Every winning cascade doubles it: x2, x4, x8 … no limit."],
  ["ODYSSEUS", "An Odysseus win leaves a second wild in the cascade."],
  ["ATHENA", "An Athena win upgrades the multiplier one more step."],
  ["FREE SPINS", "3 scatters trigger free spins. The multiplier never resets."],
];

/** Fits `view` into a VISUAL_H tall box centred on the origin. */
function fit(view: PIXI.Container, height = VISUAL_H): PIXI.Container {
  const box = new PIXI.Container();
  box.addChild(view);
  const b = view.getLocalBounds();
  const k = height / Math.max(1, b.height);
  view.scale.set(k);
  view.position.set(-(b.x + b.width / 2) * k, -(b.y + b.height / 2) * k);
  return box;
}

/** The shield stack: sized by the front shield's width and stood on the box bottom, so the doublings rise above. */
function shieldVisual(): PIXI.Container {
  const spine = createSpine("multiplier");
  spine.state.setAnimation(0, "static_x4", false);
  spine.state.setAnimation(1, "idle", true);
  spine.update(0);
  const box = new PIXI.Container();
  box.addChild(spine);
  const b = spine.getLocalBounds();
  const k = 230 / Math.max(1, b.width);
  spine.scale.set(k);
  spine.position.set(-(b.x + b.width / 2) * k, VISUAL_H / 2 - (b.y + b.height) * k);
  return box;
}

/** One hero medallion; the glow is added after the fit so it does not shrink the icon. */
function heroVisual(hero: number, tweens: gsap.core.Tween[]): PIXI.Container {
  const box = fit(new PIXI.Sprite(theme(`ICON_H${hero}`)), 215);
  const glow = new PIXI.Sprite(glowTexture());
  glow.anchor.set(0.5);
  glow.blendMode = "add";
  glow.tint = 0xff9a1a;
  glow.scale.set(2.6);
  glow.alpha = 0.55;
  box.addChildAt(glow, 0);
  tweens.push(gsap.to(glow, { alpha: 0.9, duration: 1.1, yoyo: true, repeat: -1, ease: "sine.inOut" }));
  return box;
}

function cardVisual(): PIXI.Container {
  return fit(new PIXI.Sprite(theme("CARD_FS")));
}

export default class IntroScene implements Scene {
  readonly view = new PIXI.Container();
  private readonly background: PIXI.Sprite;
  private readonly logo = new LogoView(620);
  private readonly sections: { visual: PIXI.Container; title: PIXI.Text; body: PIXI.Text }[] = [];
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
    const dim = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill({ color: 0x000000, alpha: 0.5 });

    const text = (value: string, size: number, fill: number, width: number): PIXI.Text =>
      new PIXI.Text({
        text: value,
        style: { fontSize: size, align: "center", wordWrap: true, wordWrapWidth: width, fontFamily: FONTS.text, fontWeight: "bold", fill, stroke: { color: 0x0d0a26, width: 5, join: "round" } },
      });
    const visuals = [shieldVisual(), heroVisual(1, this.tweens), heroVisual(2, this.tweens), cardVisual()];
    this.view.addChild(this.background, dim, this.logo);
    FEATURES.forEach(([title, body], i) => {
      const t = text(title, 40, 0xffd84a, 520);
      const b = text(body, 27, 0xffffff, 460);
      this.sections.push({ visual: visuals[i], title: t, body: b });
      this.view.addChild(visuals[i], t, b);
      this.tweens.push(gsap.to(visuals[i].pivot, { y: 8, duration: 1.6, yoyo: true, repeat: -1, ease: "sine.inOut", delay: i * 0.4 }));
    });
    this.maxWin = text(`Win up to ${maxWin.toLocaleString("en-US")}x your bet!`, 52, 0xfad035, 1400);
    this.maxWin.anchor.set(0.5);
    this.tap = text("Tap Anywhere to Continue", 36, 0xffffff, 1400);
    this.tap.anchor.set(0.5);
    this.tweens.push(gsap.to(this.tap, { alpha: 0.4, duration: 0.8, yoyo: true, repeat: -1 }));

    this.view.addChild(this.maxWin, this.tap);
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
    this.background.x = l.portrait ? -portraitShift(this.background, l) : 0;
    if (l.portrait) {
      // One row per feature: picture left, title + line right.
      this.logo.position.set(0, -650);
      this.logo.scale.set(0.58);
      this.sections.forEach(({ visual, title, body }, i) => {
        const y = -350 + i * 265;
        visual.position.set(-270, y);
        visual.scale.set(0.8);
        for (const txt of [title, body]) {
          txt.anchor.set(0, 0.5);
          txt.style.align = "left";
          txt.style.wordWrapWidth = 540;
        }
        title.style.fontSize = 48;
        body.style.fontSize = 34;
        title.position.set(-90, y - 60);
        body.position.set(-90, y + 30);
      });
      this.maxWin.position.set(0, 640);
      this.tap.position.set(0, 780);
    } else {
      // One column per feature: picture, title, line.
      this.logo.position.set(0, -390);
      this.logo.scale.set(0.62);
      this.sections.forEach(({ visual, title, body }, i) => {
        const x = (i - 1.5) * Math.min(440, l.halfWidth * 0.47);
        visual.position.set(x, -45);
        visual.scale.set(1);
        for (const txt of [title, body]) {
          txt.anchor.set(0.5, 0);
          txt.style.align = "center";
          txt.style.wordWrapWidth = 390;
        }
        title.style.fontSize = 40;
        body.style.fontSize = 26;
        title.position.set(x, 105);
        body.position.set(x, 160);
      });
      this.maxWin.position.set(0, 320);
      this.tap.position.set(0, 420);
    }
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    this.continued = null;
    for (const t of this.tweens) t.kill();
    this.logo.dispose();
  }
}
