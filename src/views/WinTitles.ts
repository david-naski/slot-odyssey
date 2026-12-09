/**
 * WinTitles — the BIG / SUPER / MEGA title chain of the win celebration, on the
 * animator's three Spine rigs (one skeleton per tier, see the T6 handoff):
 *
 *   client tier  big → win_big · super → win_mega · mega → win_epic
 *
 * Each rig plays `<a>WinShow` → `<a>WinLoop` (loop) → `<a>WinHide`; an upgrade
 * crossfades (old Hide + new Show at the same moment). The title sound plays on
 * the rig's `hit` event.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, type SpineKey } from "../resources/assets";
import { audio } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";

export type TitleTier = "big" | "super" | "mega";

/** The top tier's word: "epic" (default skin) or "super" — the user's open call (art r9 q1). */
const TOP_LABEL: "epic" | "super" = "epic";

const RIG: Record<TitleTier, { key: SpineKey; anim: string }> = {
  big: { key: "win_big", anim: "big" },
  super: { key: "win_mega", anim: "mega" },
  mega: { key: "win_epic", anim: "epic" },
};
/** When each later title takes over, as a share of the count-up. */
const AT: Record<TitleTier, number> = { big: 0, super: 0.35, mega: 0.65 };
const SHOW_S = 1.2;
/** Rig units → title container units (the 1600-unit medallion canvas). */
const RIG_SCALE = 0.5;

/** Plays `name` once and calls `done` on its completion, or after its duration + 1 s if the rig lags (never strands the flow). */
export function playOnce(spine: Spine, name: string, done: () => void): gsap.core.Tween {
  const entry = spine.state.setAnimation(0, name, false);
  const d = spine.skeleton.data.findAnimation(name)?.duration ?? 0.4;
  const timer = gsap.delayedCall(d + 1, () => fire());
  let fired = false;
  const fire = (): void => {
    if (fired) return;
    fired = true;
    timer.kill();
    done();
  };
  entry.listener = { complete: () => timer.isActive() && fire() };
  return timer;
}

export default class WinTitles extends PIXI.Container {
  private readonly rigs = {} as Record<TitleTier, Spine>;
  private readonly hiding = new Map<TitleTier, gsap.core.Tween>();
  private chain: gsap.core.Timeline | null = null;
  private current: TitleTier | null = null;
  private final: TitleTier = "big";

  constructor() {
    super();
    for (const t of ["big", "super", "mega"] as TitleTier[]) {
      const s = createSpine(RIG[t].key);
      s.scale.set(RIG_SCALE);
      s.visible = false;
      s.state.addListener({ event: (_e, ev) => ev.data.name === "hit" && audio.play(t === "big" ? SFX.swordHit : SFX.swordBattle) });
      this.rigs[t] = s;
      this.addChild(s);
    }
    if (TOP_LABEL === "super") {
      this.rigs.mega.skeleton.setSkinByName("super");
      this.rigs.mega.skeleton.setSlotsToSetupPose();
    }
    this.visible = false;
  }

  /** Show BIG and climb to `final` over `countS` seconds (the count-up). */
  play(final: TitleTier, countS: number): void {
    this.stop();
    this.final = final;
    this.visible = true;
    const tiers: TitleTier[] = final === "big" ? ["big"] : final === "super" ? ["big", "super"] : ["big", "super", "mega"];
    this.chain = gsap.timeline();
    for (const t of tiers) this.chain.call(() => this.showTier(t), [], AT[t] * countS);
  }

  /** Skip: straight to the final title, its show already played. */
  jumpToFinal(): void {
    this.chain?.kill();
    this.chain = null;
    if (this.current === this.final) return;
    this.showTier(this.final);
    const track = this.rigs[this.final].state.getCurrent(0);
    if (track) track.trackTime = SHOW_S;
  }

  hide(): Promise<void> {
    this.chain?.kill();
    this.chain = null;
    const t = this.current;
    if (!t) {
      this.stop();
      return Promise.resolve();
    }
    this.current = null;
    return new Promise((resolve) => {
      this.hideTier(t, () => {
        this.stop();
        resolve();
      });
    });
  }

  private showTier(t: TitleTier): void {
    if (this.current) this.hideTier(this.current);
    this.current = t;
    this.hiding.get(t)?.kill();
    this.hiding.delete(t);
    const s = this.rigs[t];
    const a = RIG[t].anim;
    s.visible = true;
    this.setChildIndex(s, this.children.length - 1);
    s.state.setAnimation(0, `${a}WinShow`, false);
    s.state.addAnimation(0, `${a}WinLoop`, true, 0);
    s.update(0);
  }

  private hideTier(t: TitleTier, done?: () => void): void {
    const s = this.rigs[t];
    this.hiding.get(t)?.kill();
    this.hiding.set(
      t,
      playOnce(s, `${RIG[t].anim}WinHide`, () => {
        this.hiding.delete(t);
        s.visible = false;
        done?.();
      }),
    );
  }

  private stop(): void {
    this.chain?.kill();
    this.chain = null;
    for (const tw of this.hiding.values()) tw.kill();
    this.hiding.clear();
    for (const s of Object.values(this.rigs)) {
      s.state.clearTracks();
      s.visible = false;
    }
    this.current = null;
    this.visible = false;
  }
}
