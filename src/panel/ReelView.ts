/**
 * ReelView — one column of a cascade panel. Nothing spins: a spin drops the
 * column out of the bottom (`dropOut`), the answer drops a new column in from
 * above (`dropIn`); a cascade removes winners (`remove`), lets the survivors
 * fall (`settle`) and drops the refills in on top.
 *
 * `symbols[row]` is the view that sits (or is on its way to) that row.
 * Coordinates: y = 0 is the top of the window, rows go down.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { MYSTERY_SYMBOL } from "../features/game";
import { SYMBOL_H, type SymbolPool, type SymbolView } from "./SymbolView";

const DROP_FROM = -SYMBOL_H * 4;
const DROP_OUT = SYMBOL_H * 4.5;
const OUT_S = 0.32;
const IN_S = 0.34;
const STAGGER_S = 0.06;
const FALL_S = 0.26;
const QUICK_S = 0.1;

export class ReelView extends PIXI.Container {
  private symbols: (SymbolView | null)[] = [];

  constructor(
    data: string[],
    private readonly pool: SymbolPool,
  ) {
    super();
    // Lower rows draw over upper rows (the art's helmets and masts overshoot upwards).
    this.sortableChildren = true;
    this.setSymbols(data);
  }

  yFor(row: number): number {
    return SYMBOL_H * row + SYMBOL_H / 2;
  }

  symbolAt(row: number): SymbolView | null {
    return this.symbols[row] ?? null;
  }

  private place(type: string, row: number): SymbolView {
    const s = this.pool.acquire(type);
    s.y = this.yFor(row);
    s.zIndex = row;
    this.addChild(s);
    return s;
  }

  /** Put `data` on the column at once (launch panel / recovery). */
  setSymbols(data: string[]): void {
    for (const s of this.symbols) if (s) this.pool.release(s);
    this.symbols = data.map((type, row) => this.place(type, row));
  }

  /** The column falls out of the window, bottom first. */
  dropOut(quick: boolean, delay: number): Promise<void> {
    const views = [...this.symbols].reverse().filter((s): s is SymbolView => !!s);
    this.symbols = [];
    return Promise.all(
      views.map(
        (s, i) =>
          new Promise<void>((resolve) => {
            gsap.to(s, {
              y: s.y + DROP_OUT,
              duration: quick ? QUICK_S : OUT_S,
              delay: quick ? 0 : delay + i * STAGGER_S * 0.5,
              ease: "power2.in",
              onComplete: () => {
                this.pool.release(s);
                resolve();
              },
            });
          }),
      ),
    ).then(() => undefined);
  }

  /**
   * A new column drops in from above, bottom first. `mysteryRows` show the
   * mystery slab; `reveal()` turns them into their symbol afterwards.
   */
  dropIn(data: string[], mysteryRows: number[], quick: boolean, delay: number): Promise<void> {
    for (const s of this.symbols) if (s) this.pool.release(s);
    this.symbols = data.map((type, row) => this.place(mysteryRows.includes(row) ? MYSTERY_SYMBOL : type, row));
    const bottomFirst = [...this.symbols].reverse();
    return Promise.all(
      bottomFirst.map((s, i) => {
        const y = s!.y;
        s!.y = y + DROP_FROM;
        return this.fall(s!, y, quick ? QUICK_S : IN_S, quick ? 0 : delay + i * STAGGER_S, "power2.out");
      }),
    ).then(() => undefined);
  }

  /** The winners on `rows` leave the column (their cells stay empty until `settle`). */
  async remove(rows: number[], quick: boolean): Promise<void> {
    await Promise.all(
      rows.map(async (row) => {
        const s = this.symbols[row];
        if (!s) return;
        this.symbols[row] = null;
        await s.vanish(quick);
        this.pool.release(s);
      }),
    );
  }

  /** A wild appears in a cell that just emptied (it falls with the survivors). */
  spawnWild(row: number, type: string): SymbolView {
    const s = this.place(type, row);
    void s.appear();
    this.symbols[row] = s;
    return s;
  }

  /**
   * After the removal: the survivors fall to the bottom and `data`'s top cells
   * drop in above them (`data` = the next drop's column, the server's truth).
   */
  async settle(data: string[], mysteryRows: number[], quick: boolean): Promise<void> {
    const survivors = this.symbols.filter((s): s is SymbolView => !!s);
    const fresh = data.length - survivors.length;
    const moves: Promise<void>[] = [];
    const next: SymbolView[] = new Array(data.length);
    // Survivors keep their order and sink to the bottom rows.
    survivors.forEach((s, i) => {
      const row = fresh + i;
      next[row] = s;
      s.zIndex = row;
      if (Math.abs(s.y - this.yFor(row)) > 1) moves.push(this.fall(s, this.yFor(row), quick ? QUICK_S : FALL_S, 0, "bounce.out"));
    });
    // Refills drop in from above, lowest first.
    for (let row = fresh - 1, i = 0; row >= 0; row--, i++) {
      const s = this.place(mysteryRows.includes(row) ? MYSTERY_SYMBOL : data[row], row);
      const y = s.y;
      s.y = y - SYMBOL_H * (fresh + 1);
      next[row] = s;
      moves.push(this.fall(s, y, quick ? QUICK_S : IN_S, quick ? 0 : 0.08 + i * STAGGER_S, "power2.out"));
    }
    this.symbols = next;
    await Promise.all(moves);
    // Server truth: a survivor that does not match (never expected) is replaced.
    data.forEach((type, row) => {
      const s = this.symbols[row];
      if (s && s.type !== type && s.type !== MYSTERY_SYMBOL) {
        this.pool.release(s);
        this.symbols[row] = this.place(type, row);
      }
    });
  }

  /** Mystery chests on `rows` flip open into `symbol`. */
  async reveal(rows: number[], symbols: string[], quick: boolean): Promise<void> {
    await Promise.all(
      rows.map(async (row, i) => {
        const chest = this.symbols[row];
        if (!chest) return;
        await new Promise<void>((r) => gsap.to(chest.scale, { x: 0, duration: quick ? 0.06 : 0.16, ease: "power1.in", onComplete: () => r() }));
        this.pool.release(chest);
        const s = this.place(symbols[i], row);
        this.symbols[row] = s;
        s.scale.x = 0;
        await new Promise<void>((r) => gsap.to(s.scale, { x: 1, duration: quick ? 0.06 : 0.2, ease: "back.out(2)", onComplete: () => r() }));
        s.land();
      }),
    );
  }

  private fall(symbol: SymbolView, y: number, duration: number, delay: number, ease: string): Promise<void> {
    return new Promise((resolve) => {
      gsap.to(symbol, {
        y,
        duration,
        delay,
        ease,
        onComplete: () => {
          symbol.land();
          resolve();
        },
      });
    });
  }
}
