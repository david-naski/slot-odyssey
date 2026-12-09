/**
 * GameRules — the HTML pages behind the info button: Paytable, Features and
 * Rules, built with the kit's info-page builders. Pays come from /init
 * (paytable × current bet, max win), feature text from `features/game.ts`, so
 * the pages cannot disagree with what the client presents.
 *
 * `extractRulesImages()` renders the symbol stills from the game's Spine rigs
 * into data URLs once; the pages are rebuilt on every open so the amounts
 * follow the bet.
 */
import * as PIXI from "pixi.js";
import {
  fmt,
  infoChips,
  infoGrid,
  infoImg,
  infoPage,
  infoPara,
  infoStack,
  infoTitle,
  payCard,
  rulesList,
  textCard,
  wideCard,
} from "@naskistudios/slot-kit";
import { createSpine } from "../resources/assets";
import { SymbolView } from "../panel/SymbolView";
import {
  BUY_3SC_COST,
  BUY_RANDOM_COST,
  FS_BASE_SPINS,
  FS_PER_EXTRA_SCATTER,
  GOLDEN_BET_COST,
  HIGH_SYMBOLS,
  LOW_SYMBOLS,
  REELS,
  ROWS,
  SCATTER_SYMBOL,
  WILD_SYMBOL,
} from "../features/game";
import type { InitResponse } from "../server/types";

/** A data URL of the canvas cropped to its visible pixels (rig bounds include empty effect slots). */
function trimmed(src: HTMLCanvasElement): string {
  const { width: w, height: h } = src;
  const data = src.getContext("2d")!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return src.toDataURL();
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL();
}

/** Symbol stills for the pages: each rig's setup pose (= `static`), plus the x1 shield. */
export async function extractRulesImages(renderer: PIXI.Renderer): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const ids = [...HIGH_SYMBOLS, ...LOW_SYMBOLS, WILD_SYMBOL, SCATTER_SYMBOL];
  const shot = async (id: string, view: PIXI.Container): Promise<void> => {
    const box = new PIXI.Container();
    box.addChild(view);
    const b = view.getLocalBounds();
    view.scale.set(220 / Math.max(b.width, b.height));
    try {
      out[id] = trimmed(renderer.extract.canvas({ target: box }) as HTMLCanvasElement);
    } catch (err) {
      console.warn(`GameRules: could not extract ${id}`, err);
    } finally {
      box.destroy({ children: true });
    }
  };
  for (const id of ids) {
    const v = new SymbolView(id);
    v.resetForPool();
    await shot(id, v);
  }
  const shield = createSpine("multiplier");
  shield.state.setAnimation(0, "static_x1", false);
  shield.update(0);
  await shot("SHIELD", shield);
  return out;
}

export interface GameRulesOptions {
  init: InitResponse;
  bet: number;
  images: Record<string, string>;
  rtpPercent: number;
}

/** A symbol's pays (5 / 4 / 3 of a kind) per way at the current bet. */
function pays(init: InitResponse, id: string, bet: number): [number, string][] {
  const table = init.paytable[id] ?? [];
  const out: [number, string][] = [];
  for (let n = table.length; n >= 1; n--) if (table[n - 1]) out.push([n, fmt(table[n - 1] * bet)]);
  return out;
}

export function buildPaytablePage({ init, bet, images }: GameRulesOptions): HTMLElement {
  const root = infoPage();
  const card = (id: string): HTMLElement => payCard(images[id], id, pays(init, id, bet));
  root.append(
    infoTitle("PAYTABLE"),
    infoChips([["Pays per way for a bet of", fmt(bet)], [`${REELS} reels ·`, `${ROWS} rows`], ["Ways", "243"]]),
    wideCard([infoImg(images[WILD_SYMBOL], "wild")], "TROJAN HORSE WILD", ["The Trojan Horse substitutes for every paying symbol except the ship scatter."]),
    infoTitle("HIGH SYMBOLS"),
    infoGrid(HIGH_SYMBOLS.map(card)),
    infoTitle("LOW SYMBOLS"),
    infoGrid(LOW_SYMBOLS.map(card)),
    infoPara("A symbol pays on adjacent reels from the leftmost reel, once for every way (every combination of one matching symbol per reel). Pays are shown **before the multiplier**."),
  );
  return root;
}

export function buildFeaturesPage({ bet, images }: GameRulesOptions): HTMLElement {
  const root = infoPage();
  root.append(
    infoTitle("CASCADES"),
    infoPara("Every winning way leaves the reels, the remaining symbols fall and new ones drop in. **One of the symbols that left becomes a Trojan Horse wild** and falls with the rest. Cascades continue while they win."),
    infoTitle("MULTIPLIER"),
    wideCard([infoImg(images.SHIELD, "multiplier shield")], "THE SHIELD", [
      "Wins are multiplied by the multiplier on the shield: **x1, x2, x4, x8, x16** and so on, doubling without a limit.",
      "Every winning cascade moves it one step for the next drop. In the base game it starts at x1 every spin.",
    ]),
    infoTitle("HEROES"),
    infoStack([
      wideCard([infoImg(images["1"], "Odysseus")], "ODYSSEUS", ["A cascade that pays Odysseus leaves **two Trojan Horse wilds** instead of one."]),
      wideCard([infoImg(images["2"], "Athena")], "ATHENA", ["A cascade that pays Athena moves the multiplier **one extra step**, so it doubles twice at once."]),
    ]),
    infoTitle("FREE SPINS"),
    wideCard([infoImg(images[SCATTER_SYMBOL], "ship scatter")], "THE SHIP", [
      `**3 or more** ship scatters on the reels after the cascades award **${FS_BASE_SPINS} free spins**, +${FS_PER_EXTRA_SCATTER} for every extra scatter.`,
      "During free spins the multiplier **never resets**: it keeps climbing from spin to spin. Free spins cannot be retriggered.",
    ]),
    infoTitle("BONUS BET & BONUS BUY"),
    infoStack([
      textCard("Bonus Bet", [
        `Costs **${GOLDEN_BET_COST}x the bet** (${fmt(GOLDEN_BET_COST * bet)}). More scatters on the reels, so free spins come more often. Wins stay multiples of the base bet.`,
      ]),
      textCard("Bonus Buy", [
        `**${BUY_3SC_COST}x the bet** (${fmt(BUY_3SC_COST * bet)}): free spins with 3 scatters.`,
        `**${BUY_RANDOM_COST}x the bet** (${fmt(BUY_RANDOM_COST * bet)}): free spins with 3 to 5 scatters, on richer reels.`,
      ]),
    ]),
  );
  return root;
}

export function buildRulesPage({ init, rtpPercent }: GameRulesOptions): HTMLElement {
  const root = infoPage();
  root.append(
    infoTitle("GAME RULES"),
    rulesList([
      `**${REELS} reels, ${ROWS} rows, 243 ways.** A symbol pays on adjacent reels from the leftmost reel, once for every way.`,
      "The Trojan Horse wild substitutes for every paying symbol except the scatter.",
      "Winning symbols leave and the reels cascade; one removed symbol becomes a wild.",
      "Every winning cascade doubles the multiplier for the next drop. It resets each base spin and never resets during free spins.",
      `3 or more scatters award ${FS_BASE_SPINS} free spins (+${FS_PER_EXTRA_SCATTER} per extra scatter). Free spins cannot be retriggered.`,
      `The maximum win of a round is **${init.maxWin}x the bet**.`,
      `Theoretical return to player: **${rtpPercent.toFixed(2)}%**.`,
      "Malfunction voids all pays and plays.",
    ]),
  );
  return root;
}
