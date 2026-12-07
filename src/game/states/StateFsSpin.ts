/**
 * StateFsSpin — ONE free spin, played locally from the server's drops (no
 * request): the columns fall out and drop in, the cascade chain plays, the
 * multiplier keeps climbing across spins. Re-enters itself for the next spin;
 * → FsOutro after the last one.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { playDrops } from "../playDrops";
import { fmt } from "../../util/format";

const BEAT_S = 0.45;

export default class StateFsSpin extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const fs = ctx.freeSpins;
    const spin = fs?.spinsList[ctx.fsIndex];
    if (!fs || !spin) {
      ctx.fsm.go(S.FsOutro);
      return;
    }
    const baseWin = Math.min(ctx.base?.spinWin ?? 0, ctx.response?.roundWin ?? 0);
    ctx.ui.setMode("spinning");
    ctx.fsCounter.setSpin(ctx.fsIndex + 1);
    await ctx.panel.beginSpin();
    if (this.exited) return;
    if (ctx.turbo) ctx.panel.quickStop();
    const before = ctx.fsWinShown;
    await playDrops(ctx, spin.drops, () => !this.exited, (w) => {
      ctx.setWin(baseWin + before + w);
      ctx.fsCounter.setWin(fmt(before + w));
    });
    if (this.exited) return;
    ctx.fsWinShown = Math.round((before + spin.win) * 100) / 100;
    ctx.fsCounter.setWin(ctx.fsWinShown > 0 ? fmt(ctx.fsWinShown) : "");
    ctx.lastPanel = spin.drops[spin.drops.length - 1]?.panel ?? ctx.lastPanel;
    ctx.fsIndex++;
    await ctx.panel.waitQuick(BEAT_S);
    if (this.exited) return;
    ctx.fsm.go(ctx.fsIndex < fs.spinsList.length ? S.FsSpin : S.FsOutro);
  }
}
