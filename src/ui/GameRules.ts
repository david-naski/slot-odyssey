/**
 * GameRules — builds the HTML paytable / rules page. Pays come from /init
 * (paytable × current bet, max win), feature text from `features/game.ts`, so
 * the page cannot disagree with what the client presents.
 *
 * `extractRulesImages()` renders the symbol stills from the game's Spine rigs
 * into data URLs once; `buildGameRules()` is rebuilt on every open so the
 * amounts follow the bet.
 */
import * as PIXI from "pixi.js";
import { createSpine } from "../assets/assets";
import { SymbolView } from "../panel/SymbolView";
import {
  BUY_3SC_COST,
  BUY_RANDOM_COST,
  FS_BASE_SPINS,
  FS_PER_EXTRA_SCATTER,
  GAME_TITLE,
  GOLDEN_BET_COST,
  HIGH_SYMBOLS,
  LOW_SYMBOLS,
  MYSTERY_SYMBOL,
  SCATTER_SYMBOL,
  WILD_SYMBOL,
} from "../features/game";
import type { InitResponse } from "../server/types";
import { fmt } from "../util/format";

/** Symbol stills for the page: each rig's setup pose (= `static`), plus the mystery slab and the x1 shield. */
export async function extractRulesImages(renderer: PIXI.Renderer): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const ids = [...HIGH_SYMBOLS, ...LOW_SYMBOLS, WILD_SYMBOL, SCATTER_SYMBOL, MYSTERY_SYMBOL];
  const shot = async (id: string, view: PIXI.Container): Promise<void> => {
    const box = new PIXI.Container();
    box.addChild(view);
    const b = view.getLocalBounds();
    view.scale.set(160 / Math.max(b.width, b.height));
    try {
      out[id] = await renderer.extract.base64({ target: box, format: "png" });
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

function el(tag: string, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElement {
  const n = document.createElement(tag);
  Object.assign(n.style, style);
  if (text !== undefined) n.textContent = text;
  return n;
}

export function buildGameRules({ init, bet, images, rtpPercent }: GameRulesOptions): HTMLElement {
  const root = el("div", {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    alignItems: "center",
    padding: "20px",
    overflowY: "auto",
    overflowX: "hidden",
    width: "100%",
    height: "100%",
  });
  // A click inside the page must not close the popup (its backdrop does that).
  root.addEventListener("click", (e) => e.stopPropagation());

  const hr = (): HTMLElement =>
    el("hr", {
      flexShrink: "0",
      width: "100%",
      height: "2px",
      border: "0",
      background: "linear-gradient(to right, #00000000 0%, #555 33%, #555 66%, #00000000 100%)",
    });
  const h = (text: string): HTMLElement => el("h4", { margin: "0.25em 0", color: "rgb(255, 133, 49)" }, text);
  const p = (text: string): HTMLElement => el("p", { fontSize: "0.7em", textAlign: "center", color: "white", margin: "0.4em 0", whiteSpace: "pre-line" }, text);
  const img = (id: string, height = "4.5em"): HTMLElement => {
    const i = document.createElement("img");
    i.src = images[id] ?? "";
    i.alt = id;
    Object.assign(i.style, { display: "block", height, width: "auto", objectFit: "contain" });
    return i;
  };
  const row = (nodes: HTMLElement[]): HTMLElement => {
    const r = el("div", { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-start", width: "100%", gap: "0.6em" });
    r.append(...nodes);
    return r;
  };

  /** One symbol with its pays for 5 / 4 / 3 reels, per way, at the current bet. */
  const payCard = (id: string): HTMLElement => {
    const card = el("div", { display: "flex", flexDirection: "column", alignItems: "center", minWidth: "5.5em" });
    card.append(img(id));
    const pays = init.paytable[id] ?? [];
    for (let count = pays.length; count >= 1; count--) {
      const pay = pays[count - 1];
      if (!pay) continue;
      const line = el("div", { fontSize: "0.6em", color: "white" });
      line.append(el("span", { color: "rgb(255, 133, 49)" }, `${count}  `), document.createTextNode(fmt(pay * bet)));
      card.append(line);
    }
    return card;
  };

  root.append(h(GAME_TITLE.toUpperCase()), p("5 reels, 3 rows, 243 ways. A symbol pays on adjacent reels from the leftmost reel, once for every way (every combination of one matching symbol per reel)."), hr());
  root.append(h("PAYTABLE"), p(`Pays per way for a bet of ${fmt(bet)}, before the multiplier.`));
  root.append(row(HIGH_SYMBOLS.map(payCard)), row(LOW_SYMBOLS.map(payCard)), hr());
  root.append(h("TROJAN HORSE WILD"), row([img(WILD_SYMBOL)]), p("The Trojan Horse substitutes for every paying symbol except the scatter."), hr());
  root.append(
    h("CASCADES"),
    p("Every winning way leaves the reels, the remaining symbols fall and new ones drop in. One of the symbols that left becomes a Trojan Horse wild and falls with the rest. Cascades continue while they win."),
    h("MYSTERY SYMBOLS"),
    row([img(MYSTERY_SYMBOL)]),
    p("Mystery symbols turn into one symbol, the same for every mystery symbol of that kind on the reels."),
    hr(),
  );
  root.append(
    h("MULTIPLIER"),
    row([img("SHIELD", "4em")]),
    p("Wins are multiplied by the multiplier on the shield: x1, x2, x4, x8, x16 and so on, doubling without a limit. Every winning cascade moves it one step for the next drop. Sometimes the multiplier jumps a step and doubles twice at once. In the base game the multiplier starts at x1 every spin."),
    hr(),
  );
  root.append(
    h("FREE SPINS"),
    row([img(SCATTER_SYMBOL)]),
    p(`3 or more ship scatters on the reels after the cascades award ${FS_BASE_SPINS} free spins, +${FS_PER_EXTRA_SCATTER} for every extra scatter. During free spins the multiplier never resets — it keeps climbing from spin to spin. Free spins cannot be retriggered.`),
    hr(),
  );
  root.append(
    h("GOLDEN BET"),
    p(`Costs ${GOLDEN_BET_COST}x the bet (${fmt(GOLDEN_BET_COST * bet)}). More scatters on the reels. Wins stay multiples of the base bet.`),
    h("BONUS BUY"),
    p(`${BUY_3SC_COST}x the bet (${fmt(BUY_3SC_COST * bet)}): free spins with 3 scatters.\n${BUY_RANDOM_COST}x the bet (${fmt(BUY_RANDOM_COST * bet)}): free spins with 3 to 5 scatters, on richer reels.`),
    hr(),
  );

  root.append(
    h("GENERAL"),
    p(
      `The maximum win of a round is ${init.maxWin}x the bet.\n` +
        `Theoretical return to player: ${rtpPercent.toFixed(2)}%.\n` +
        `Malfunction voids all pays and plays.`,
    ),
  );
  return root;
}
