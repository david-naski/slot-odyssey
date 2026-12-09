/**
 * PanelView — the 5x3 cascade panel and every presentation hook the flow
 * states await. It never reads game state and never decides anything.
 *
 * One drop = one panel of the server's cascade chain:
 *   landFirst(drop)      the columns drop in
 *   showWins(drop)       the winning cells light up over a dim layer, the drop's win shows
 *   cascade(drop, next)  winners vanish, one removed cell turns wild, survivors fall,
 *                        the refills (next drop's top cells) drop in
 *
 * Coordinates: origin = centre of the reel window, panel units (cell = SYMBOL_W x SYMBOL_H).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../resources/assets";
import { audio, type SoundHandle } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";
import { ALL_SYMBOLS, REELS, ROWS, WILD_SYMBOL, randomFillerType } from "../features/game";
import type { Coordinate, Drop } from "../server/types";
import { buildReelFrame } from "./ReelFrame";
import { ReelView } from "./ReelView";
import { SYMBOL_H, SYMBOL_W, SymbolPool, type SymbolView } from "./SymbolView";

export const PANEL_W = SYMBOL_W * REELS;
export const PANEL_H = SYMBOL_H * ROWS;
const DROP_STAGGER_S = 0.07;

export default class PanelView extends PIXI.Container {
  private readonly reelLayer = new PIXI.Container();
  private readonly topLayer = new PIXI.Container();
  private readonly dimLayer: PIXI.Graphics;
  private readonly reels: ReelView[] = [];
  private readonly pool = new SymbolPool();
  private readonly labelLayer = new PIXI.Container();
  private readonly winLabel: PIXI.BitmapText;
  private lifted: SymbolView[] = [];
  private quick = false;
  private quickWaiters: (() => void)[] = [];
  private spinSfx: SoundHandle | null = null;

  constructor() {
    super();
    this.pool.prewarm(3, ALL_SYMBOLS);
    const { back, front } = buildReelFrame(PANEL_W, PANEL_H, "#1d2a3a", "#0a1018");

    const windowRect = (): PIXI.Graphics => new PIXI.Graphics().rect(-PANEL_W / 2, 0, PANEL_W, PANEL_H).fill(0xffffff);
    const mask = windowRect();
    this.reelLayer.mask = mask;
    this.reelLayer.addChild(mask);
    this.dimLayer = windowRect();
    this.dimLayer.tint = 0x000000;
    this.dimLayer.alpha = 0.62;
    this.dimLayer.visible = false;
    for (const layer of [this.reelLayer, this.dimLayer, this.topLayer]) layer.position.set(0, -PANEL_H / 2);

    for (let i = 0; i < REELS; i++) {
      const reel = new ReelView(Array.from({ length: ROWS }, randomFillerType), this.pool);
      reel.x = this.reelX(i);
      this.reelLayer.addChild(reel);
      this.reels.push(reel);
    }

    this.winLabel = new PIXI.BitmapText({ text: "", style: { fontFamily: FONTS.win, fontSize: 20 } });
    this.winLabel.anchor.set(0.5);
    this.labelLayer.visible = false;
    this.labelLayer.addChild(this.winLabel);
    this.labelLayer.y = -PANEL_H / 2;

    // Symbols over the frame, as in the approved mock (the tiles carry their own gold frames).
    this.addChild(back, front, this.reelLayer, this.dimLayer, this.topLayer, this.labelLayer);
  }

  private reelX(reel: number): number {
    return reel * SYMBOL_W - PANEL_W / 2 + SYMBOL_W / 2;
  }

  symbolAt(c: Coordinate): SymbolView | null {
    return this.reels[c.reel]?.symbolAt(c.row) ?? null;
  }

  cellGlobal(c: Coordinate): PIXI.Point {
    return this.toGlobal({ x: this.reelX(c.reel), y: (c.row + 0.5) * SYMBOL_H - PANEL_H / 2 });
  }

  /** Seed the panel at once (boot / recovery). */
  setPanel(panel: string[][]): void {
    this.reels.forEach((r, i) => r.setSymbols(panel[i] ?? []));
  }

  // ── quick stop ────────────────────────────────────────────────────────────
  get isQuick(): boolean {
    return this.quick;
  }

  waitQuick(seconds: number): Promise<void> {
    if (this.quick) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        this.quickWaiters = this.quickWaiters.filter((w) => w !== done);
        resolve();
      };
      this.quickWaiters.push(done);
      gsap.delayedCall(seconds, done);
    });
  }

  quickStop(): void {
    if (this.quick) return;
    this.quick = true;
    const w = this.quickWaiters;
    this.quickWaiters = [];
    for (const f of w) f();
  }

  /** A quick stop lasts one cascade: the next one plays at normal speed until tapped again. */
  resetQuick(): void {
    this.quick = false;
  }

  /** A spin (base or free) starts: the columns fall out of the window. */
  async beginSpin(): Promise<void> {
    this.quick = false;
    this.clearSpotlight();
    this.hideWinLabel();
    this.spinSfx?.stop();
    this.spinSfx = audio.play(SFX.reelSpinLoop);
    await Promise.all(this.reels.map((r, i) => r.dropOut(this.quick, i * 0.04)));
  }

  /** The drop's columns drop in (mystery cells already show their final symbol). */
  async landFirst(drop: Drop): Promise<void> {
    await Promise.all(
      this.reels.map((r, i) =>
        r.dropIn(drop.panel[i] ?? [], this.quick, i * DROP_STAGGER_S).then(() => {
          if (!this.quick) audio.play(SFX.reelStop);
        }),
      ),
    );
    this.spinSfx?.stop();
    this.spinSfx = null;
  }

  // ── wins ──────────────────────────────────────────────────────────────────
  private lift(view: SymbolView): void {
    if (!view.parent || view.parent === this.topLayer) return;
    view.home = { parent: view.parent, x: view.x, y: view.y };
    const g = view.getGlobalPosition();
    this.topLayer.addChild(view);
    view.position.copyFrom(this.topLayer.toLocal(g));
    this.lifted.push(view);
  }

  private dropLifted(): void {
    for (const v of this.lifted) {
      if (v.home && !v.destroyed && v.parent === this.topLayer) {
        v.home.parent.addChild(v);
        v.position.set(v.home.x, v.home.y);
      }
      v.home = null;
    }
    this.lifted = [];
  }

  spotlight(cells: Coordinate[]): SymbolView[] {
    this.dimLayer.visible = true;
    const views = cells.map((c) => this.symbolAt(c)).filter((v): v is SymbolView => !!v);
    for (const v of views) this.lift(v);
    return views;
  }

  clearSpotlight(): void {
    this.dropLifted();
    this.dimLayer.visible = false;
  }

  // ── the cascade's win label ───────────────────────────────────────────────
  /** The drop's win (before the multiplier) pops up over the middle of its winning cells. */
  showWinLabel(text: string, cells: Coordinate[]): void {
    const xs = cells.map((c) => this.reelX(c.reel));
    const ys = cells.map((c) => (c.row + 0.5) * SYMBOL_H);
    const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    const cy = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : PANEL_H / 2;
    const half = PANEL_W / 2 - 170;
    this.winLabel.position.set(Math.max(-half, Math.min(half, cx)), cy);
    this.winLabel.text = text;
    this.winLabel.alpha = 1;
    this.labelLayer.visible = true;
    gsap.killTweensOf([this.winLabel, this.winLabel.scale]);
    gsap.fromTo(this.winLabel.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: this.quick ? 0.15 : 0.4, ease: "back.out(2.4)" });
  }

  /** Where the label sits (the fireball's target). */
  winLabelGlobal(): PIXI.Point {
    return this.winLabel.getGlobalPosition();
  }

  /** The multiplier has hit the label: it counts from `from` to `to` with a hot punch. */
  multiplyWinLabel(from: number, to: number, format: (v: number) => string): Promise<void> {
    const v = { n: from };
    const d = this.quick ? 0.15 : 0.45;
    gsap.killTweensOf(this.winLabel.scale);
    gsap.fromTo(this.winLabel.scale, { x: 1.55, y: 1.55 }, { x: 1.12, y: 1.12, duration: d + 0.15, ease: "back.out(3)" });
    this.winLabel.tint = 0xffb27a;
    return new Promise((resolve) =>
      gsap.to(v, {
        n: to,
        duration: d,
        ease: "power1.out",
        onUpdate: () => (this.winLabel.text = format(v.n)),
        onComplete: () => {
          this.winLabel.text = format(to);
          this.winLabel.tint = 0xffffff;
          resolve();
        },
      }),
    );
  }

  hideWinLabel(): void {
    if (!this.labelLayer.visible) return;
    gsap.killTweensOf([this.winLabel, this.winLabel.scale]);
    this.winLabel.tint = 0xffffff;
    this.labelLayer.visible = false;
  }

  /** Every winning cell of the drop lights up together. */
  async showWins(drop: Drop): Promise<void> {
    if (!drop.wins.length) return;
    audio.play(SFX.paylineShow);
    const cells = new Map<string, Coordinate>();
    for (const w of drop.wins) for (const c of w.coordinates) cells.set(`${c.reel}:${c.row}`, c);
    const views = this.spotlight([...cells.values()]);
    await Promise.all(views.map((v) => v.playMatch(this.quick)));
  }

  /** Cascade, part 1: the drop's winners leave. */
  async removeWinners(drop: Drop): Promise<void> {
    this.hideWinLabel();
    this.dropLifted();
    this.dimLayer.visible = false;
    await Promise.all(this.reels.map((r, i) => r.remove(drop.removed.filter((c) => c.reel === i).map((c) => c.row), this.quick)));
  }

  /** Cascade, part 2: a removed cell turns wild. */
  async spawnWild(cell: Coordinate): Promise<void> {
    audio.play(SFX.randomWildMovement);
    this.reels[cell.reel].spawnWild(cell.row, WILD_SYMBOL);
    await this.waitQuick(0.5);
  }

  /** Cascade, part 3: the survivors fall and the next drop's top cells drop in. */
  async settle(next: Drop): Promise<void> {
    await Promise.all(this.reels.map((r, i) => r.settle(next.panel[i] ?? [], this.quick)));
    audio.play(SFX.reelStop);
  }

  /** The scatters of the final panel glow (they started free spins). */
  async showScatters(cells: Coordinate[]): Promise<void> {
    const views = this.spotlight(cells);
    await Promise.all(views.map((v) => v.playMatch(this.quick)));
    this.clearSpotlight();
  }
}
