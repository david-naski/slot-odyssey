/**
 * GameScene — builds the scene graph, wires the GameContext, registers the
 * flow states and starts at Boot. Nothing here reacts to gameplay.
 *
 *   Boot → Idle ─► Spinning ─► Tumble ─► RoundWin ─► Scatters ─► RoundEnd ─► Idle
 *                                                                  │ free spins
 *                                  FsIntro ─► FsSpin ⟲ ─► FsOutro ─► Idle
 */
import * as PIXI from "pixi.js";
import { Connector } from "../server/Connector";
import { audio } from "../audio/AudioManager";
import type { Layout } from "../util/Layout";
import { THEORETICAL_RTP } from "../features/game";
import PanelView, { PANEL_H, PANEL_W } from "../panel/PanelView";
import BackgroundView from "../views/BackgroundView";
import LogoView from "../views/LogoView";
import MultiplierShieldView from "../views/MultiplierShieldView";
import FreeSpinsCounterView from "../views/FreeSpinsCounterView";
import FxLayer from "../views/FxLayer";
import WinPresenter from "../views/WinPresenter";
import { BonusIntroView, TotalWinView } from "../views/BonusPopups";
import UIView from "../ui/UIView";
import InfoPopup from "../ui/InfoPopup";
import { ReplayBanner, buildHistoryPage, buildInfoFrame, buildMessagePage, type InfoTab } from "../ui/HistoryView";
import { groupRounds, type HistoryRound } from "../server/history";
import { buildGameRules, extractRulesImages } from "../ui/GameRules";
import { S, StateMachine } from "../game/StateMachine";
import GameContext from "../game/GameContext";
import StateBoot from "../game/states/StateBoot";
import StateIdle from "../game/states/StateIdle";
import StateSpinning from "../game/states/StateSpinning";
import StateTumble from "../game/states/StateTumble";
import StateRoundWin from "../game/states/StateRoundWin";
import StateScatters from "../game/states/StateScatters";
import StateRoundEnd from "../game/states/StateRoundEnd";
import StateFsIntro from "../game/states/StateFsIntro";
import StateFsSpin from "../game/states/StateFsSpin";
import StateFsOutro from "../game/states/StateFsOutro";
import type { Scene } from "./Scene";

/** The frame art around the window, in panel units (FRAME is 1400 x 944 with a 1231 x 821 window). */
const FRAME_HALF_H = (PANEL_H / 2) * (944 / 821);
const FRAME_SIDE = (PANEL_W * (1400 / 1231) - PANEL_W) / 2;

export default class GameScene implements Scene {
  readonly view = new PIXI.Container();
  private readonly ctx: GameContext;
  private readonly fsm = new StateMachine();
  private readonly infoPopup = new InfoPopup();
  private readonly replayBanner = new ReplayBanner();
  private rulesImages: Record<string, string> | null = null;

  constructor(private readonly app: PIXI.Application) {
    const params = new URLSearchParams(window.location.search);
    const cheatsEnabled = import.meta.env.DEV || params.get("cheats") === "1";

    const background = new BackgroundView();
    const panel = new PanelView();
    const logo = new LogoView(560);
    const ladder = new MultiplierShieldView();
    const fsCounter = new FreeSpinsCounterView();
    const fx = new FxLayer();
    const winPresenter = new WinPresenter();
    const bonusIntro = new BonusIntroView();
    const totalWin = new TotalWinView();
    const ui = new UIView({ cheatsEnabled });
    this.view.addChild(background, panel, logo, ladder, fsCounter, fx, winPresenter, bonusIntro, totalWin, ui);

    const fsm = this.fsm;
    const ctx = (this.ctx = new GameContext({ fsm, background, panel, logo, ladder, fsCounter, fx, winPresenter, bonusIntro, totalWin, ui, connector: new Connector(), audio }));
    fsm.register(S.Boot, new StateBoot(ctx));
    fsm.register(S.Idle, new StateIdle(ctx));
    fsm.register(S.Spinning, new StateSpinning(ctx));
    fsm.register(S.Tumble, new StateTumble(ctx));
    fsm.register(S.RoundWin, new StateRoundWin(ctx));
    fsm.register(S.Scatters, new StateScatters(ctx));
    fsm.register(S.RoundEnd, new StateRoundEnd(ctx));
    fsm.register(S.FsIntro, new StateFsIntro(ctx));
    fsm.register(S.FsSpin, new StateFsSpin(ctx));
    fsm.register(S.FsOutro, new StateFsOutro(ctx));

    ui.on("turboChanged", (on: boolean) => {
      ctx.turbo = on;
    });
    ui.on("info", () => void this.openInfo("rules"));
    ctx.onReplayEnded = () => this.replayBanner.hide();

    if (cheatsEnabled) {
      (window as unknown as { __game: unknown }).__game = { ctx, fsm, S };
    }
  }

