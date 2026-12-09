/**
 * playDrops — plays one cascade chain (a base spin or one free spin) from the
 * server's drops. Per winning drop: the winners light up with the drop's win
 * before the multiplier, heroes that paid light their icons, a fireball flies
 * from the shield onto the label and multiplies it, the ladder climbs, then the
 * cascade: the winners leave, H2's light shot gives the shield its extra step
 * (`jump`), the wild appears, H1's light shot makes the second wild (`heroWild`),
 * and the survivors fall.
 * Resolves with the chain's win (currency). `alive()` is the caller's
 * `!exited` check: when it turns false the chain stops where it is.
 */
import type GameContext from "./GameContext";
import type { Coordinate, Drop } from "../server/types";
import { audio } from "../resources/AudioManager";
import { SFX } from "../resources/sounds";
import { H1, H2 } from "../views/HeroIconsView";
import { fmt } from "../util/format";

const cents = (v: number): number => Math.round(v * 100) / 100;

function winCells(d: Drop): Coordinate[] {
  const cells = new Map<string, Coordinate>();
  for (const w of d.wins) for (const c of w.coordinates) cells.set(`${c.reel}:${c.row}`, c);
  return [...cells.values()];
}

/** The shield's fire lands on the label and multiplies it. */
async function multiply(ctx: GameContext, d: Drop): Promise<void> {
  const { panel, fx } = ctx;
  const quick = panel.isQuick;
  await fx.fire.fireball(ctx.ladder.currentGlobal(), panel.winLabelGlobal(), { quick, size: 1.1 });
  audio.play(SFX.upgradeTheMultiplier);
  await panel.multiplyWinLabel(cents(d.win / d.multiplier), d.win, fmt);
}

/** H2 (Athena) paid: her light flies into the shield, which climbs its extra step. */
async function athenaStep(ctx: GameContext, step: number): Promise<void> {
  const quick = ctx.panel.isQuick;
  audio.play(SFX.collectBonus);
  await ctx.fx.light.shot(ctx.heroes.iconGlobal(H2), ctx.ladder.currentGlobal(), { quick, size: 1.2 });
  ctx.heroes.resetIcon(H2);
  await ctx.ladder.advance(step, quick);
}

/** H1 (Odysseus) paid: his light flies into an empty cell, which becomes the second wild. */
async function odysseusWild(ctx: GameContext, cell: Coordinate): Promise<void> {
  audio.play(SFX.collectBonus);
  await ctx.fx.light.shot(ctx.heroes.iconGlobal(H1), ctx.panel.cellGlobal(cell), { quick: ctx.panel.isQuick, size: 1.1, bow: -0.12 });
  ctx.heroes.resetIcon(H1);
  await ctx.panel.spawnWild(cell);
}

export async function playDrops(ctx: GameContext, drops: Drop[], alive: () => boolean, onWin: (chainWin: number) => void): Promise<number> {
  const panel = ctx.panel;
  if (!drops.length) return 0;
  await panel.landFirst(drops[0]);
  if (!alive()) return 0;
  let won = 0;
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    if (!d.wins.length) break;
    panel.showWinLabel(fmt(d.multiplier > 1 ? cents(d.win / d.multiplier) : d.win), winCells(d));
    ctx.heroes.activate(d.wins.map((w) => w.symbol), panel.isQuick);
    await panel.showWins(d);
    if (!alive()) return won;
    if (d.multiplier > 1) {
      await multiply(ctx, d);
      if (!alive()) return won;
    }
    won = cents(won + d.win);
    onWin(won);
    const next = drops[i + 1];
    await ctx.ladder.advance(d.jump && next ? d.step - 1 : d.step, panel.isQuick);
    if (!alive()) return won;
    if (!next) break; // the round hit the max win
    await panel.removeWinners(d);
    if (!alive()) return won;
    if (d.jump) {
      await athenaStep(ctx, d.step);
      if (!alive()) return won;
    }
    if (d.wildFrom) {
      await panel.spawnWild(d.wildFrom);
      if (!alive()) return won;
    }
    if (d.heroWild) {
      await odysseusWild(ctx, d.heroWild);
      if (!alive()) return won;
    }
    await panel.settle(next);
    if (!alive()) return won;
    if (!ctx.turbo) panel.resetQuick();
  }
  panel.hideWinLabel();
  panel.clearSpotlight();
  return won;
}
