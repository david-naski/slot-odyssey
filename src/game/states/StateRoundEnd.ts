/**
 * StateRoundEnd — the base spin has been presented.
 *   no free spins  settle from the response, → Idle
 *   free spins     show the balance WITHOUT the feature's win (it settles at the outro), → FsIntro
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";

export default class StateRoundEnd implements State {
  constructor(private ctx: GameContext) {}

  enter(): void {
    const ctx = this.ctx;
    const data = ctx.response;
    if (!data) {
      ctx.fsm.go(S.Idle);
      return;
    }
    const baseWin = Math.min(ctx.base?.spinWin ?? 0, data.roundWin);
    if (ctx.freeSpins) {
      ctx.displayBalance = Math.round((data.balance - (data.roundWin - baseWin)) * 100) / 100;
      ctx.updateUI();
      ctx.setWin(baseWin);
      ctx.fsm.go(S.FsIntro);
      return;
    }
    ctx.reconcile(data);
    ctx.setWin(data.roundWin);
    ctx.fsm.go(S.Idle);
  }

  exit(): void {}
}
