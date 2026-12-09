/**
 * The two bonus popups, screen-centred overlays owned by the game scene, both on
 * the animator's Spine rigs (T6):
 *
 *   BonusIntroView  `bonus_intro`: drapes + tablet + FREE SPINS; client text in
 *                   slots `text_body` / `text_count`.
 *   TotalWinView    `total_win`: the boats medallion; the amount counts up in slot `amount`.
 *
 * `show()` resolves once the popup is fully in (the rig's `ready` event); `hide()`
 * resolves once it is gone; `hideNow()` is the idempotent teardown a state calls from `exit()`.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS } from "../resources/assets";
import { fmtPlain } from "../util/format";
import type { Layout } from "../util/Layout";
import { playOnce } from "./WinTitles";

const TAP_STYLE: Partial<PIXI.TextStyleOptions> = {
  fontSize: 34,
  align: "center",
  fontFamily: FONTS.text,
  fontWeight: "bold",
  fill: 0xffffff,
  stroke: { color: 0x000000, width: 5, join: "round" },
};
/** Fallback for the rigs' `ready` event (at 1.0 s in Show), with slack for a lagging rig. */
const READY_S = 2.5;

function darkLayer(alpha: number): PIXI.Graphics {
  const g = new PIXI.Graphics().rect(-3000, -3000, 6000, 6000).fill(0x000000);
  g.alpha = alpha;
  return g;
}

/** Spine drives a slot object's own transform every frame, so content goes in a holder it can own. */
function slotHolder(spine: Spine, slot: string, content: PIXI.Container): void {
  const holder = new PIXI.Container();
  holder.addChild(content);
  spine.addSlotObject(slot, holder);
}

/** Calls `cb` once, on the rig's `ready` event or after `fallbackS`, whichever comes first. */
function onReady(spine: Spine, fallbackS: number, cb: () => void): () => void {
  let done = false;
  const fire = (): void => {
    if (done) return;
    done = true;
    timer.kill();
    spine.state.removeListener(listener);
    cb();
  };
  const listener = { event: (_e: unknown, ev: { data: { name: string } }) => ev.data.name === "ready" && fire() };
  const timer = gsap.delayedCall(fallbackS, fire);
  spine.state.addListener(listener);
  return () => {
    done = true;
    timer.kill();
    spine.state.removeListener(listener);
  };
}

function fit(obj: PIXI.Container, maxW: number, maxH: number): void {
  obj.scale.set(1);
  obj.scale.set(Math.min(1, maxW / Math.max(1, obj.width), maxH / Math.max(1, obj.height)));
}

export class BonusIntroView extends PIXI.Container {
  private readonly dark = darkLayer(0.55);
  private readonly spine = createSpine("bonus_intro");
  private readonly body = new PIXI.Container();
  private readonly heading: PIXI.Text;
  private readonly sub: PIXI.Text;
  private readonly rules: PIXI.Text;
  private readonly count: PIXI.Text;
  private readonly tap: PIXI.Text;
  private sideX = 1158;
  private timer: gsap.core.Tween | null = null;
  private cancelReady: (() => void) | null = null;

  constructor() {
    super();
    const ink = 0x1d2f5a;
    this.heading = new PIXI.Text({ text: "CONGRATULATIONS!", style: { fontFamily: FONTS.text, fontSize: 76, fill: 0xb07a1c, stroke: { color: 0x4a2a06, width: 3 }, align: "center" } });
    this.sub = new PIXI.Text({ text: "", style: { fontFamily: FONTS.text, fontSize: 52, fill: ink, align: "center" } });
    this.rules = new PIXI.Text({ text: "", style: { fontFamily: FONTS.text, fontSize: 30, fill: ink, align: "center", wordWrap: true, wordWrapWidth: 640, lineHeight: 36 } });
    for (const t of [this.heading, this.sub, this.rules]) t.anchor.set(0.5, 0);
    this.body.addChild(this.heading, this.sub, this.rules);
    this.count = new PIXI.Text({ text: "", style: { fontFamily: FONTS.text, fontSize: 96, fill: 0xf6c94c, stroke: { color: 0x3a2306, width: 8, join: "round" } } });
    this.count.anchor.set(0.5);
    slotHolder(this.spine, "text_body", this.body);
    slotHolder(this.spine, "text_count", this.count);
    this.tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    this.tap.anchor.set(0.5);
    this.tap.y = 420;
    this.addChild(this.dark, this.spine, this.tap);
    this.visible = false;
  }

