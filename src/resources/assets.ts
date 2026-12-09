/**
 * Asset manifest + loading. Everything goes through Pixi `Assets`.
 *
 * The game art is the AI-generated theme pack: `public/assets/theme/` with its
 * `theme.json` (every sprite with its size; the reel frame with its inner
 * window), produced from the
 * pipeline art (`scripts/art/build-theme.py`). A sprite is fetched by name with
 * `theme("FRAME")`. Swapping the art = re-running the script; no code change.
 *
 * Symbols and the multiplier shield stack are the animator's Spine 4.2 exports
 * (`assets/spine/`, `createSpine(key)`, as in Gannicus). Kept from the kit: the
 * control-bar sheet (`ui`), the coin sheet (`coin`, built by `npm run atlas`), the fonts and the bitmap win font.
 *
 * Two phases: `loadLoadingAssets()` (what the loading scene draws) and
 * `loadGameAssets(progress)` (everything else, driving the loading bar).
 */
import { Assets, Texture, type Spritesheet } from "pixi.js";
import { Spine } from "@esotericsoftware/spine-pixi-v8";

const BASE = `${import.meta.env.BASE_URL}assets/`;
const THEME = `${BASE}theme/`;

// `?shield=light|navy|bronze` picks the multiplier shield face (same rig, recoloured atlas).
const SHIELD = new URLSearchParams(window.location.search).get("shield") ?? "navy";
const SHIELD_STEMS: Record<string, string> = { light: "multiplier", navy: "multiplier_navy", bronze: "multiplier_bronze" };

/** Spine rigs: alias → file stem under assets/spine. */
const SPINE_RIGS = {
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h4",
  h5: "h5",
  lows: "lows",
  wild: "wild",
  scatter: "scatter",
  multiplier: SHIELD_STEMS[SHIELD] ?? SHIELD_STEMS.navy,
  win_big: "win_big",
  win_mega: "win_mega",
  win_epic: "win_epic",
  total_win: "total_win",
  bonus_intro: "bonus_intro",
} as const;
export type SpineKey = keyof typeof SPINE_RIGS;

export const SHEETS = {
  /** The kit's control-bar art (bottomBar, spin/stop, buttons). */
  ui: "uiAtlas",
  coin: "coinAtlas",
} as const;
export type SheetKey = keyof typeof SHEETS;

export const FONTS = {
  ui: "UIFont",
  /** Display text (titles, coin values). */
  text: "TextFont",
  /** BMFont family name baked into winFont.xml. */
  win: "winFont",
} as const;

/** One entry of theme.json. */
export interface ThemeEntry {
  file: string;
  w: number;
  h: number;
  /** FRAME only: the transparent reel window [x0, y0, x1, y1] in its pixels. */
  inner?: [number, number, number, number];
}

/** Sprites the loading scene needs (the rest load behind the bar). */
const LOADING_SPRITES = ["BG_MAIN", "LOGO"];

let manifest: Record<string, ThemeEntry> = {};
let loadingLoaded = false;
let gameLoaded = false;

const alias = (name: string): string => `theme:${name}`;

export async function loadLoadingAssets(): Promise<void> {
  if (loadingLoaded) return;
  manifest = await (await fetch(`${THEME}theme.json`)).json();
  Assets.addBundle("loading", [
    ...LOADING_SPRITES.map((n) => ({ alias: alias(n), src: THEME + manifest[n].file })),
    { alias: FONTS.ui, src: `${BASE}fonts/Roboto_Condensed-Regular.ttf`, data: { family: FONTS.ui } },
    { alias: FONTS.text, src: `${BASE}fonts/GermaniaOne-Regular.ttf`, data: { family: FONTS.text } },
  ]);
  await Assets.loadBundle("loading");
  loadingLoaded = true;
}

export async function loadGameAssets(onProgress?: (p: number) => void): Promise<void> {
  if (gameLoaded) return;
  const entries: { alias: string; src: string }[] = [
    { alias: SHEETS.ui, src: `${BASE}atlas/ui.json` },
    { alias: SHEETS.coin, src: `${BASE}atlas/coin.json` },
    { alias: FONTS.win, src: `${BASE}fonts/winFont.xml` },
  ];
  for (const [key, stem] of Object.entries(SPINE_RIGS)) {
    entries.push({ alias: `${key}Data`, src: `${BASE}spine/${stem}.json` });
    entries.push({ alias: `${key}Atlas`, src: `${BASE}spine/${stem}.atlas` });
  }
  for (const [name, e] of Object.entries(manifest)) {
    if (!LOADING_SPRITES.includes(name)) entries.push({ alias: alias(name), src: THEME + e.file });
  }
  Assets.addBundle("game", entries);
  await Assets.loadBundle("game", onProgress);
  gameLoaded = true;
}

/** A theme sprite by name. Throws a readable error for a typo instead of rendering nothing. */
export function theme(name: string): Texture {
  const t = Assets.get<Texture>(alias(name));
  if (!t) throw new Error(`assets: theme sprite "${name}" is not loaded`);
  return t;
}

export function themeEntry(name: string): ThemeEntry {
  return manifest[name];
}

export function sheet(key: SheetKey): Spritesheet {
  return Assets.get<Spritesheet>(SHEETS[key]);
}

/** A frame from a spritesheet. Throws a readable error for a typo instead of rendering nothing. */
export function tex(key: SheetKey, frame: string): Texture {
  const t = sheet(key)?.textures[frame];
  if (!t) throw new Error(`assets: frame "${frame}" not in sheet "${key}"`);
  return t;
}

export function createSpine(key: SpineKey): Spine {
  return Spine.from({ skeleton: `${key}Data`, atlas: `${key}Atlas` });
}

/** Animation frames (the coin of the win fountain): the sheet's "<animation>_<n>" frames in number order. */
export function frames(key: SheetKey, animation: string): Texture[] {
  const textures = sheet(key)?.textures ?? {};
  const re = new RegExp(`^${animation}_(\\d+)$`);
  const a = Object.keys(textures)
    .map((k) => [k, re.exec(k)?.[1]] as const)
    .filter(([, n]) => n !== undefined)
    .sort((x, y) => Number(x[1]) - Number(y[1]))
    .map(([k]) => textures[k]);
  if (!a.length) throw new Error(`assets: animation "${animation}" not in sheet "${key}"`);
  return a;
}

// ── generated textures ───────────────────────────────────────────────────────
const generated = new Map<string, Texture>();

/** A soft round glow (white, alpha falling off), for sparkles, trails and highlights. Tint it. */
export function glowTexture(): Texture {
  let t = generated.get("glow");
  if (!t) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.25, "rgba(255,255,255,0.7)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    t = Texture.from(c);
    generated.set("glow", t);
  }
  return t;
}

/** A flame blob: a solid core with a short soft edge, so tinted flames read on light art too. Tint it. */
export function flameTexture(): Texture {
  let t = generated.get("flame");
  if (!t) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.45, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.75, "rgba(255,255,255,0.3)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    t = Texture.from(c);
    generated.set("flame", t);
  }
  return t;
}

/** A vertical gradient (top → bottom colours), e.g. the dark reel well behind the symbols. */
export function gradientTexture(key: string, top: string, bottom: string): Texture {
  let t = generated.get(key);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 256;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    t = Texture.from(c);
    generated.set(key, t);
  }
  return t;
}
