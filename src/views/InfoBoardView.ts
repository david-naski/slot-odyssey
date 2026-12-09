/**
 * InfoBoardView — the slim board above the panel: one feature tip at a time
 * (they rotate every TIP_S seconds). A hero icon lighting jumps to that hero's tip.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, theme } from "../resources/assets";
import type HeroIconsView from "./HeroIconsView";

const BOARD_W = 760;
const TIP_S = 6;
const TIP_Y = 2;
const TIP_MAX_W = BOARD_W - 110;
const TIPS = ["ODYSSEUS WIN ADDS A SECOND WILD", "ATHENA WIN UPGRADES THE MULTIPLIER ONE MORE STEP", "LAND 3 SCATTERS FOR FREE SPINS", "MULTIPLIER NEVER RESETS IN FREE SPINS"];
/** TIPS index of each hero icon's tip. */
const HERO_TIP = [0, 1];

export default class InfoBoardView extends PIXI.Container {
  private readonly tip: PIXI.Text;
  /** The board art's height in board units. */
  readonly boardH: number;
  private index = 0;
  private timer: gsap.core.Tween | null = null;

  constructor(heroes: HeroIconsView) {
    super();
    const board = new PIXI.Sprite(theme("INFO_BOARD"));
    board.anchor.set(0.5);
    board.scale.set(BOARD_W / board.texture.width);
    this.boardH = board.height;
    this.tip = new PIXI.Text({
      text: "",
      style: {
        fontFamily: FONTS.text,
        fontSize: 34,
        fill: 0xffd75a,
        letterSpacing: 1,
        stroke: { color: 0x2a1604, width: 5, join: "round" },
        dropShadow: { color: 0x000000, alpha: 0.5, blur: 4, distance: 2, angle: Math.PI / 2 },
      },
    });
    this.tip.anchor.set(0.5);
    this.tip.y = TIP_Y;
    this.addChild(board, this.tip);
    this.showTip(0, true);
    this.schedule();
    heroes.onLit = (i) => {
      if (this.index === HERO_TIP[i]) return;
      this.timer?.kill();
      this.showTip(HERO_TIP[i]);
      this.schedule();
    };
  }

  private showTip(i: number, instant = false): void {
    this.index = i;
    const set = (): void => {
      this.tip.text = TIPS[i];
      this.tip.scale.set(1);
      this.tip.scale.set(Math.min(1, TIP_MAX_W / Math.max(1, this.tip.width)));
    };
    gsap.killTweensOf(this.tip);
    if (instant) {
      set();
      this.tip.alpha = 1;
      this.tip.y = TIP_Y;
      return;
    }
    gsap.to(this.tip, {
      alpha: 0,
      y: TIP_Y - 10,
      duration: 0.3,
      ease: "power1.in",
      onComplete: () => {
        set();
        gsap.fromTo(this.tip, { alpha: 0, y: TIP_Y + 12 }, { alpha: 1, y: TIP_Y, duration: 0.4, ease: "power2.out" });
      },
    });
  }

  private schedule(): void {
    this.timer = gsap.delayedCall(TIP_S, () => {
      this.showTip((this.index + 1) % TIPS.length);
      this.schedule();
    });
  }

  override destroy(options?: PIXI.DestroyOptions | boolean): void {
    this.timer?.kill();
    super.destroy(options);
  }
}
