# slot-odyssey — Project Knowledge

**Odyssey** (logo ODYSSEY / BEGINNING) is a 5x3, 243-ways Ancient Greece **cascade** slot client: Vite 7 + TypeScript +
Pixi.js v8 + gsap + Spine (spine-pixi-v8 4.2.119) + `@naskistudios/slot-kit`. Built in the SlotPipeline
(`C:\Projects\SlotPipeline\projects\odyssey\`): the flow, panel and wire types come from `slot-sands-of-ra` (the engine
is a Sands of Ra copy), the Spine symbol pattern and the generic win celebration from `slot-gannicus`.

**Server-authoritative.** Engine `C:\Projects\engine`, `gameId: odyssey` (`src/engines/odyssey/`). The client never
computes a win, balance or feature decision.

## The game
- Wire ids: highs `1` Odysseus · `2` Athena · `3` helmet · `4` owl shield & sword · `5` bow & arrow; lows `6`–`10` A K Q J 10;
  `50` Trojan horse wild (no pay); `100` ship scatter. `MYSTERY` is client-only (a mystery cell before it reveals).
- **Cascades**: winning ways leave, survivors fall, the top refills; one removed cell becomes a wild (`wildFrom`).
  A quick stop (tap / stop button) speeds up only the current cascade; the next one plays at normal speed (turbo keeps it on).
- **Multiplier** x1 x2 x4 x8 x16 … doubling with **no top** (`drop.step` = ladder index). Base: resets every spin.
  Free spins: never resets. Shown on the animator's shield stack; labels exist up to x16, above that a text label.
  Shield face: `?shield=navy` (default) / `bronze` / `light` (the original marble); dark faces are recoloured atlases
  (`multiplier_<face>`) built by `art:theme` from `art/options/round12/shield_<face>.png`.
- **Cascade win label**: each paying drop shows its win before the multiplier over its winning cells; at x2+ a fireball
  (`FireParticles`) flies from the shield onto it and it counts up to `drop.win`. The label uses the win bitmap font (`FONTS.win`), smaller than the win title. No caption under the panel.
- **Info board** above the panel (`InfoBoardView`, art `INFO_BOARD`, cut to one text line by `art:theme`): a feature tip
  rotating every 6 s; a hero icon lighting jumps to that hero's tip. During free spins it is hidden,
  the hero icons spread apart (`FS_GAP`) and the logo's sun (`SUN`, cut by `art:theme`) shows "n/total" between them.
- **Heroes** (engine rules): a drop paying **H1 Odysseus** leaves a second wild (`drop.heroWild`); a drop paying **H2 Athena**
  moves the ladder one extra step (`drop.jump`, `step` already includes it). Their icons sit between the info board and the panel (`HeroIconsView`),
  light on the match, and each resets after its power: removal → Athena's light shot (`LightParticles`) to the shield + extra
  step → the usual wild → Odysseus's light shot to the `heroWild` cell + second wild → fall.
- No mystery symbols and no random ladder jumps (the engine dropped both). **Free spins**: 3+ scatters → 7 (+2 per extra), no retrigger.
- **Bonus bet** `rig:"bet"` 1.5x · **Buy** `rig:"buy:FS_3SC"` 100x / `"buy:FS_RANDOM"` 200x · max win 15,000x (`capped` → MAX WIN REACHED on the base win / the FS total).
- Dev rigs (`rigData`): Cascade, Odysseus, Athena, Heroes (both), FreeSpins, FreeSpins5, BigWin.

## Wire protocol: single call
One `/spin` = the whole round: `bocSubSpins[0]` base `{jumps, drops[]}`, `bocSubSpins[1]` free spins `{spins, scatters,
jumps, spinsList[{drops, win}]}`. Drop = `{panel, wins, multiplier, win, removed, wildFrom, heroWild, step, jump}`. Types:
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
| `npm run build` / `typecheck` | `npm run atlas && tsc -b && vite build` / `tsc -b` |
| `npm run atlas [sheet]` | pack `src/assets/<sheet>/` into `public/assets/atlas/<sheet>.{webp,json}` (`scripts/build-atlas.mjs`) |
| `npm run audio` | build `public/assets/audio/audioSprite.{mp3,json}` from `src/audio/` (`scripts/build-audio.mjs`, ffmpeg-static) |
| `npm run verify:engine [url] [rounds]` | money, per-drop wins, ids, avalanche vs the next panel, ladder, free spins (default local engine) |
| `npm run smoke` | headless walk of every feature with screenshots in `smoke-shots/` (env `CLIENT`, `ENGINE`) |
| `npm run art:theme` | rebuild `public/assets/theme/` + copy the Spine exports from the pipeline folder |
| `npm run deploy` | build + firebase hosting (project `slot-odyssey`) |
| `npm run spine` | Spine skeleton preview on port 5190: pick a rig in `public/assets/spine`, an animation and a skin (`scripts/spine-preview`) |

## Folders
Sources only in `src/assets` and `src/audio`, no code: `src/assets/<sheet>/` holds the images of each Pixi sheet
(`ui` the kit control bar, `coin` the win-fountain coin frames `coin_<n>`) and `npm run atlas` packs them; `src/audio/`
holds the sounds and `npm run audio` builds the sprite (key = file name). Build tools live in `scripts/`, the asset and
sound code in `src/resources/` (`assets.ts`, `sounds.ts` with the sprite's loops / volumes in `SPRITE_SOUNDS`, `AudioManager.ts`).
Generated outputs are in `public/assets`; the theme pack (`public/assets/theme/`) and the Spine exports stay single files.

URL params: `?engine=<url>`, `?playerId=`, `?gameId=`, `?cheats=1`, `?shield=navy|bronze|light`.
Dev hook: `window.__game = { ctx, fsm, S, gsap }`.

## Architecture
```
panel/   PanelView (landFirst / showWins / cascade / showScatters, caption) · ReelView (dropOut, dropIn, remove, spawnWild,
         settle; rows sorted so lower rows cover upper overshoot) · SymbolView (Spine rig per id) · ReelFrame
views/   MultiplierShieldView (Spine `multiplier`) · WinPresenter + WinTitles (generic tiers) · CoinParticles · BonusPopups (Spine `bonus_intro`, `total_win`) ·
         FreeSpinsCounterView · InfoBoardView · HeroIconsView · LogoView · BackgroundView · FxLayer (+ FireParticles, LightParticles)
game/    GameContext · playDrops · states/*
ui/      UIView / HistoryView (kit re-exports) · GameRules (Paytable / Features / Rules pages from the kit's info builders)
resources/ assets.ts (manifest, two load phases, theme sprites, sheets) · sounds.ts · AudioManager.ts
```
Spine rig contract (animator): symbols `static / idle / land / match / remove`, wild `appear`; symbol rigs are layered
(plate, subject or items, frame, overshoot; pipeline `art/layers/symbols`, `build_layered_symbols.py`); only the scatter loops `idle`, every other symbol rests on `static` after land / match; shield `static_x<n>`,
`step_x<n>`, `reset_from_x<n>`, `idle` (track 1). Symbols are drawn over the frame (as in the approved mock); the reel
mask is the frame's inner window, so top-row crests and masts are cut at it.

## UI (slot-kit)
Control bar, Bonus Bet button, Bonus Buy popup (picture cards + confirm), info popup with 4 tabs (Paytable / Features /
Rules / History) and the replay banner all come from `@naskistudios/slot-kit`. The navy look is the kit `theme` set in
`main.ts` (`configureKit`); buy choices (`StateBoot`) give label, tint, cost and the `CARD_FS` picture; history rounds
carry `kind` (`server/history.ts`).

## Conventions
States own subscriptions and timers; `if (this.exited) return` after every await; views present, states decide; gsap
for every delay (no setTimeout); never strand the flow (RoundState safety net).

Win titles / popups (T6): one skeleton per tier, client tier big/super/mega → `win_big` / `win_mega` / `win_epic`
(`<a>WinShow/Loop/Hide`, upgrade = old Hide + new Show; `TOP_LABEL` in WinTitles.ts picks the `epic` or `super` skin).
`total_win`: amount in slot `amount`, count-up from event `ready`; slot `amount_plate` is cleared every pose (no cartouche). `bonus_intro`: text in slots `text_body` / `text_count`,
drapes on bones `side_l` / `side_r` (moved to the screen edges; off screen in portrait). `ready` events have a gsap
fallback and hides resolve on `complete` or a timer, so a lagging rig never strands a state.

## Placeholders (no art yet)
- Bonus backdrop: a dusk grade of background 4.
- Intro screen: multiplier / Odysseus / Athena / free spins, pictured by the shield rig, the hero icons and the scatter tile (`CARD_FS`); no anticipation effect.
- Sounds: the kit's Gannicus set (`src/audio/`, one audiosprite).