  layout(l: Layout): void {
    // The rig is a 2316x1080 screen; landscape shows it at full height with the drapes on the real screen edges.
    // Portrait has no room beside the tablet, so the drapes go off screen.
    const s = l.portrait ? Math.min(1.05, (l.halfWidth * 2 - 40) / 1000) : (l.halfHeight * 2) / 1080;
    this.spine.scale.set(s);
    this.sideX = l.portrait ? 4000 : l.halfWidth / s;
    this.tap.y = (l.portrait ? 470 : 420) * s;
    this.placeDrapes();
  }

  private placeDrapes(): void {
    const sk = this.spine.skeleton;
    sk.findBone("side_l")!.x = -this.sideX;
    sk.findBone("side_r")!.x = this.sideX;
  }

  /** Plays in with `spins` in the medallion and `rules` under the congratulations; resolves on `ready`. */
  show(spins: number, rules: string): Promise<void> {
    this.hideNow();
    this.sub.text = `YOU WON ${spins} FREE SPINS`;
    this.rules.text = rules;
    this.sub.y = this.heading.height + 6;
    this.rules.y = this.sub.y + this.sub.height + 14;
    this.heading.x = this.sub.x = this.rules.x = 0;
    fit(this.body, 660, 240);
    // The bone sits a little low on the cream face; centre the block 20 units above it, clear of the medallion.
    this.body.y = -this.body.height / 2 - 20;
    this.count.text = `${spins}`;
    fit(this.count, 120, 110);
    this.visible = true;
    this.tap.visible = false;
    this.placeDrapes();
    this.spine.state.setAnimation(0, "bonusIntroShow", false);
    this.spine.state.addAnimation(0, "bonusIntroLoop", true, 0);
    this.spine.update(0);
    gsap.fromTo(this.dark, { alpha: 0 }, { alpha: 0.55, duration: 0.5 });
    return new Promise((resolve) => {
      this.cancelReady = onReady(this.spine, READY_S, () => {
        this.cancelReady = null;
        this.tap.visible = true;
        gsap.fromTo(this.tap, { alpha: 0.4 }, { alpha: 1, duration: 0.7, yoyo: true, repeat: -1 });
        resolve();
      });
    });
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    this.cancelReady?.();
    this.tap.visible = false;
    gsap.killTweensOf(this.tap);
    gsap.to(this.dark, { alpha: 0, duration: 0.5 });
    return new Promise((resolve) => {
      this.timer = playOnce(this.spine, "bonusIntroHide", () => {
        this.hideNow();
        resolve();
      });
    });
  }

  hideNow(): void {
    this.cancelReady?.();
    this.cancelReady = null;
    this.timer?.kill();
    this.timer = null;
    gsap.killTweensOf(this.tap);
    gsap.killTweensOf(this.dark);
    this.spine.state.clearTracks();
    this.visible = false;
  }
}

const COUNT_S = 2.5;
/** The amount plate's usable area in rig units (animate handoff). */
const AMOUNT_W = 640;
const AMOUNT_H = 60;

export class TotalWinView extends PIXI.Container {
  private readonly dark = darkLayer(0.72);
  private readonly box = new PIXI.Container();
  private readonly spine = createSpine("total_win");
  private readonly amount: PIXI.BitmapText;
  private readonly extra: PIXI.Text;
  private readonly tap: PIXI.Text;
  private total = 0;
  private count: gsap.core.Tween | null = null;
  private timer: gsap.core.Tween | null = null;
  private cancelReady: (() => void) | null = null;
  private resolveShow: (() => void) | null = null;

