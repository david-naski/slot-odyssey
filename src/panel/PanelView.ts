/**
 * PanelView — the 5x3 cascade panel and every presentation hook the flow
 * states await. It never reads game state and never decides anything.
 *
 * One drop = one panel of the server's cascade chain:
 *   landFirst(drop)      the columns drop in (mystery chests then reveal)
 *   showWins(drop)       the winning cells light up over a dim layer, the drop's win shows
 *   cascade(drop, next)  winners vanish, one removed cell turns wild, survivors fall,
 *                        the refills (next drop's top cells) drop in, chests reveal
 *
 * Coordinates: origin = centre of the reel window, panel units (cell = SYMBOL_W x SYMBOL_H).
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../assets/assets";
import { audio, type SoundHandle } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { ALL_SYMBOLS, REELS, ROWS, WILD_SYMBOL, randomFillerType } from "../features/game";
import type { Coordinate, Drop } from "../server/types";
import { buildReelFrame } from "./ReelFrame";
import { ReelView } from "./ReelView";
import { SYMBOL_H, SYMBOL_W, SymbolPool, type SymbolView } from "./SymbolView";

export const PANEL_W = SYMBOL_W * REELS;
export const PANEL_H = SYMBOL_H * ROWS;
const DROP_STAGGER_S = 0.07;
/** The reel mask reaches this far above the window so top-row helmets / masts show over the frame band (as in the art mock). */
const OVERSHOOT = Math.round(SYMBOL_H * 0.25);

export default class PanelView extends PIXI.Container {
  private readonly reelLayer = new PIXI.Container();
  private readonly topLayer = new PIXI.Container();
  private readonly dimLayer: PIXI.Graphics;
  private readonly reels: ReelView[] = [];
  private readonly pool = new SymbolPool();
  private readonly caption: PIXI.Text;
  private lifted: SymbolView[] = [];
  private quick = false;
  private quickWaiters: (() => void)[] = [];
  private spinSfx: SoundHandle | null = null;

  constructor() {
    super();
    this.pool.prewarm(3, ALL_SYMBOLS);
    const { back, front } = buildReelFrame(PANEL_W, PANEL_H, "#1d2a3a", "#0a1018");

    const windowRect = (): PIXI.Graphics => new PIXI.Graphics().rect(-PANEL_W / 2, 0, PANEL_W, PANEL_H).fill(0xffffff);
    const mask = new PIXI.Graphics().rect(-PANEL_W / 2 - 8, -OVERSHOOT, PANEL_W + 16, PANEL_H + OVERSHOOT).fill(0xffffff);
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

    this.caption = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontWeight: "bold", fontSize: 32, fill: 0xffe27a, stroke: { color: 0x0d0a26, width: 6, join: "round" } },
    });
    this.caption.anchor.set(0.5);
    this.caption.position.set(0, PANEL_H / 2 + 58);
    this.caption.visible = false;

    // Symbols over the frame, as in the approved mock (the tiles carry their own gold frames).
    this.addChild(back, front, this.reelLayer, this.dimLayer, this.topLayer, this.caption);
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

  /** A spin (base or free) starts: the columns fall out of the window. */
  async beginSpin(): Promise<void> {
    this.quick = false;
    this.clearSpotlight();
    this.setCaption("");
    this.spinSfx?.stop();
    this.spinSfx = audio.play(SFX.reelSpinLoop);
    await Promise.all(this.reels.map((r, i) => r.dropOut(this.quick, i * 0.04)));
  }

  /** The drop's columns drop in, then its mystery chests reveal. */
  async landFirst(drop: Drop): Promise<void> {
    const rowsOf = (reel: number): number[] => drop.mystery.filter((m) => m.reel === reel).map((m) => m.row);
    await Promise.all(
      this.reels.map((r, i) =>
        r.dropIn(drop.panel[i] ?? [], rowsOf(i), this.quick, i * DROP_STAGGER_S).then(() => {
          if (!this.quick) audio.play(SFX.reelStop);
        }),
      ),
    );
    this.spinSfx?.stop();
    this.spinSfx = null;
    await this.revealMystery(drop);
  }

  private async revealMystery(drop: Drop): Promise<void> {
    if (!drop.mystery.length) return;
    await this.waitQuick(0.25);
    audio.play(SFX.wildBonus);
    await Promise.all(
      this.reels.map((r, i) => {
        const cells = drop.mystery.filter((m) => m.reel === i);
        return r.reveal(cells.map((m) => m.row), cells.map((m) => m.symbol), this.quick);
      }),
    );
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

  setCaption(text: string): void {
    this.caption.text = text;
    this.caption.visible = text.length > 0;
    if (text) gsap.fromTo(this.caption.scale, { x: 1.3, y: 1.3 }, { x: 1, y: 1, duration: 0.3, ease: "back.out(2)" });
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

  /**
   * The drop's winners leave, one removed cell turns wild, the survivors fall and
   * the next drop's top cells drop in; its mystery chests then reveal.
   */
  async cascade(drop: Drop, next: Drop): Promise<void> {
    this.dropLifted();
    this.dimLayer.visible = false;
    await Promise.all(this.reels.map((r, i) => r.remove(drop.removed.filter((c) => c.reel === i).map((c) => c.row), this.quick)));
    if (drop.wildFrom) {
      audio.play(SFX.randomWildMovement);
      this.reels[drop.wildFrom.reel].spawnWild(drop.wildFrom.row, WILD_SYMBOL);
      await this.waitQuick(0.5);
    }
    const rowsOf = (reel: number): number[] => next.mystery.filter((m) => m.reel === reel).map((m) => m.row);
    await Promise.all(this.reels.map((r, i) => r.settle(next.panel[i] ?? [], rowsOf(i), this.quick)));
    audio.play(SFX.reelStop);
    await this.revealMystery(next);
  }

  /** The scatters of the final panel glow (they started free spins). */
  async showScatters(cells: Coordinate[]): Promise<void> {
    const views = this.spotlight(cells);
    await Promise.all(views.map((v) => v.playMatch(this.quick)));
    this.clearSpotlight();
  }
}
