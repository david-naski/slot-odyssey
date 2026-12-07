/**
 * WinTitles — the BIG / SUPER / MEGA title chain of the win celebration.
 *
 * PLACEHOLDER: the title art is still being made (art T3 round 9, animator T6).
 * Until then the titles are gold text with rays, driven with the same calls the
 * Spine version will take (Gannicus `wins` rig: `<tier>WinShow / Loop / Hide`):
 * when the rig arrives, implement these three methods on it — WinPresenter does
 * not change.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../assets/assets";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";

export type TitleTier = "big" | "super" | "mega";
const TEXT: Record<TitleTier, string> = { big: "BIG WIN", super: "SUPER WIN", mega: "MEGA WIN" };
const COLOR: Record<TitleTier, number> = { big: 0xffd76a, super: 0xffb43c, mega: 0xff8a2a };
/** When each later title takes over, as a share of the count-up. */
const AT: Record<TitleTier, number> = { big: 0, super: 0.35, mega: 0.65 };

/** Rotating light rays (code-drawn), shared with the bonus popups. */
export function buildRays(color = 0xffe2a0): PIXI.Graphics {
  const g = new PIXI.Graphics();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = a0 + Math.PI / n / 1.4;
    g.moveTo(0, 0).lineTo(Math.cos(a0) * 900, Math.sin(a0) * 900).lineTo(Math.cos(a1) * 900, Math.sin(a1) * 900).closePath();
  }
  return g.fill({ color, alpha: 0.16 });
}

export default class WinTitles extends PIXI.Container {
  private readonly rays = buildRays();
  private readonly text: PIXI.Text;
  private chain: gsap.core.Timeline | null = null;
  private spin: gsap.core.Tween | null = null;
  private current: TitleTier | null = null;
  private final: TitleTier = "big";

  constructor() {
    super();
    this.text = new PIXI.Text({
      text: "",
      style: {
        fontFamily: FONTS.text,
        fontSize: 150,
        fill: 0xffd76a,
        stroke: { color: 0x4a2a06, width: 16, join: "round" },
        dropShadow: { color: 0x000000, alpha: 0.55, blur: 10, distance: 8, angle: Math.PI / 2 },
        letterSpacing: 6,
      },
    });
    this.text.anchor.set(0.5);
    this.addChild(this.rays, this.text);
    this.visible = false;
  }

  /** Show BIG and climb to `final` over `countS` seconds (the count-up). */
  play(final: TitleTier, countS: number): void {
    this.stop();
    this.final = final;
    this.visible = true;
    this.alpha = 1;
    const tiers: TitleTier[] = final === "big" ? ["big"] : final === "super" ? ["big", "super"] : ["big", "super", "mega"];
    this.chain = gsap.timeline();
    for (const t of tiers) this.chain.call(() => this.showTier(t), [], AT[t] * countS);
    this.spin = gsap.to(this.rays, { angle: "+=360", duration: 14, ease: "none", repeat: -1 });
  }

  /** Skip: straight to the final title. */
  jumpToFinal(): void {
    this.chain?.kill();
    this.chain = null;
    if (this.current !== this.final) this.showTier(this.final);
  }

  hide(): Promise<void> {
    this.chain?.kill();
    this.chain = null;
    return new Promise((resolve) =>
      gsap.to(this, {
        alpha: 0,
        duration: 0.4,
        onComplete: () => {
          this.stop();
          resolve();
        },
      }),
    );
  }

  private showTier(t: TitleTier): void {
    this.current = t;
    this.text.text = TEXT[t];
    this.text.style.fill = COLOR[t];
    gsap.killTweensOf(this.text.scale);
    gsap.fromTo(this.text.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: 0.55, ease: "back.out(2.2)" });
    gsap.to(this.text.scale, { x: 1.05, y: 1.05, duration: 0.8, ease: "sine.inOut", yoyo: true, repeat: -1, delay: 0.55 });
    audio.play(t === "big" ? SFX.swordHit : SFX.swordBattle);
  }

  private stop(): void {
    this.chain?.kill();
    this.chain = null;
    this.spin?.kill();
    this.spin = null;
    gsap.killTweensOf(this.text.scale);
    gsap.killTweensOf(this);
    this.current = null;
    this.visible = false;
  }
}
