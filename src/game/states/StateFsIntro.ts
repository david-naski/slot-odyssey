/**
 * StateFsIntro — free spins were won (or bought): the bonus intro popup says how
 * many and how the multiplier works, waits for the tap (auto-continues under
 * autoplay / turbo). → FsSpin.
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import TapWait from "./TapWait";

const AUTO_CONTINUE_S = 3;

export default class StateFsIntro implements State {
  private exited = false;
  private readonly tap: TapWait;

  constructor(private ctx: GameContext) {
    this.tap = new TapWait(ctx.ui);
  }

  async enter(): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    const fs = ctx.freeSpins;
    if (!fs) {
      ctx.fsm.go(S.Idle);
      return;
    }
    ctx.ui.setBonusMode(true);
    ctx.ui.setMode("spinning");
    await ctx.bonusIntro.show(
      fs.spins,
      "The shield multiplier doubles with every winning cascade and never resets during the free spins. Every cascade leaves a Trojan Horse wild behind.",
    );
    if (this.exited) return;
    await this.tap.wait(ctx.autoplay.active || ctx.turbo ? AUTO_CONTINUE_S : null);
    if (this.exited) return;
    ctx.enterFreeSpins(fs.spins, fs.jumps);
    await ctx.bonusIntro.hide();
    if (this.exited) return;
    ctx.fsm.go(S.FsSpin);
  }

  exit(): void {
    this.exited = true;
    this.tap.cancel();
    this.ctx.bonusIntro.hideNow();
  }
}
