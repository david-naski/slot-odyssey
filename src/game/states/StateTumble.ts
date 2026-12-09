/**
 * StateTumble — the base spin's cascade chain plays out (see playDrops); the
 * win readout climbs with every paying drop; the hero icons go dark at its end. → RoundWin.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { playDrops } from "../playDrops";

export default class StateTumble extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const base = ctx.base;
    if (!base) {
      ctx.fsm.go(S.RoundEnd);
      return;
    }
    await playDrops(ctx, base.drops, () => !this.exited, (w) => ctx.setWin(w));
    if (this.exited) return;
    ctx.heroes.reset();
    ctx.lastPanel = base.drops[base.drops.length - 1]?.panel ?? ctx.lastPanel;
    ctx.fsm.go(S.RoundWin);
  }
}
