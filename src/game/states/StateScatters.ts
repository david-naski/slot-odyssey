/**
 * StateScatters — when the round carries free spins, the scatters of the final
 * panel glow and burst (3+ start the feature). Skipped otherwise. → RoundEnd.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { SFX } from "../../resources/sounds";
import { SCATTER_SYMBOL } from "../../features/game";
import type { Coordinate } from "../../server/types";

export default class StateScatters extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const last = ctx.base?.drops[ctx.base.drops.length - 1];
    if (!ctx.freeSpins || !last) {
      ctx.fsm.go(S.RoundEnd);
      return;
    }
    const cells: Coordinate[] = [];
    last.panel.forEach((col, reel) => col.forEach((s, row) => s === SCATTER_SYMBOL && cells.push({ reel, row })));
    ctx.audio.play(SFX.freeSpinPopup);
    for (const c of cells) ctx.fx.burstAt(ctx.panel.cellGlobal(c), 0xffc04a, 3);
    await ctx.panel.showScatters(cells);
    if (this.exited) return;
    ctx.fsm.go(S.RoundEnd);
  }
}
