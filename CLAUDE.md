# slot-odyssey — Project Knowledge

**Odyssey** (logo ODYSSEY / BEGINNING) is a 5x3, 243-ways Ancient Greece **cascade** slot client: Vite 7 + TypeScript +
Pixi.js v8 + gsap + Spine (spine-pixi-v8 4.2.119) + `@naskistudios/slot-kit`. Built in the SlotPipeline
(`C:\Projects\SlotPipeline\projects\odyssey\`): the flow, panel and wire types come from `slot-sands-of-ra` (the engine
is a Sands of Ra copy), the Spine symbol pattern and the generic win celebration from `slot-gannicus`.

**Server-authoritative.** Engine `C:\Projects\engine`, `gameId: odyssey` (`src/engines/odyssey/`). The client never
computes a win, balance or feature decision.

## The game
- Wire ids: highs `1` Odysseus · `2` Achilles · `3` Athena · `4` shield & sword · `5` bow & arrow; lows `6`–`10` A K Q J 10;
  `50` Trojan horse wild (no pay); `100` ship scatter. `MYSTERY` is client-only (a mystery cell before it reveals).
- **Cascades**: winning ways leave, survivors fall, the top refills; one removed cell becomes a wild (`wildFrom`).
- **Multiplier** x1 x2 x4 x8 x16 … doubling with **no top** (`drop.step` = ladder index). Base: resets every spin.
  Free spins: never resets. Shown on the animator's shield stack; labels exist up to x16, above that a text label.
- **Mystery** cells reveal one symbol per kind (`drop.mystery`). **Free spins**: 3+ scatters → 7 (+2 per extra), no retrigger.
- **Golden bet** `rig:"bet"` 1.5x · **Buy** `rig:"buy:FS_3SC"` 100x / `"buy:FS_RANDOM"` 200x · max win 20,000x.
- Dev rigs (`rigData`): Cascade, Mystery, FreeSpins, FreeSpins5, BigWin.

## Wire protocol: single call
One `/spin` = the whole round: `bocSubSpins[0]` base `{jumps, drops[]}`, `bocSubSpins[1]` free spins `{spins, scatters,
jumps, spinsList[{drops, win}]}`. Drop = `{panel, mystery, wins, multiplier, win, removed, wildFrom, step}`. Types:
`src/server/types.ts`.

## Flow
```
Boot → Idle ─► Spinning (debit, columns fall out, /spin) ─► Tumble (playDrops) ─► RoundWin ─► Scatters ─► RoundEnd ─► Idle
                                                                                          │ free spins
                                       FsIntro ─► FsSpin ⟲ (playDrops per spin, multiplier persists) ─► FsOutro ─► Idle
```
Balance is held back by the free-spins win until FsOutro settles it from the response.

## Commands
| Command | What |
|---|---|
| `npm run dev` | Vite (port 5174); add `?engine=http://localhost:3000` for the local engine (`cd C:\Projects\engine && npm run dev`) |
| `npm run build` / `typecheck` | `tsc -b && vite build` / `tsc -b` |
| `npm run verify:engine [url] [rounds]` | money, per-drop wins, ids, avalanche vs the next panel, ladder, free spins (default local engine) |
| `npm run smoke` | headless walk of every feature with screenshots in `smoke-shots/` (env `CLIENT`, `ENGINE`) |
| `npm run art:theme` | rebuild `public/assets/theme/` + copy the Spine exports from the pipeline folder |

URL params: `?engine=<url>`, `?playerId=`, `?gameId=`, `?cheats=1`. Dev hook: `window.__game = { ctx, fsm, S }`.

## Architecture
```
panel/   PanelView (landFirst / showWins / cascade / showScatters, caption) · ReelView (dropOut, dropIn, remove, spawnWild,
         settle, reveal; rows sorted so lower rows cover upper overshoot) · SymbolView (Spine rig per id) · ReelFrame
views/   MultiplierShieldView (Spine `multiplier`) · WinPresenter + WinTitles (generic tiers) · CoinParticles · BonusPopups (Spine `bonus_intro`, `total_win`) ·
         FreeSpinsCounterView · LogoView · BackgroundView · FxLayer
game/    GameContext · playDrops · states/*
```
Spine rig contract (animator): symbols `static / idle / land / match / remove`, wild `appear`; shield `static_x<n>`,
`step_x<n>`, `reset_from_x<n>`, `idle` (track 1). Symbols are drawn over the frame (as in the approved mock); the reel
mask reaches a quarter cell above the window for helmets and masts.

## Conventions
States own subscriptions and timers; `if (this.exited) return` after every await; views present, states decide; gsap
for every delay (no setTimeout); never strand the flow (RoundState safety net).

Win titles / popups (T6): one skeleton per tier, client tier big/super/mega → `win_big` / `win_mega` / `win_epic`
(`<a>WinShow/Loop/Hide`, upgrade = old Hide + new Show; `TOP_LABEL` in WinTitles.ts picks the `epic` or `super` skin).
`total_win`: amount in slot `amount`, count-up from event `ready`. `bonus_intro`: text in slots `text_body` / `text_count`,
drapes on bones `side_l` / `side_r` (moved to the screen edges; off screen in portrait). `ready` events have a gsap
fallback and hides resolve on `complete` or a timer, so a lagging rig never strands a state.

## Placeholders (no art yet)
- Mystery cell: a code-made marble slab with "?" (`MYSTERY`); bonus backdrop: a dusk grade of background 4.
- Intro screen card: the scatter tile (`CARD_FS`); FS counter: code-drawn; no anticipation effect.
- Sounds: the kit's Gannicus set.
