/**
 * UIView — the control bar and its popups. Pure presentation + input:
 *   emits  "spin" | "stop" | "betChanged"(bet) | "autoplayArmed"(count)
 *          | "cheatSelected"(key) | "buySelected"(mode) | "goldenBetChanged"(on)
 *          | "screenTap" | "turboChanged"(on) | "info"
 *   takes  setMode / setBonusMode / setBalance / setWin / setBet / setCosts /
 *          setGoldenBet / setAutoplayCount / showError / layout.
 *
 * The control bar is the Gannicus UI kit (uiAtlas). On top of it this game
 * adds the Bonus Buy button + popup and the Golden Bet toggle.
 *
 * StateIdle's subscription lifetime is the real input guard; `setMode` only
 * makes the controls LOOK (and feel) enabled or not. A full-screen catcher
 * under the buttons turns any other tap into "screenTap" (quick stop,
 * continue a popup); it closes an open list popup first.
 */
import * as PIXI from "pixi.js";
import { FONTS, tex } from "../assets/assets";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import gsap from "gsap";
import { fmt } from "../util/format";
import type { Layout } from "../util/Layout";
import { IconButton, LabelToggle, SpinButton, ToggleButton } from "./buttons";
import UIButton from "./UIButton";
import ListPopup from "./ListPopup";
import TextTitlePair from "./TextTitlePair";

export type UIMode = "idle" | "spinning" | "locked";

const AUTOPLAY_OPTIONS = [10, 20, 30, 50, 100, 250, 500, -1];

export default class UIView extends PIXI.Container {
  private readonly catcher: PIXI.Graphics;
  private readonly bottomCover = new PIXI.Graphics();
  private readonly bar: PIXI.Sprite;
  private readonly balance: TextTitlePair;
  private readonly win: TextTitlePair;
  private readonly betButton: IconButton;
  private readonly betTitle: PIXI.Text;
  private readonly betValue: PIXI.Text;
  private readonly spinButton = new SpinButton();
  private readonly autoplayButton = new IconButton("autoplayButton.webp");
  private readonly turboButton = new ToggleButton("fastOff.webp", "fastOn.webp");
  private readonly soundButton = new ToggleButton("soundOff.webp", "soundOn.webp", true);
  private readonly infoButton = new IconButton("info.webp");
  private readonly buyButton = new IconButton("buyButton.webp");
  private readonly goldenToggle = new LabelToggle("GOLDEN BET", 230, 64);
  private readonly cheatButton = new UIButton<string>("RIG", "rig", 110, 56);
  private readonly buyPopup = new ListPopup<string>("Bonus Buy", 2, 620, 420, 260);
  private readonly betPopup = new ListPopup<number>("Bet", 4, 700, 700);
  private readonly autoplayPopup = new ListPopup<number>("Autoplay", 3, 500, 700);
  private readonly cheatPopup = new ListPopup<string>("Cheats", 3, 700, 700, 200);
  private readonly errorBox = new PIXI.Container();
  private readonly errorText: PIXI.Text;

  private mode: UIMode = "locked";
  private bonusMode = false;
  private canConfigure = false;
  private errorTimer: gsap.core.Tween | null = null;
  private cheatsEnabled: boolean;
  private hasCheats = false;
  private portrait = false;

