/**
 * GameContext — the shared blackboard every state reads/writes.
 *
 * Views + services are injected once (readonly); round runtime data is mutable.
 * Server-authoritative: a whole round (base cascades + free spins) arrives in
 * one response; `displayBalance` is debited when a paid round starts, held back
 * by the free-spins win while the feature plays, and settled from the response.
 */
import type { StateMachine } from "./StateMachine";
import { S } from "./StateMachine";
import type { Connector } from "../server/Connector";
import type { BaseSubResult, FreeSpinsSubResult, InitResponse, SpinResponse } from "../server/types";
import { GameState } from "../server/types";
import type { AudioManager } from "../resources/AudioManager";
import { MUSIC } from "../resources/sounds";
import { BUY_3SC_COST, GOLDEN_BET_COST, MODE_GOLDEN, costOfMode } from "../features/game";
import { fmt } from "../util/format";
import type PanelView from "../panel/PanelView";
import type UIView from "../ui/UIView";
import type BackgroundView from "../views/BackgroundView";
import type LogoView from "../views/LogoView";
import type FxLayer from "../views/FxLayer";
import type WinPresenter from "../views/WinPresenter";
import type MultiplierShieldView from "../views/MultiplierShieldView";
import type FreeSpinsCounterView from "../views/FreeSpinsCounterView";
import type HeroIconsView from "../views/HeroIconsView";
import type InfoBoardView from "../views/InfoBoardView";
import type { BonusIntroView, TotalWinView } from "../views/BonusPopups";

export interface GameContextDeps {
  fsm: StateMachine;
  background: BackgroundView;
  panel: PanelView;
  logo: LogoView;
  ladder: MultiplierShieldView;
  fsCounter: FreeSpinsCounterView;
  heroes: HeroIconsView;
  infoBoard: InfoBoardView;
  fx: FxLayer;
  winPresenter: WinPresenter;
  bonusIntro: BonusIntroView;
  totalWin: TotalWinView;
  ui: UIView;
  connector: Connector;
  audio: AudioManager;
}

export interface Autoplay {
  armed: number;
  remaining: number;
  active: boolean;
}

export default class GameContext {
  readonly fsm: StateMachine;
  readonly background: BackgroundView;
  readonly panel: PanelView;
  readonly logo: LogoView;
  readonly ladder: MultiplierShieldView;
  readonly fsCounter: FreeSpinsCounterView;
  readonly heroes: HeroIconsView;
  /** The tips board above the panel (the free-spins counter takes its place during free spins). */
  readonly infoBoard: InfoBoardView;
  readonly fx: FxLayer;
  readonly winPresenter: WinPresenter;
  readonly bonusIntro: BonusIntroView;
  readonly totalWin: TotalWinView;
  readonly ui: UIView;
  readonly connector: Connector;
  readonly audio: AudioManager;

  initData: InitResponse | null = null;
  response: SpinResponse | null = null;
  /** The base spin of `response`. */
  base: BaseSubResult | null = null;
  /** The free spins of `response` (null when the round has none). */
  freeSpins: FreeSpinsSubResult | null = null;
  /** Index of the free spin being played. */
  fsIndex = 0;
  /** Free-spins win shown so far (currency). */
  fsWinShown = 0;
  serverState: string = GameState.MAIN;
  lastPanel: string[][] = [];

  displayBalance = 0;
  bet = 1;
  bets: number[] = [1];
  autoplay: Autoplay = { armed: 0, remaining: 0, active: false };
  turbo = false;
  goldenBet = false;
  mode: string | null = null;
  /**
   * The bought feature (a buy card's mode) that every spin plays while slot-kit settings `resetFeature` is false:
   * picked in the Bonus Buy popup, kept until the player turns it off on the spin button's tag or picks another one.
   */
  activeFeature: string | null = null;
  inFreeSpins = false;

