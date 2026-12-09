/**
 * ReelFrame — the lacquered frame around a 5x4 grid (base reels and the bonus
 * board share it). Two layers the owner stacks around its symbols:
 *
 *   back   a dark gradient well that fills the window (behind the symbols)
 *   front  the theme FRAME sprite, stretched so its transparent inner window
 *          (`inner` in theme.json, measured by the slicer) sits exactly on
 *          the grid — so a new frame art drop needs no re-tuning.
 *
 * Both are centred on the grid centre.
 */
import * as PIXI from "pixi.js";
import { gradientTexture, theme, themeEntry } from "../resources/assets";

/** The frame art's window overlaps the grid by this much on each side (hides the well's edge). */
const OVERLAP = 6;

export function buildReelFrame(gridW: number, gridH: number, wellTop = "#2a0c0c", wellBottom = "#120405"): { back: PIXI.Container; front: PIXI.Sprite } {
  const back = new PIXI.Container();
  const well = new PIXI.Sprite(gradientTexture(`well:${wellTop}:${wellBottom}`, wellTop, wellBottom));
  well.anchor.set(0.5);
  well.width = gridW + 2 * OVERLAP;
  well.height = gridH + 2 * OVERLAP;
  // Faint column separators.
  const lines = new PIXI.Graphics();
  for (let i = 1; i < 5; i++) {
    const x = -gridW / 2 + (gridW / 5) * i;
    lines.moveTo(x, -gridH / 2).lineTo(x, gridH / 2);
  }
  lines.stroke({ color: 0xd9a441, width: 2, alpha: 0.18 });
  back.addChild(well, lines);

  const front = new PIXI.Sprite(theme("FRAME"));
  const inner = themeEntry("FRAME")?.inner ?? [0, 0, front.texture.width, front.texture.height];
  const sx = (gridW + 2 * OVERLAP) / (inner[2] - inner[0]);
  const sy = (gridH + 2 * OVERLAP) / (inner[3] - inner[1]);
  front.scale.set(sx, sy);
  // Place the window's centre on the grid centre.
  const cx = (inner[0] + inner[2]) / 2;
  const cy = (inner[1] + inner[3]) / 2;
  front.position.set(-cx * sx, -cy * sy);
  return { back, front };
}
