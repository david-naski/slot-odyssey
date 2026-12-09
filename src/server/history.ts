/**
 * Round history — wire shapes of the engine's /history and /round endpoints,
 * and the grouping of its rows into whole game rounds.
 *
 * The engine stores one row per /spin request. In this game a bonus is played
 * one respin per request, so a round is its opening spin plus every respin up
 * to the one that pays the bonus (state HOLD_TO_MAIN).
 */
import { BUY_3SC_COST, BUY_RANDOM_COST, GOLDEN_BET_COST, MODE_BUY_3SC, MODE_BUY_RANDOM, MODE_GOLDEN } from "../features/game";
import type { SpinResponse } from "./types";

/** One stored /spin request (newest first in a /history page). */
export interface HistoryRow {
  id: string;
  gameId: string;
  bet: number;
  balanceBefore: number;
  balanceAfter: number;
  roundWin: number;
  state: string;
  /** Unix seconds. */
  createdAt: number;
}

export interface HistoryPage {
  playerId: string;
  rounds: HistoryRow[];
  total: number;
}

export interface RoundDetail extends HistoryRow {
  roundData: SpinResponse;
}

export interface HistoryRound {
  /** Row ids in play order: the opening spin first. */
  ids: string[];
  createdAt: number;
  bet: number;
  /** What the round cost (bet, Bonus Bet or Bonus Buy price). */
  price: number;
  win: number;
  /** Request mode that replays the opening spin's presentation: null, "bet" or "buy". */
  mode: string | null;
  hasBonus: boolean;
  /** False while its bonus is still being played (or its start scrolled out of the page). */
  complete: boolean;
  /** The history list's badge. */
  kind: string;
}

const KIND: Record<string, string> = { [MODE_BUY_3SC]: "Buy 3 Scatters", [MODE_BUY_RANDOM]: "Buy 3-5 Scatters", [MODE_GOLDEN]: "Bonus Bet" };

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.011;

/** Groups a /history page (newest first) into rounds, newest first. */
export function groupRounds(rows: HistoryRow[]): HistoryRound[] {
  const rounds: HistoryRound[] = [];
  let open: HistoryRound | null = null;
  for (const row of [...rows].reverse()) {
    // Single-call engine: every row is a whole round (a bonus is inside its row).
    const respin = false;
    if (!respin) {
      const price = row.balanceBefore - row.balanceAfter + row.roundWin;
      const hasBonus = false;
      const mode = near(price, row.bet * BUY_3SC_COST) ? MODE_BUY_3SC : near(price, row.bet * BUY_RANDOM_COST) ? MODE_BUY_RANDOM : near(price, row.bet * GOLDEN_BET_COST) ? MODE_GOLDEN : null;
      open = {
        ids: [row.id],
        createdAt: row.createdAt,
        bet: row.bet,
        price,
        win: row.roundWin,
        mode,
        hasBonus,
        complete: !hasBonus,
        kind: (mode && KIND[mode]) ?? "Spin",
      };
      rounds.push(open);
    } else if (open && open.hasBonus && !open.complete) {
      open.ids.push(row.id);
      open.win += row.roundWin;
      open.complete = true;
    }
    // a respin whose opening spin is older than this page is skipped
  }
  return rounds.reverse();
}
