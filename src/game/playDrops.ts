/**
 * playDrops — plays one cascade chain (a base spin or one free spin) from the
 * server's drops: the first panel drops in, then for every winning drop its
 * wins light up with the multiplier they paid with, the ladder climbs, the
 * winners leave, a wild appears, the survivors fall and the refills drop in.
 * Resolves with the chain's win (currency). `alive()` is the caller's
 * `!exited` check: when it turns false the chain stops where it is.
 */
import type GameContext from "./GameContext";
import type { Drop } from "../server/types";
import { multLabel } from "../features/game";
import { fmt } from "../util/format";

export async function playDrops(ctx: GameContext, drops: Drop[], alive: () => boolean, onWin: (chainWin: number) => void): Promise<number> {
  const panel = ctx.panel;
  if (!drops.length) return 0;
  await panel.landFirst(drops[0]);
  if (!alive()) return 0;
  let won = 0;
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    if (!d.wins.length) break;
    panel.setCaption(`${multLabel(d.multiplier)}  ·  ${fmt(d.win)}`);
    await panel.showWins(d);
    if (!alive()) return won;
    won = Math.round((won + d.win) * 100) / 100;
    onWin(won);
    await ctx.ladder.advance(d.step, panel.isQuick);
    if (!alive()) return won;
    const next = drops[i + 1];
    if (!next) break; // the round hit the max win
    await panel.cascade(d, next);
    if (!alive()) return won;
  }
  panel.clearSpotlight();
  return won;
}
