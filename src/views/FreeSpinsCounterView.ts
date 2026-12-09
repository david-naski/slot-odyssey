/**
 * FreeSpinsCounterView — during free spins: the logo's sun between the hero medallions
 * (placed on the hero icons by GameScene) with "3/7" in its disc.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, theme } from "../resources/assets";

const SUN_H = 196;

export default class FreeSpinsCounterView extends PIXI.Container {
  private readonly face = new PIXI.Container();
  private readonly count: PIXI.Text;
  private total = 0;

  constructor() {
    super();
    const art = new PIXI.Sprite(theme("SUN"));
    art.anchor.set(0.5);
    art.scale.set(SUN_H / art.texture.height);
    this.count = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontWeight: "bold", fontSize: 44, fill: 0xffffff, stroke: { color: 0x5a2a00, width: 6, join: "round" } },
    });
    this.count.anchor.set(0.5);
    this.face.addChild(art, this.count);
    this.addChild(this.face);
    this.visible = false;
  }

  show(total: number): void {
    this.total = total;
    this.setSpin(0);
    this.visible = true;
    gsap.fromTo(this.face.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.5, delay: 0.3, ease: "back.out(1.8)" });
  }

  hide(): void {
    this.visible = false;
  }

  setSpin(n: number): void {
    this.count.text = n > 0 ? `${n}/${this.total}` : String(this.total);
    this.count.scale.set(Math.min(1, 84 / Math.max(1, this.count.width / this.count.scale.x)));
    const k = this.count.scale.x;
    gsap.fromTo(this.count.scale, { x: k * 1.35, y: k * 1.35 }, { x: k, y: k, duration: 0.3, ease: "back.out(2)" });
  }
}
