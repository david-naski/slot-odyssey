/**
 * WinPresenter — the generic round-win celebration (Gannicus tiers and timings), by `odd` (win / bet):
 *
 *   < 1x   static amount (1 s)
 *   < 10x  count-up (3 s)
 *   < 20x  BIG WIN   (6 s count, coins)
 *   < 40x  SUPER WIN (10 s, BIG → SUPER)
 *   else   MEGA WIN  (18 s, BIG → SUPER → MEGA)
 *
 * `show()` resolves when the celebration is over; `skip()` (stop button or a
 * screen tap) jumps the count to the final amount and the titles to the final
 * tier; the amount then holds for HOLD_S before hiding. Music is ducked.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../resources/assets";
import { audio, type SoundHandle } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import { wait } from "../util/timing";
import CoinParticles from "./CoinParticles";
import WinTitles, { type TitleTier } from "./WinTitles";

const FONT_SMALL = 30;
const FONT_BIG = 40;
const TITLE_Y = -90;
const WIN_SCALE = 1.3;
/** Lifts the scaled title + amount so the amount clears the control bar. */
const LIFT = -110;
const LABEL_Y_TITLED = 255;
const COINS_Y = 150;
const HOLD_S = 1.5;
const HOLD_SMALL_S = 1;
const COUNT_S = [3, 6, 10, 18];

export const enum WinTier {
  Static = 0,
  Counter = 1,
  Big = 2,
  Super = 3,
  Mega = 4,
}

export function winTierFor(odd: number): WinTier {
  if (odd < 1) return WinTier.Static;
  if (odd < 10) return WinTier.Counter;
  if (odd < 20) return WinTier.Big;
  if (odd < 40) return WinTier.Super;
  return WinTier.Mega;
}

export default class WinPresenter extends PIXI.Container {
  private readonly dark: PIXI.Graphics;
  private readonly coins: CoinParticles;
  private readonly titles = new WinTitles();
  private readonly amountBox = new PIXI.Container();
  private readonly amountText: PIXI.BitmapText;
  /** A line under the amount, e.g. MAX WIN REACHED. */
  private readonly noteText: PIXI.Text;

  private tier: WinTier = WinTier.Static;
  private prize = 0;
  private skipped = false;
  private showing = false;
  private countTween: gsap.core.Tween | null = null;
  private handles: SoundHandle[] = [];

  constructor() {
    super();
    this.dark = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill(0x000000);
    this.dark.alpha = 0.7;
    this.coins = new CoinParticles(100);
    this.titles.position.set(0, TITLE_Y * WIN_SCALE + LIFT);
    this.amountBox.scale.set(WIN_SCALE);
    this.amountBox.y = LIFT;
    this.amountText = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: FONT_SMALL } });
    this.amountText.anchor.set(0.5);
    this.noteText = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: 50, fill: 0xffd75a, stroke: { color: 0x2a1604, width: 7, join: "round" } },
    });
    this.noteText.anchor.set(0.5, 0);
    this.amountBox.addChild(this.amountText, this.noteText);
    this.addChild(this.dark, this.coins, this.titles, this.amountBox);
    this.setVisible(false);
  }

  layout(l: Layout): void {
    this.titles.scale.set((l.portrait ? 0.8 : 0.7) * WIN_SCALE);
  }

  get isShowing(): boolean {
    return this.showing;
  }

  private setVisible(on: boolean): void {
    this.dark.visible = on;
    this.amountBox.visible = on;
  }

  private tierName(tier: WinTier): TitleTier {
    return tier === WinTier.Big ? "big" : tier === WinTier.Super ? "super" : "mega";
  }

  /** Present `prize` for a round whose win/bet ratio is `odd`. */
  async show(prize: number, odd: number, note = ""): Promise<void> {
    this.skipped = false;
    this.showing = true;
    this.prize = prize;
    this.tier = winTierFor(odd);
    audio.duckMusic();
    this.setVisible(true);
    this.amountText.y = 0;
    this.amountText.style.fontSize = FONT_SMALL;
    this.noteText.text = note;
    this.noteText.visible = !!note;

    switch (this.tier) {
      case WinTier.Static: {
        this.handles.push(audio.play(SFX.winSmall));
        this.amountText.text = fmtPlain(prize);
        this.placeNote();
        await wait(HOLD_SMALL_S);
        break;
      }
      case WinTier.Counter: {
        this.handles.push(audio.play(SFX.winNormal));
        this.amountText.style.fontSize = FONT_BIG;
        this.placeNote();
        await this.countUp(COUNT_S[0]);
        await wait(HOLD_SMALL_S);
        this.stopHandles();
        audio.play(SFX.winNormalEnd);
        break;
      }
      default: {
        const count = COUNT_S[this.tier - 1];
        this.handles.push(audio.play(this.tier === WinTier.Big ? SFX.winBig : this.tier === WinTier.Super ? SFX.winSuper : SFX.winMega));
        this.handles.push(audio.play(SFX.coinLoop));
        if (this.tier !== WinTier.Big) this.handles.push(audio.play(SFX.crowdChantingLoop));
        this.coins.start(0, COINS_Y, 100);
        this.amountText.y = LABEL_Y_TITLED;
        this.amountText.style.fontSize = FONT_BIG;
        this.placeNote();
        this.titles.play(this.tierName(this.tier), count);
        if (this.skipped) this.titles.jumpToFinal();
        await this.countUp(count);
        await wait(HOLD_S);
        this.stopHandles();
        audio.play(this.tier === WinTier.Big ? SFX.winBigEnd : this.tier === WinTier.Super ? SFX.winSuperEnd : SFX.winMegaEnd);
        this.coins.stop();
        await this.titles.hide();
        break;
      }
    }

    this.stopHandles();
    audio.unduckMusic();
    this.setVisible(false);
    this.showing = false;
  }

  /** The note sits under the amount. The win font draws far taller than its font size, so the offset is a multiple of it. */
  private placeNote(): void {
    this.noteText.y = this.amountText.y + this.amountText.style.fontSize * 3.8;
  }

  private countUp(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      const obj = { v: 0 };
      this.amountText.text = fmtPlain(0);
      this.countTween = gsap.to(obj, {
        v: this.prize,
        duration: seconds,
        ease: "none",
        onUpdate: () => {
          this.amountText.text = fmtPlain(obj.v);
        },
        onComplete: () => {
          this.countTween = null;
          this.amountText.text = fmtPlain(this.prize);
          resolve();
        },
      });
      if (this.skipped) this.countTween.progress(1);
    });
  }

  private stopHandles(): void {
    for (const h of this.handles) h.stop();
    this.handles = [];
  }

  /** Stop button / screen tap: final amount and final title now; `show()` then holds and hides. */
  skip(): void {
    if (!this.showing || this.skipped) return;
    this.skipped = true;
    this.countTween?.progress(1);
    if (this.tier >= WinTier.Big) this.titles.jumpToFinal();
  }
}