  constructor(opts: { cheatsEnabled: boolean }) {
    super();
    this.cheatsEnabled = opts.cheatsEnabled;

    // Full-screen tap catcher — sits under every button, above the scene.
    this.catcher = new PIXI.Graphics().rect(-4096, -4096, 8192, 8192).fill({ color: 0xffffff, alpha: 1 });
    this.catcher.alpha = 0;
    this.catcher.eventMode = "static";
    this.catcher.on("pointertap", () => this.handleScreenTap());
    this.addChild(this.catcher);

    this.addChild(this.bottomCover);
    this.bar = new PIXI.Sprite(tex("ui", "bottomBar.webp"));
    this.bar.anchor.set(0.5);
    this.addChild(this.bar);

    this.balance = new TextTitlePair("Balance", fmt(0), 30, 20);
    this.win = new TextTitlePair("Win", fmt(0), 30, 20);
    this.addChild(this.balance, this.win);

    // Bet button: sprite + "Bet" title + amount.
    this.betButton = new IconButton("betButton.webp");
    const betStyle = { fill: 0xffffff, fontWeight: "bold" as const, fontSize: 40, fontFamily: FONTS.ui, stroke: { color: 0x000000, width: 2 } };
    this.betTitle = new PIXI.Text({ text: "Bet", style: betStyle });
    this.betValue = new PIXI.Text({ text: "", style: betStyle });
    this.betValue.anchor.set(0.5);
    this.betValue.y = -8;
    this.betButton.addChild(this.betTitle, this.betValue);
    this.addChild(this.betButton);

    this.addChild(this.autoplayButton, this.turboButton, this.soundButton, this.infoButton);
    this.addChild(this.buyButton, this.goldenToggle, this.cheatButton, this.spinButton);
    this.infoButton.scale.set(0.5);
    this.cheatButton.visible = this.cheatsEnabled;

    this.addChild(this.betPopup, this.autoplayPopup, this.cheatPopup, this.buyPopup);

    // Error banner (boot/spin failures).
    const bg = new PIXI.Graphics().roundRect(-420, -60, 840, 120, 16).fill({ color: 0x000000, alpha: 0.85 }).stroke({ width: 3, color: 0xc0392b });
    this.errorText = new PIXI.Text({
      text: "",
      style: { fill: 0xffffff, fontSize: 26, fontFamily: FONTS.ui, align: "center", wordWrap: true, wordWrapWidth: 800 },
    });
    this.errorText.anchor.set(0.5);
    this.errorBox.addChild(bg, this.errorText);
    this.errorBox.visible = false;
    this.errorBox.eventMode = "static";
    this.addChild(this.errorBox);

    this.wireButtons();
    window.addEventListener("keydown", (e) => this.onKeyDown(e));
    this.setMode("locked");
  }

  private click(): void {
    audio.play(SFX.buttonClick);
  }

  private wireButtons(): void {
    this.spinButton.on("press", () => {
      this.click();
      this.closePopups();
      if (this.mode === "idle") this.emit("spin");
      else if (this.mode === "spinning") this.emit("stop");
    });
    this.autoplayButton.on("press", () => {
      this.click();
      this.togglePopup(this.autoplayPopup);
    });
    this.betButton.on("press", () => {
      this.click();
      this.togglePopup(this.betPopup);
    });
    this.cheatButton.on("select", () => {
      if (!this.canConfigure) return;
      this.click();
      this.togglePopup(this.cheatPopup);
    });
    this.buyButton.on("press", () => {
      this.click();
      this.togglePopup(this.buyPopup);
    });
    this.goldenToggle.on("toggle", (on: boolean) => {
      this.click();
      this.closePopups();
      this.emit("goldenBetChanged", on);
    });
    this.buyPopup.on("select", (mode: string) => {
      this.click();
      this.buyPopup.hide();
      this.buyPopup.select(null);
      this.emit("buySelected", mode);
    });
    this.turboButton.on("toggle", (on: boolean) => {
      this.click();
      this.emit("turboChanged", on);
    });
    this.soundButton.on("toggle", (on: boolean) => {
      audio.setMuted(!on);
      this.click();
    });
    this.infoButton.on("press", () => {
      this.click();
      this.closePopups();
      this.emit("info");
    });

    this.betPopup.on("select", (bet: number) => {
      this.click();
      this.setBet(bet);
      this.betPopup.hide();
      this.emit("betChanged", bet);
    });
    this.autoplayPopup.on("select", (count: number) => {
      this.click();
      this.autoplayPopup.hide();
      this.setAutoplayCount(count);
      this.emit("autoplayArmed", count);
    });
    this.cheatPopup.on("select", (key: string) => {
      this.click();
      this.cheatPopup.hide();
      this.emit("cheatSelected", key);
    });
  }

  private togglePopup(popup: ListPopup<unknown>): void {
    const open = popup.isOpen;
    this.closePopups();
    if (!open) popup.show();
  }

