/**
 * StateRoundWin — the base spin's total (all its cascades) gets its tiered
 * celebration (with MAX WIN REACHED when the base spin hit the cap). Free spins
 * are celebrated at their own outro. → Scatters.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";

export default class StateRoundWin extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const data = ctx.response;
    const win = Math.min(ctx.base?.spinWin ?? 0, data?.roundWin ?? 0);
    if (win > 0) {
      ctx.setWin(win);
      const capped = !!data?.capped && (data.bocSubSpins?.length ?? 1) < 2;
      await ctx.winPresenter.show(win, win / ctx.bet, capped ? "MAX WIN REACHED" : "");
      if (this.exited) return;
    }
    ctx.fsm.go(S.Scatters);
  }
}
