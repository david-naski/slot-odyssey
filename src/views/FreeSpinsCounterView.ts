/**
 * FreeSpinsCounterView — during free spins: "FREE SPIN 3 / 7" and the
 * feature's running win, on a lapis plate under the multiplier ladder.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS } from "../assets/assets";

export default class FreeSpinsCounterView extends PIXI.Container {
  private readonly spins: PIXI.Text;
  private readonly win: PIXI.Text;
  private total = 0;

  constructor() {
    super();
    const plate = new PIXI.Graphics()
      .roundRect(-300, -34, 600, 68, 18)
      .fill({ color: 0x0d0a26, alpha: 0.85 })
      .stroke({ color: 0xd9a441, width: 3 });
    const style = (fill: number): Partial<PIXI.TextStyleOptions> => ({
      fontFamily: FONTS.text,
      fontWeight: "bold",
      fontSize: 30,
      fill,
      stroke: { color: 0x000000, width: 4, join: "round" },
    });
    this.spins = new PIXI.Text({ text: "", style: style(0xffe27a) });
    this.spins.anchor.set(0, 0.5);
    this.spins.x = -280;
    this.win = new PIXI.Text({ text: "", style: style(0xffffff) });
    this.win.anchor.set(1, 0.5);
    this.win.x = 280;
    this.addChild(plate, this.spins, this.win);
    this.visible = false;
  }

  show(total: number): void {
    this.total = total;
    this.setSpin(0);
    this.setWin("");
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
  }

  setSpin(n: number): void {
    this.spins.text = n > 0 ? `FREE SPIN ${n} / ${this.total}` : `${this.total} FREE SPINS`;
    gsap.fromTo(this.spins.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.3, ease: "back.out(2)" });
  }

  setWin(text: string): void {
    this.win.text = text ? `WIN ${text}` : "";
  }
}