  closePopups(): void {
    this.betPopup.hide();
    this.autoplayPopup.hide();
    this.cheatPopup.hide();
    this.buyPopup.hide();
  }

  get hasOpenPopup(): boolean {
    return this.betPopup.isOpen || this.autoplayPopup.isOpen || this.cheatPopup.isOpen || this.buyPopup.isOpen;
  }

  /** Any tap that no button handled. */
  handleScreenTap(): void {
    if (this.hasOpenPopup) {
      this.closePopups();
      return;
    }
    this.emit("screenTap");
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code !== "Space" && e.code !== "Enter") return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    e.preventDefault();
    if (e.repeat) return;
    if (this.hasOpenPopup) {
      this.closePopups();
      return;
    }
    if (this.mode === "idle") this.emit("spin");
    else if (this.mode === "spinning") this.emit("stop");
    else this.emit("screenTap");
  }

  // ── state the flow pushes in ──────────────────────────────────────────────

  /** `buyOptions`: the Bonus Buy choices (label + the mode sent with the spin). */
  setup(bets: number[], bet: number, cheats: string[], buyOptions: { label: string; value: string }[]): void {
    this.buyPopup.setItems(buyOptions);
    this.betPopup.setItems(
      bets.map((b) => ({ label: fmt(b), value: b })),
      bet,
    );
    this.autoplayPopup.setItems(AUTOPLAY_OPTIONS.map((n) => ({ label: n < 0 ? "∞" : String(n), value: n })));
    this.cheatPopup.setItems(cheats.map((c) => ({ label: c, value: c })));
    this.hasCheats = cheats.length > 0;
    this.setBet(bet);
    this.refreshSideButtons(this.mode === "idle");
  }

  /** idle = accepting a spin; spinning = stop button live; locked = nothing (popups / boot). */
  setMode(mode: UIMode): void {
    this.mode = mode;
    if (mode !== "idle") this.closePopups();
    const idle = mode === "idle";
    this.spinButton.visible = mode !== "locked";
    this.spinButton.setStopIcon(mode === "spinning");
    this.spinButton.setEnabled(mode !== "locked");
    this.refreshSideButtons(idle);
  }

  /** During a bonus the bet / autoplay / buy / golden-bet / cheat controls are hidden. */
  setBonusMode(on: boolean): void {
    this.bonusMode = on;
    this.refreshSideButtons(this.mode === "idle");
  }

  private refreshSideButtons(idle: boolean): void {
    const canConfigure = idle && !this.bonusMode;
    this.canConfigure = canConfigure;
    this.betButton.setEnabled(canConfigure);
    this.autoplayButton.setEnabled(canConfigure);
    this.buyButton.setEnabled(canConfigure);
    this.goldenToggle.setEnabled(canConfigure);
    this.cheatButton.alpha = canConfigure ? 1 : 0.4;
    this.betButton.visible = !this.bonusMode;
    this.autoplayButton.visible = !this.bonusMode;
    this.buyButton.visible = !this.bonusMode;
    this.goldenToggle.visible = !this.bonusMode;
    this.cheatButton.visible = this.cheatsEnabled && this.hasCheats && !this.bonusMode;
    this.infoButton.setEnabled(idle || this.mode === "locked");
  }

  setBalance(v: number): void {
    this.balance.setText(fmt(v));
  }

  setWin(v: number): void {
    this.win.setText(fmt(v));
  }

  setBet(v: number): void {
    this.betValue.text = fmt(v);
    this.betPopup.select(v);
  }

  /** Price tags: what a Golden Bet spin and a Bonus Buy cost at the current bet. */
  setCosts(goldenCost: number, buyCost: number): void {
    this.goldenToggle.setSubLabel(fmt(goldenCost));
    this.buyPopup.setTitle(`Bonus Buy \u2014 from ${fmt(buyCost)}`);
  }

  setGoldenBet(on: boolean): void {
    this.goldenToggle.setValue(on);
  }

  setAutoplayCount(count: number | null): void {
    this.spinButton.setCount(count);
  }

  setTurbo(on: boolean): void {
    this.turboButton.setValue(on);
  }

  /** Show the banner; with `seconds` it hides itself again. */
  showError(message: string, seconds?: number): void {
    this.errorTimer?.kill();
    this.errorTimer = null;
    this.errorText.text = message;
    this.errorBox.visible = true;
    if (seconds) this.errorTimer = gsap.delayedCall(seconds, () => this.hideError());
  }

  hideError(): void {
    this.errorTimer?.kill();
    this.errorTimer = null;
    this.errorBox.visible = false;
  }

  // ── layout (positions tuned to the bar art) ───────────────────────────────
  layout(l: Layout): void {
    this.portrait = l.portrait;
    this.balance.setPortrait(l.portrait);
    this.win.setPortrait(l.portrait);
    this.errorBox.position.set(0, l.portrait ? -700 : -380);

    if (l.portrait) {
      this.bar.texture = tex("ui", "bottomBarPortrait.webp");
      this.bar.width = 1920 * l.ratio;
      this.bar.y = 800;
      this.balance.setFontSize(40);
      this.balance.scale.set(1);
      this.balance.position.set(-320, 880);
      this.win.setFontSize(40);
      this.win.scale.set(1);
      this.win.position.set(0, 880);
      this.betButton.scale.set(1);
      this.betButton.position.set(350, 880);
      this.betTitle.position.set(-this.betTitle.width / 2, -this.betButton.iconHeight / 2 - this.betTitle.height - 4);

      const y = 650;
      this.autoplayButton.scale.set(2);
      this.autoplayButton.position.set(-210, y);
      this.turboButton.scale.set(2);
      this.turboButton.position.set(380, y);
      this.soundButton.scale.set(2);
      this.soundButton.position.set(-390, y);
      this.spinButton.scale.set(1.5);
      this.spinButton.position.set(0, y);
      this.buyButton.scale.set(1.3);
      this.buyButton.position.set(220, y);
      this.goldenToggle.scale.set(1.25);
      this.goldenToggle.position.set(300, 500);
      this.cheatButton.scale.set(1.25);
      this.cheatButton.position.set(-340, 500);
      this.infoButton.scale.set(0.5);
      this.infoButton.position.set(-300, 740);

      for (const p of [this.betPopup, this.autoplayPopup, this.cheatPopup, this.buyPopup]) p.scale.set(1.3);
      this.bottomCover.clear().rect(-2048, 950, 4096, 512).fill(0x000000);
    } else {
      const k = Math.max(1.7 / l.ratio, 1) * 1.1;
      this.bar.texture = tex("ui", "bottomBar.webp");
      this.bar.width = 2600;
      this.bar.y = 470;
      this.balance.setFontSize(40);
      this.balance.scale.set(0.7);
      this.balance.position.set(-750 / k, 515);
      this.win.setFontSize(40);
      this.win.scale.set(0.7);
      this.win.position.set(0, 515);
      this.betButton.scale.set(0.7);
      this.betButton.position.set(340 / k, 515);
      this.betTitle.position.set(-this.betButton.iconWidth / 2 - this.betTitle.width - 10, -this.betTitle.height / 2);

      this.autoplayButton.scale.set(1);
      this.autoplayButton.position.set(650 / k, 500);
      this.turboButton.scale.set(1);
      this.turboButton.position.set(550 / k, 500);
      this.soundButton.scale.set(1);
      this.soundButton.position.set(-800 / k, 450);
      this.spinButton.scale.set(1);
      this.spinButton.position.set(900 / k, 450);
      this.buyButton.scale.set(1);
      this.buyButton.position.set(900 / k, 290);
      this.goldenToggle.scale.set(0.85);
      this.goldenToggle.position.set(900 / k, 185);
      this.cheatButton.scale.set(0.85);
      this.cheatButton.position.set(900 / k, 110);
      this.infoButton.scale.set(0.32);
      this.infoButton.position.set(-890 / k, 450);

      for (const p of [this.betPopup, this.autoplayPopup, this.cheatPopup, this.buyPopup]) p.scale.set(1);
      this.bottomCover.clear().rect(-2048, 540, 4096, 512).fill(0x000000);
    }
  }

  get isPortrait(): boolean {
    return this.portrait;
  }
}
