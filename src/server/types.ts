/**
 * Wire types — mirror what the odyssey engine sends
 * (C:\Projects\engine\src\engines\odyssey\engine.ts, Sands of Ra's wire with digit ids). Keep in sync.
 *
 * Money (`win`, `roundWin`, `balance`, `spinWin`) is currency. `odd` is bets
 * (pay per way × ways, multiplier excluded). Panels are `panel[reel][row]`.
 *
 * Single call: every /spin is a whole round. `bocSubSpins[0]` is the base
 * spin (its drops: the first panel, then one per cascade); `bocSubSpins[1]`,
 * when present, is the free spins feature with every spin's drops.
 */

export const GameState = { MAIN: "MAIN" } as const;

export type Coordinate = { reel: number; row: number };

/** One paying symbol of a drop. */
export interface DropWin {
  symbol: string;
  reels: number;
  ways: number;
  odd: number;
  multiplier: number;
  win: number;
  coordinates: Coordinate[];
}

/** One panel of a cascade chain. The next drop's panel is what its avalanche produced. */
export interface Drop {
  panel: string[][];
  /** Cells of this panel that came out of a mystery chest (and what they became). */
  mystery: (Coordinate & { symbol: string })[];
  wins: DropWin[];
  /** The multiplier this drop paid with. */
  multiplier: number;
  /** Currency, multiplier included. */
  win: number;
  /** Cells that leave (every winning way's cells). */
  removed: Coordinate[];
  /** The removed cell that becomes a wild and falls with the survivors. */
  wildFrom: Coordinate | null;
  /** The drop paid H1 (Odysseus): a second removed cell that becomes a wild. */
  heroWild: Coordinate | null;
  /** Ladder index after this drop. */
  step: number;
  /** The drop paid H2 (Athena): the ladder skipped a value (`step` already includes it). */
  jump: boolean;
}

export interface BaseSubResult {
  kind: "base";
  mode: string;
  /** Ladder indexes the multiplier jumps over this spin. */
  jumps: number[];
  drops: Drop[];
  spinWin: number;
}

export interface FreeSpinsSubResult {
  kind: "freespins";
  bought: boolean;
  spins: number;
  scatters: number;
  jumps: number[];
  spinsList: { drops: Drop[]; win: number }[];
  spinWin: number;
}

export type SubResult = BaseSubResult | FreeSpinsSubResult;

export type Paytable = Record<string, number[]>;
export type RigEntry = { panel: string[][] };

export interface InitResponse {
  gameId: string;
  playerId: string;
  balance: number;
  bet: number;
  bets: number[];
  state: string;
  currencyCode: string;
  maxWin: number;
  panel: string[][];
  panelNew: string[][];
  paytable: Paytable;
  rigData?: Record<string, RigEntry>;
  wildSymbol?: string;
  scatterSymbols?: string[];
  symbols?: { wild: string; scatter: string; highs: string[]; lows: string[] };
}

export interface SpinResponse {
  roundId?: string;
  panel: string[][];
  panelNew: string[][];
  balance: number;
  /** The whole round's win, capped (currency). */
  roundWin: number;
  totalWin: number;
  odd: number;
  state: string;
  capped?: boolean;
  bocSubSpins?: SubResult[];
  /** Kit compatibility (history replay); always empty here. */
  wins?: unknown[];
}

export function baseOf(data: SpinResponse): BaseSubResult {
  const sub = data.bocSubSpins?.find((s): s is BaseSubResult => s.kind === "base");
  return sub ?? { kind: "base", mode: "main", jumps: [], drops: [{ panel: data.panel, mystery: [], wins: [], multiplier: 1, win: 0, removed: [], wildFrom: null, heroWild: null, step: 0, jump: false }], spinWin: data.roundWin };
}

export function freeSpinsOf(data: SpinResponse | null): FreeSpinsSubResult | null {
  return data?.bocSubSpins?.find((s): s is FreeSpinsSubResult => s.kind === "freespins") ?? null;
}
