/**
 * SymbolView — one cell: the animator's Spine rig per symbol id (Gannicus
 * pattern), pooled PER TYPE (`SymbolPool`) so a rig is never rebuilt.
 *
 * Wire ids → rigs: 1 Odysseus (h1) · 2 Athena (h2) · 3 helmet (h3) · 4 shield
 * & sword (h4) · 5 bow & arrow (h5) · 6-10 A K Q J 10 (lows skins) · 50 Trojan
 * horse wild · 100 ship scatter · MYSTERY (client only) a placeholder slab.
 *
 * Rig contract (handoffs/animate.md): static · idle (loop, scatter only) · land (ends on
 * static) · match (one pass = 1 s) · remove (ends invisible) · appear (wild).
 * Origin = frame centre; the frame is 438 x 487 rig units.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, theme, type SpineKey } from "../resources/assets";
import { MYSTERY_SYMBOL, SCATTER_SYMBOL, WILD_SYMBOL } from "../features/game";

const RIG_W = 438;
const RIG_H = 487;
/** One reel cell, in panel units (the rig frame's aspect, so the window has no gaps). */
export const SYMBOL_W = 160;
export const SYMBOL_H = Math.round((SYMBOL_W * RIG_H) / RIG_W);
const RIG_SCALE = SYMBOL_W / RIG_W;

interface SymbolArt {
  rig: SpineKey;
  skin?: string;
}

const ART: Record<string, SymbolArt> = {
  "1": { rig: "h1" },
  "2": { rig: "h2" },
  "3": { rig: "h3" },
  "4": { rig: "h4" },
  "5": { rig: "h5" },
  "6": { rig: "lows", skin: "a" },
  "7": { rig: "lows", skin: "k" },
  "8": { rig: "lows", skin: "q" },
  "9": { rig: "lows", skin: "j" },
  "10": { rig: "lows", skin: "10" },
  [WILD_SYMBOL]: { rig: "wild" },
  [SCATTER_SYMBOL]: { rig: "scatter" },
};
/** Unknown ids never crash: render a low symbol and log once. */
const FALLBACK: SymbolArt = { rig: "lows", skin: "10" };
const warned = new Set<string>();

export interface SymbolHome {
  parent: PIXI.Container;
  x: number;
  y: number;
}

export class SymbolView extends PIXI.Container {
  readonly type: string;
  readonly isCoin = false;
  private readonly spine: Spine | null = null;
  private readonly sprite: PIXI.Sprite | null = null;
  /** Where the symbol lives when it is lifted above the dim layer for a win highlight. */
  home: SymbolHome | null = null;

  constructor(type: string) {
    super();
    this.type = type;
    if (type === MYSTERY_SYMBOL) {
      this.sprite = new PIXI.Sprite(theme("MYSTERY"));
      this.sprite.anchor.set(0.5);
      this.sprite.scale.set(RIG_SCALE);
      this.addChild(this.sprite);
      return;
    }
    let art = ART[type];
    if (!art) {
      if (!warned.has(type)) {
        warned.add(type);
        console.error(`SymbolView: unknown symbol id "${type}"`);
      }
      art = FALLBACK;
    }
    this.spine = createSpine(art.rig);
    if (art.skin) this.spine.skeleton.setSkinByName(art.skin);
    this.spine.skeleton.setSlotsToSetupPose();
    this.spine.scale.set(RIG_SCALE);
    this.spine.state.addListener({
      complete: (entry) => {
        if (entry.animation) this.emit(`anim:${entry.animation.name}`);
      },
    });
    this.addChild(this.spine);
    this.idle();
  }

  // Kept for the kit's panel API; no symbol of this game carries a value.
  setValue(_text: string, _color?: number): void {}
  pulseValue(): void {}

  /** Only the scatter loops its idle; every other symbol rests on `static`. */
  private get loops(): boolean {
    return this.type === SCATTER_SYMBOL && !!this.spine?.skeleton.data.findAnimation("idle");
  }

  private queueRest(): void {
    if (this.loops) this.spine!.state.addAnimation(0, "idle", true, 0);
    else this.spine!.state.addAnimation(0, "static", false, 0);
  }

  /** Rest pose; the scatter's idle starts at a random phase so scatters do not move in lockstep. */
  idle(): void {
    const s = this.spine;
    if (!s) return;
    if (!this.loops) {
      s.state.setAnimation(0, "static", false);
      return;
    }
    s.state.setAnimation(0, "idle", true);
    s.state.update(Math.random() * s.skeleton.data.findAnimation("idle")!.duration);
  }

  land(): void {
    const s = this.spine;
    if (!s) return;
    s.state.setAnimation(0, "land", false);
    this.queueRest();
  }

  private playOnce(name: string, quick: boolean, cap: number, rest: boolean): Promise<void> {
    const s = this.spine;
    if (!s || !s.skeleton.data.findAnimation(name)) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        this.off(`anim:${name}`, finish);
        call.kill();
        resolve();
      };
      this.once(`anim:${name}`, finish);
      const entry = s.state.setAnimation(0, name, false);
      entry.timeScale = quick ? 3 : 1;
      if (rest) this.queueRest();
      const call = gsap.delayedCall(quick ? cap / 3 : cap, finish);
    });
  }

  /** The win highlight, once; resolves when it completes (shorter when quick). */
  playMatch(quick = false): Promise<void> {
    return this.playOnce("match", quick, 1.2, true);
  }

  /** A winning symbol leaves the panel (`remove` ends invisible). */
  vanish(quick = false): Promise<void> {
    if (this.sprite) {
      return new Promise((resolve) => gsap.to(this.sprite!.scale, { x: 0, y: 0, duration: quick ? 0.1 : 0.3, ease: "back.in(2)", onComplete: () => resolve() }));
    }
    return this.playOnce("remove", quick, 0.6, false);
  }

  /** The wild grows out of the removed winning cell. */
  appear(quick = false): Promise<void> {
    return this.playOnce("appear", quick, 0.8, true);
  }

  /** Pool reset: a pristine symbol of this type. */
  resetForPool(): void {
    gsap.killTweensOf(this);
    gsap.killTweensOf(this.scale);
    this.visible = true;
    this.alpha = 1;
    this.scale.set(1);
    this.position.set(0, 0);
    this.angle = 0;
    this.home = null;
    if (this.sprite) {
      gsap.killTweensOf(this.sprite.scale);
      this.sprite.scale.set(RIG_SCALE);
    }
    if (this.spine) {
      this.spine.state.clearTracks();
      this.spine.skeleton.setToSetupPose();
      this.spine.state.setAnimation(0, "static", false);
      this.spine.state.apply(this.spine.skeleton);
    }
    this.idle();
  }
}

/** Per-type pool so acquiring a symbol never rebuilds a Spine rig. */
export class SymbolPool {
  private pools = new Map<string, SymbolView[]>();

  acquire(type: string): SymbolView {
    const view = this.pools.get(type)?.pop() ?? new SymbolView(type);
    view.resetForPool();
    return view;
  }

  release(view: SymbolView): void {
    gsap.killTweensOf(view);
    gsap.killTweensOf(view.scale);
    view.parent?.removeChild(view);
    let list = this.pools.get(view.type);
    if (!list) {
      list = [];
      this.pools.set(view.type, list);
    }
    list.push(view);
  }

  /** Build symbols up front so the first spins never stutter on rig creation. */
  prewarm(perType: number, types: readonly string[]): void {
    for (const type of types) {
      for (let i = 0; i < perType; i++) this.release(new SymbolView(type));
    }
  }
}