  constructor() {
    super();
    this.amount = new PIXI.BitmapText({ text: "0.00", style: { fontFamily: FONTS.win, fontSize: AMOUNT_H } });
    this.amount.anchor.set(0.5);
    slotHolder(this.spine, "amount", this.amount);
    this.spine.scale.set(0.52);
    // The rig's navy cartouche under TOTAL WIN is not wanted; the amount floats on its own. Animations re-key it, so clear it every pose.
    this.spine.afterUpdateWorldTransforms = () => {
      this.spine.skeleton.findSlot("amount_plate")!.attachment = null;
    };
    this.extra = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontWeight: "bold", fontSize: 30, fill: 0xffe9a8, align: "center", stroke: { color: 0x000000, width: 5, join: "round" } },
    });
    this.extra.anchor.set(0.5, 0);
    this.extra.y = 380;
    this.tap = new PIXI.Text({ text: "Tap Anywhere to Continue", style: TAP_STYLE });
    this.tap.anchor.set(0.5);
    this.tap.y = 470;
    this.box.addChild(this.spine, this.extra, this.tap);
    this.addChild(this.dark, this.box);
    this.visible = false;
  }

  layout(l: Layout): void {
    this.box.scale.set(l.portrait ? 1.05 : 0.95);
    this.box.y = l.portrait ? -80 : -60;
    this.tap.y = l.portrait ? 530 : 470;
  }

  private setAmount(v: number): void {
    this.amount.text = fmtPlain(v);
    this.amount.scale.set(1);
    this.amount.scale.set(Math.min(AMOUNT_W / Math.max(1, this.amount.width), AMOUNT_H / Math.max(1, this.amount.height)));
  }

  /** Plays in and counts up to `total` from the rig's `ready`; `lines` show under it. Resolves when the count has finished. */
  show(total: number, lines: string[] = []): Promise<void> {
    this.hideNow();
    this.total = total;
    this.visible = true;
    this.tap.visible = false;
    this.extra.text = lines.join("\n");
    this.setAmount(0);
    this.spine.state.setAnimation(0, "totalWinShow", false);
    this.spine.state.addAnimation(0, "totalWinLoop", true, 0);
    this.spine.update(0);
    gsap.fromTo(this.dark, { alpha: 0 }, { alpha: 0.72, duration: 0.4 });
    return new Promise((resolve) => {
      this.resolveShow = resolve;
      this.cancelReady = onReady(this.spine, READY_S, () => {
        this.cancelReady = null;
        this.startCount();
      });
    });
  }

  private startCount(): void {
    const obj = { v: 0 };
    this.count = gsap.to(obj, {
      v: this.total,
      duration: COUNT_S,
      ease: "power1.out",
      onUpdate: () => this.setAmount(obj.v),
      onComplete: () => {
        this.count = null;
        this.setAmount(this.total);
        const s = this.amount.scale.x;
        gsap.fromTo(this.amount.scale, { x: s * 1.25, y: s * 1.25 }, { x: s, y: s, duration: 0.4, ease: "back.out(2)" });
        this.tap.visible = true;
        const done = this.resolveShow;
        this.resolveShow = null;
        done?.();
      },
    });
  }

  /** Jump the count to its end (a tap during the popup). */
  skip(): void {
    if (this.cancelReady) {
      this.cancelReady();
      this.cancelReady = null;
      this.startCount();
    }
    this.count?.progress(1);
  }

  hide(): Promise<void> {
    if (!this.visible) return Promise.resolve();
    this.tap.visible = false;
    gsap.to(this.dark, { alpha: 0, duration: 0.4 });
    return new Promise((resolve) => {
      this.timer = playOnce(this.spine, "totalWinHide", () => {
        this.hideNow();
        resolve();
      });
    });
  }

  hideNow(): void {
    this.cancelReady?.();
    this.cancelReady = null;
    this.count?.kill();
    this.count = null;
    this.timer?.kill();
    this.timer = null;
    this.resolveShow = null;
    gsap.killTweensOf(this.dark);
    gsap.killTweensOf(this.amount.scale);
    this.spine.state.clearTracks();
    this.visible = false;
  }
}