  constructor(d: GameContextDeps) {
    this.fsm = d.fsm;
    this.background = d.background;
    this.panel = d.panel;
    this.logo = d.logo;
    this.ladder = d.ladder;
    this.fsCounter = d.fsCounter;
    this.heroes = d.heroes;
    this.infoBoard = d.infoBoard;
    this.fx = d.fx;
    this.winPresenter = d.winPresenter;
    this.bonusIntro = d.bonusIntro;
    this.totalWin = d.totalWin;
    this.ui = d.ui;
    this.ui.on("featureCancelled", () => {
      this.activeFeature = null;
      this.updateUI();
    });
    this.connector = d.connector;
    this.audio = d.audio;
  }

  get nextMode(): string | null {
    return this.mode ?? this.activeFeature ?? (this.goldenBet ? MODE_GOLDEN : null);
  }

  costOf(mode: string | null): number {
    return costOfMode(mode) * this.bet;
  }

  canAfford(mode: string | null): boolean {
    return this.displayBalance >= this.costOf(mode);
  }

  amountText(value: number): string {
    return fmt(value * this.bet);
  }

  updateUI(): void {
    this.ui.setBalance(this.displayBalance);
    this.ui.setBet(this.bet);
    this.ui.setCosts(GOLDEN_BET_COST * this.bet, BUY_3SC_COST * this.bet);
    this.ui.setGoldenBet(this.goldenBet);
    this.ui.setActiveFeature(this.activeFeature, this.activeFeature ? this.costOf(this.activeFeature) : 0);
  }

  setWin(amount: number): void {
    this.ui.setWin(amount);
  }

  reconcile(data: SpinResponse): void {
    this.displayBalance = data.balance;
    this.serverState = data.state;
    this.updateUI();
  }

  // ── replay of a past round ───────────────────────────────────────────────
  private replaySaved: { balance: number; bet: number; goldenBet: boolean; activeFeature: string | null } | null = null;

  get replaying(): boolean {
    return this.replaySaved !== null;
  }

  startReplay(responses: SpinResponse[], bet: number, mode: string | null): void {
    if (this.replaySaved || !responses.length) return;
    this.cancelAutoplay();
    this.replaySaved = { balance: this.displayBalance, bet: this.bet, goldenBet: this.goldenBet, activeFeature: this.activeFeature };
    this.bet = bet;
    this.goldenBet = false;
    this.activeFeature = null;
    this.displayBalance = responses[0].balance - responses[0].roundWin + costOfMode(mode) * bet;
    this.connector.beginReplay(responses);
    this.mode = mode;
    this.fsm.go(S.Spinning);
  }

  endReplay(): void {
    const saved = this.replaySaved;
    if (!saved) return;
    this.replaySaved = null;
    this.connector.endReplay();
    this.displayBalance = saved.balance;
    this.bet = saved.bet;
    this.goldenBet = saved.goldenBet;
    this.activeFeature = saved.activeFeature;
    this.setWin(0);
    this.onReplayEnded?.();
  }

  onReplayEnded: (() => void) | null = null;

  cancelAutoplay(): void {
    this.autoplay = { armed: 0, remaining: 0, active: false };
    this.ui.setAutoplayCount(null);
  }

  showError(message: string, seconds?: number): void {
    this.ui.showError(message, seconds);
  }

  hideError(): void {
    this.ui.hideError();
  }

  quickStop(): void {
    this.panel.quickStop();
    this.winPresenter.skip();
  }

  // ── free spins scenery ───────────────────────────────────────────────────
  enterFreeSpins(spins: number, jumps: number[]): void {
    this.inFreeSpins = true;
    this.fsIndex = 0;
    this.fsWinShown = 0;
    this.ladder.reset(jumps);
    this.heroes.reset(true);
    this.heroes.spread(true);
    this.fsCounter.show(spins);
    this.infoBoard.visible = false;
    this.background.setBonus(true);
    this.audio.setMusic(MUSIC.bonus);
    this.ui.setBonusMode(true);
  }

  leaveFreeSpins(): void {
    this.inFreeSpins = false;
    this.heroes.reset();
    this.heroes.spread(false);
    this.fsCounter.hide();
    this.infoBoard.visible = true;
    this.background.setBonus(false);
    this.audio.setMusic(MUSIC.main);
    this.ui.setBonusMode(false);
  }
}
