/**
 * MultiplierShieldView — the global multiplier as the animator's shield stack
 * (Spine `multiplier`): the front shield shows the current value, the next
 * doublings stand behind it, smaller and fainter.
 *
 * The engine ladder is 1, 2, 4, 8, … (index = drop.step) and has no top; the
 * art has labels up to x16. Above x16 the rig rests on `static_x16` with its
 * baked front label hidden and a text label in slot `label0` instead.
 *
 * Base game: `reset()` every spin. Free spins: one reset for the whole feature.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS } from "../resources/assets";
import { multiplierAt } from "../features/game";
import { audio } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";

const TOP_ART = 16;
const STEP_S = 0.9;

export default class MultiplierShieldView extends PIXI.Container {
  private readonly spine: Spine;
  private readonly valueText: PIXI.Text;
  private step = 0;
  private busy: gsap.core.Tween | null = null;

  constructor() {
    super();
    this.spine = createSpine("multiplier");
    this.spine.state.setAnimation(0, "static_x1", false);
    this.spine.state.setAnimation(1, "idle", true);
    this.valueText = new PIXI.Text({
      text: "",
      style: {
        fontFamily: FONTS.text,
        fontSize: 210,
        fill: 0xf6c94c,
        stroke: { color: 0x5a3608, width: 14, join: "round" },
        dropShadow: { color: 0x000000, alpha: 0.4, blur: 6, distance: 4, angle: Math.PI / 2 },
      },
    });
    this.valueText.anchor.set(0.5);
    this.valueText.visible = false;
    // The slot object draws on top of the slot's own label, so that one is cleared after every pose (animations re-key it).
    this.spine.afterUpdateWorldTransforms = () => {
      if (this.valueText.visible) this.spine.skeleton.findSlot("label0")!.attachment = null;
    };
    this.addChild(this.spine);
  }

  get multiplier(): number {
    return multiplierAt(this.step);
  }

  private wait(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      this.busy = gsap.delayedCall(seconds, () => {
        this.busy = null;
        resolve();
      });
    });
  }

  /** The text label lives in slot `label0` only above x16. */
  private showText(on: boolean): void {
    if (on === this.valueText.visible) return;
    this.valueText.visible = on;
    if (on) this.spine.addSlotObject("label0", this.valueText);
    else this.spine.removeSlotObject(this.valueText);
  }

  private rest(value: number): void {
    this.spine.state.setAnimation(0, `static_x${Math.min(value, TOP_ART)}`, false);
    this.showText(value > TOP_ART);
    this.valueText.text = `x${value}`;
    this.valueText.scale.set(Math.min(1, 340 / Math.max(1, this.valueText.width / this.valueText.scale.x)));
  }

  /** Back to x1 (a new base spin, or the end of free spins). `_jumps` are not shown on this art. */
  reset(_jumps: number[] = []): void {
    this.busy?.kill();
    this.busy = null;
    const from = this.multiplier;
    this.step = 0;
    if (from <= 1) {
      this.rest(1);
      return;
    }
    this.showText(false);
    this.spine.state.setAnimation(0, `reset_from_x${Math.min(from, TOP_ART)}`, false);
  }

  /** Climb to `step` (the server's ladder index after a winning drop); jumped values play faster. */
  async advance(step: number, quick: boolean): Promise<void> {
    if (step <= this.step) return;
    while (this.step < step) {
      this.step++;
      const value = this.multiplier;
      const last = this.step === step;
      const speed = quick ? 3 : last ? 1 : 2;
      if (value <= TOP_ART) {
        this.showText(false);
        const entry = this.spine.state.setAnimation(0, `step_x${value}`, false);
        entry.timeScale = speed;
        audio.play(last ? SFX.upgradeTheMultiplier : SFX.reelStop);
        await this.wait((last ? STEP_S : 0.48) / speed);
      } else {
        this.rest(value);
        const s = this.valueText.scale.x;
        gsap.fromTo(this.valueText.scale, { x: s * 1.6, y: s * 1.6 }, { x: s, y: s, duration: 0.4 / speed, ease: "back.out(3)" });
        audio.play(last ? SFX.upgradeTheMultiplier : SFX.reelStop);
        await this.wait(0.45 / speed);
      }
    }
    this.rest(this.multiplier);
  }

  /** Where the front shield sits (for a spark to fly from). */
  currentGlobal(): PIXI.Point {
    return this.getGlobalPosition();
  }
}
