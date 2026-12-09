# HANDOFFS — open tasks

**Checked against the code on 2026-12-08 (v324).** Everything this file used to
list is done: tasks A–D (artwork, Learn merge, swipe + explorer, buttons) and
tasks 1–4 of 2026-08-28 (the Bases arrows/search/board-jump bugs —
`Base.visibleGames`, `gotoAdjacentGame` fetching the full record, the move list
scrolling only itself; the floating menu bar; Limits, counters, backup and
restore; the Read tab). Their old prompts were removed; git history has them.

What is still open lives in `HANDOVER.md` under **"Still to do"**. The next
big feature is the photo function (photo of a real board → position), see the
CAMERA entries in `HANDOVER.md`.

## Reference — the badge tier rules (Adrian, confirmed 2026-08-05)

**3 symbol styles × 4 frames = 12 tiers per family.** The frame cycles through
all four before the symbol advances.

| Tier | Symbol | Frame |
|---|---|---|
| 1 | silver | bronze |
| 2 | silver | silver |
| 3 | silver | obsidian |
| 4 | silver | gold |
| 5 | obsidian | bronze |
| 6 | obsidian | silver |
| 7 | obsidian | obsidian |
| 8 | obsidian | gold |
| 9 | gold | bronze |
| 10 | gold | silver |
| 11 | gold | obsidian |
| 12 (top) | **gold** | **gold** |

Symbol order is **silver → obsidian → gold**, gold highest.

| Family | Symbol files |
|---|---|
| puzzle | puzzlesilver · puzzleobsidian · puzzlegold |
| flame | flamesilver · flameobsidian · flamegold |
| robot | robotsilver · robotobsidian · robotgold |
| target | targetsilver · targetobsidian · targetgold |
| lightning | lightningsilver · lightningobsidian · lightninggold |

Frames: `frame-bronze.png` · `frame-silver.png` · `frame-obsidian.png` ·
`frame-gold.png`
