/**
 * Odyssey — the rules the client needs to PRESENT (never to decide).
 *
 * The engine (C:\Projects\engine\src\engines\odyssey, `gameId: odyssey`, a copy of Sands of Ra's
 * math) is authoritative for every outcome. This file names symbols and mirrors
 * the few config numbers /init does not carry, for labels and rules text.
 *
 * The game: 5x3, 243 ways, left to right from reel 1.
 *   CASCADES      every winning way leaves, the rest falls, the top refills; one of the removed
 *                 cells becomes a WILD that falls with the survivors.
 *   MULTIPLIER    a ladder x1 x2 x4 x8 …: every winning cascade moves it one step for the next
 *                 drop; "jump" steps are skipped (it moves again when it lands on one).
 *                 Base game: resets every spin. Free spins: never resets during the feature.
 *   MYSTERY       canopic chests reveal one symbol for all of them.
 *   FREE SPINS    3+ scatters on the final panel: 7 spins, +2 per extra scatter.
 *   GOLDEN BET    1.5x bet, more scatters.  BONUS BUY 100x (3 scatters) / 200x (3-5 scatters).
 *
 * Wire protocol: single call. One /spin = the whole round (base drops + free spins with
 * every drop); the client plays it back.
 */

export const GAME_TITLE = "Odyssey";
export const REELS = 5;
export const ROWS = 3;

// Wire ids (engine config.json → symbols): highs 1-5, lows 6-10, wild 50, scatter 100.
export const WILD_SYMBOL = "50";
export const SCATTER_SYMBOL = "100";
/** Client-only id: a mystery cell before it reveals. */
export const MYSTERY_SYMBOL = "MYSTERY";

export const HIGH_SYMBOLS = ["1", "2", "3", "4", "5"] as const;
export const LOW_SYMBOLS = ["6", "7", "8", "9", "10"] as const;
export const PAY_SYMBOLS: readonly string[] = [...HIGH_SYMBOLS, ...LOW_SYMBOLS];
export const ALL_SYMBOLS: readonly string[] = [...PAY_SYMBOLS, WILD_SYMBOL, SCATTER_SYMBOL, MYSTERY_SYMBOL];

export const SYMBOL_NAMES: Record<string, string> = {
  "1": "Odysseus",
  "2": "Achilles",
  "3": "Athena",
  "4": "Shield & Sword",
  "5": "Bow & Arrow",
  "6": "A",
  "7": "K",
  "8": "Q",
  "9": "J",
  "10": "10",
  "50": "Trojan Horse Wild",
  "100": "Ship Scatter",
};

/** Reels cycle these while spinning — never a wild or scatter (no teasing). */
export function randomFillerType(): string {
  return PAY_SYMBOLS[Math.floor(Math.random() * PAY_SYMBOLS.length)];
}

/** Engine counter MULTIPLIERS_COUNTER: the ladder. */
export const LADDER: readonly number[] = Array.from({ length: 20 }, (_, i) => 2 ** i);
export function multiplierAt(step: number): number {
  return LADDER[Math.min(step, LADDER.length - 1)];
}

// ── config mirrors (/init does not carry these) ──────────────────────────────
export const GOLDEN_BET_COST = 1.5;
export const BUY_3SC_COST = 100;
export const BUY_RANDOM_COST = 200;
export const FS_BASE_SPINS = 7;
export const FS_PER_EXTRA_SCATTER = 2;
export const MAX_WIN_MULTIPLIER = 20000;
/** Engine export rtp_config 960 main. Display only. */
export const THEORETICAL_RTP = 0.96;

// ── request modes (sent in the `rig` field of /spin) ─────────────────────────
export const MODE_GOLDEN = "bet";
export const MODE_BUY_3SC = "buy:FS_3SC";
export const MODE_BUY_RANDOM = "buy:FS_RANDOM";
export function isBuyMode(mode: string | null): boolean {
  return mode === MODE_BUY_3SC || mode === MODE_BUY_RANDOM;
}
/** What one round requested with `mode` costs, in bets. Rig cheats cost a normal bet. */
export function costOfMode(mode: string | null): number {
  if (mode === MODE_BUY_3SC) return BUY_3SC_COST;
  if (mode === MODE_BUY_RANDOM) return BUY_RANDOM_COST;
  if (mode === MODE_GOLDEN) return GOLDEN_BET_COST;
  return 1;
}

export function multLabel(m: number): string {
  return `x${m}`;
}