  start(): void {
    this.fsm.go(S.Boot);
  }

  layout(l: Layout): void {
    const { background, panel, logo, ladder, fsCounter, winPresenter, bonusIntro, totalWin, ui } = this.ctx;
    background.layout(l);
    if (l.portrait) {
      const s = Math.min(1.25, (l.halfWidth * 2 - 40) / (PANEL_W + 2 * FRAME_SIDE));
      panel.scale.set(s);
      panel.position.set(0, 20);
      ladder.scale.set(0.15);
      ladder.position.set(l.halfWidth - 150, panel.y - FRAME_HALF_H * s - 95);
      fsCounter.scale.set(0.8);
      fsCounter.position.set(0, panel.y + FRAME_HALF_H * s + 60);
      logo.scale.set(0.75);
      logo.position.set(-l.halfWidth + 230, -700);
    } else {
      const s = Math.min(1.3, (l.halfWidth * 2 - 2 * 330) / (PANEL_W + 2 * FRAME_SIDE), 820 / (2 * FRAME_HALF_H));
      panel.scale.set(s);
      panel.position.set(0, -45);
      const right = (PANEL_W / 2 + FRAME_SIDE) * s;
      // The control bar owns the right edge, so the shield stack stands left of the panel, under the logo.
      ladder.scale.set(0.16);
      ladder.position.set(-Math.min(right + 140, l.halfWidth - 110), panel.y + FRAME_HALF_H * s - 95);
      fsCounter.scale.set(0.75);
      fsCounter.position.set(0, panel.y - FRAME_HALF_H * s - 28);
      logo.scale.set(0.62);
      logo.position.set(-Math.min(right + 180, l.halfWidth - 175), -330);
    }
    winPresenter.layout(l);
    bonusIntro.layout(l);
    totalWin.layout(l);
    ui.layout(l);
  }

  private async openInfo(tab: InfoTab): Promise<void> {
    const ctx = this.ctx;
    const init = ctx.initData;
    if (!init) return;
    const show = (page: HTMLElement): void => this.infoPopup.show(buildInfoFrame(tab, page, (t) => void this.openInfo(t)));
    if (tab === "rules") {
      this.rulesImages ??= await extractRulesImages(this.app.renderer);
      show(buildGameRules({ init, bet: ctx.bet, images: this.rulesImages, rtpPercent: THEORETICAL_RTP * 100 }));
      return;
    }
    show(buildMessagePage("Loading…"));
    try {
      const page = await ctx.connector.history();
      if (!this.infoPopup.isOpen) return;
      const idle = this.fsm.activeKey === S.Idle && !ctx.autoplay.active && !ctx.replaying;
      show(buildHistoryPage(groupRounds(page.rounds), idle, (round) => void this.replay(round)));
    } catch (err) {
      console.error("/history failed:", err);
      if (this.infoPopup.isOpen) show(buildMessagePage("Could not load the round history. Try again in a moment."));
    }
  }

  private async replay(round: HistoryRound): Promise<void> {
    const ctx = this.ctx;
    this.infoPopup.hide();
    try {
      const details = await Promise.all(round.ids.map((id) => ctx.connector.round(id)));
      if (this.fsm.activeKey !== S.Idle || ctx.autoplay.active || ctx.replaying) return;
      this.replayBanner.show(round);
      ctx.startReplay(details.map((d) => d.roundData), round.bet, round.mode);
    } catch (err) {
      console.error("/round failed:", err);
      ctx.showError("Could not load that round. Try again in a moment.", 2.5);
    }
  }

  dispose(): void {}
}
