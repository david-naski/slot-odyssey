/**
 * StateSpinning — a round starts: optimistic display debit, the columns fall
 * out, the /spin request races them. The answer is the WHOLE round (base
 * cascades + any free spins). → Tumble.
 *
 * A failed request rolls the debit back, puts the last panel back, cancels
 * autoplay and returns to Idle after a pause.
 */
import gsap from "gsap";
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { baseOf, freeSpinsOf, type SpinResponse } from "../../server/types";

const FAILED_SPIN_RETRY_DELAY_S = 1.5;

export default class StateSpinning extends RoundState {
  private retryTimer: gsap.core.Tween | null = null;

  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const mode = ctx.nextMode;
    ctx.mode = null;
    const debit = ctx.costOf(mode);
    ctx.displayBalance -= debit;
    ctx.setWin(0);
    ctx.updateUI();
    ctx.hideError();
    ctx.ui.setMode("spinning");
    ctx.ladder.reset([]);
    ctx.heroes.reset(true);
    const out = ctx.panel.beginSpin();
    if (ctx.turbo) ctx.panel.quickStop();

    let data: SpinResponse;
    try {
      [data] = await Promise.all([ctx.connector.spin(ctx.bet, mode), out]);
    } catch (err) {
      console.error("/spin failed:", err);
      if (this.exited) return;
      ctx.displayBalance += debit;
      ctx.updateUI();
      ctx.cancelAutoplay();
      ctx.showError(`Spin failed — ${(err as Error).message ?? "network error"}`);
      await out;
      ctx.panel.setPanel(ctx.lastPanel);
      this.retryTimer = gsap.delayedCall(FAILED_SPIN_RETRY_DELAY_S, () => {
        this.retryTimer = null;
        ctx.fsm.go(S.Idle);
      });
      return;
    }
    if (this.exited) return;
    ctx.response = data;
    ctx.base = baseOf(data);
    ctx.freeSpins = freeSpinsOf(data);
    ctx.ladder.reset(ctx.base.jumps);
    ctx.fsm.go(S.Tumble);
  }

  protected override cleanup(): void {
    this.retryTimer?.kill();
    this.retryTimer = null;
  }
}
