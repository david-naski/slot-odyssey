# Odyssey (slot-odyssey)

Slot game client built in the SlotPipeline. Pipeline branch: `pipeline/odyssey`.
Pipeline folder: `C:/Projects/SlotPipeline/projects/odyssey/`.

## Brief


| field | value |
|---|---|
| id | odyssey |
| repo | slot-odyssey |
| theme | Ancient Greece, Odyssey |
| target RTP | (not set) |
| deadline | 2027-01-06 |
| created | 2026-12-06T17:39:37.172Z |

## Mechanics

Mechanics is the same like for Sands of Ra. Custom changes we will do later. for now only do a copy of that engine. the rn1 rn2 data in the engine should not reach to client. instead show the final symbol in the engine. change also all the string values in the engine for symbols with digits. H1 is 1 H2 is 2, etc. Wild is 10, SC is 100.

## References

math is the same like Sands of Ra

## Notes

Use Gannicus game visual style but with Greek theme, ancient Greek, background can a a Greek island with a few buildings and temples. Main symbol is Odyssey like Gannicus . All symbols should have a square shape. High symbols should be characters  or weapons. Scatter should be a ship. low symbols are letter A, K , Q, J , 10 with greek style on stones. from scenario asset_Wmz8Up3HFkcTGdS7D3nw9zs3 this asset id style is nice too for art generation. First step generate symbols and panel, 5 options, and 3 options for the main game background then ill choose or ask for more.

## Run

```
cd C:\Projects\engine && npm run dev          # engine on :3000 (game id "odyssey")
cd C:\Projects\slot-odyssey && npm run dev    # client on :5174
open http://localhost:5174/?engine=http://localhost:3000
```

`npm run verify:engine` (wire invariants against the engine), `npm run smoke` (headless walk with screenshots),
`npm run art:theme` (rebuild the theme pack + Spine copies from the pipeline folder), `npm run atlas` / `npm run audio`
(pack `src/assets/<sheet>/` and `src/audio/` into `public/assets`). See `CLAUDE.md`.
