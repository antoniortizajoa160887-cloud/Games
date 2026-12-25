# Stellar Drop 2: how it is built

This is the map of the game for whoever works on it next.

## The idea

The night sky went dark. Luma, a moon-cat in a small saucer, collects star-stuff in a glass dome. Two equal pieces that touch join into the next one. Every level is one of the 88 real constellations: when its goals are done, the constellation lights up and goes into the Atlas with its name, a drawing and one true fact.

- **Voyage**: 88 levels in 4 worlds of 22 (Space, Sea, Gems, Sweets). Bosses at levels 11 and 22 of each world.
- **Dome games**: Endless, Meteor Rush, Tiny Dome, Zen Orbit, Daily Challenge.
- **Arcade**: Star Lines (daily drawing puzzle), Gem Swap, Meteor Blocks, Comet Trail, Planet Fusion, Bubble Nebula, Block Shower, Star Catcher, Star Pairs.
- **Rewards**: medals, Lucky Wheel, Star Chest, trophies, missions. Coins are only earned by playing. No ads, no purchases.

## Code

| Folder | What is in it |
| --- | --- |
| `src/sim` | The dome without pictures: `world.ts` (circle physics), `dome.ts` (shapes), `game.ts` (rules, goals, trouble, bosses), `bot.ts` (test players). Runs in Node. |
| `src/data` | Tables: pieces, themes, levels, constellations, legends, shop. `sky.ts`, `tuned.ts` and `art.json` are made by tools. |
| `src/engine` | WebGL sprite painter, particles, faces, code-drawn effects and popup words, the frame loop and what keeps it even (`pace.ts`). |
| `src/play` | The play screen: `stage.ts` draws a `Game`, `play.ts` reads touches, shows the HUD and hands out results. |
| `src/arcade` | The Arcade. `rules/` holds each game without pictures (runs in Node), the file next to it draws it, `host.ts` gives all of them the same frame, touches, pause and ending. |
| `src/ui` | Menus and sheets (plain DOM), the router (`app.ts`), small components. |
| `src/audio` | Music player, recorded sounds, and the sounds made in code (`synth.ts`). |
| `src/i18n` | All text in English and Spanish, by key, and the how-to-play guides. |
| `src/save` | The saved profile, coins and medals at the end of a game, missions and trophies, and the move from version 1 saves. |
| `src/platform` | Android things: back button, vibration, update check. |

Rules that keep it healthy:

- The physics step is always 1/60 s and uses only the seeded generator, so a seed always gives the same run. Pictures use the real frame time (`host.dt`), so nothing runs double speed on a 120 Hz phone.
- The simulation reports what happened as events; the picture and the sound only listen.
- Text never appears in code outside `src/i18n` and `src/data/legends.ts`. A new game needs a name, a guide and a cover.
- The save key of version 1 (`stellar-drop-save-v1`) is read once and never changed or deleted. A new field in the profile gets its first value in `fresh()`; `repair()` fills it in for older saves.
- A new day (Daily Challenge, missions, free spin) starts when a menu is built (`menu` in `src/ui/app.ts`), at midnight or when the app wakes up, and never in the middle of a game.
- Sizes: 1rem is 10 px on a phone that is 360 px wide and grows with the screen; `view.u` is the same number for things on the canvas. The game must work from 320 x 568 up to a tablet, with a camera hole at the top.
- No picture may reach through the glass: fins and rings are inside the physics circle or turn away from the wall (`FIX` in `tools/art/build.py`, `LEFT_SIDE` in `src/data/themes.ts`).

## Smooth on every phone

A phone shows a picture every 8 to 17 ms. Whatever takes longer is seen as a stutter, so the work is done before the game starts, or not at all:

- `enterGame` in `src/ui/app.ts` loads everything behind the closed clouds, and `warm` shows every texture to the graphics chip once. During a game nothing is loaded, painted into a texture or worked out for the first time. A new popup text needs no preparation: `words.ts` keeps an alphabet and not whole words.
- `Gfx` collects all quads of a picture and sends them in one go. Things that are drawn many times use `put` with a colour from `ink`, so that no objects are left behind for the garbage collector.
- `pace.ts` watches how evenly the pictures come. A 120 Hz phone that cannot keep up paints every second picture, a slower one paints fewer pixels and sparks. During a game it only goes down, and that costs one picture at most. Back up it goes behind the clouds, after 40 smooth seconds. What it knows about a phone is kept under `stellar-drop-sharpness`.
- Menus and HUD: what moves all the time only changes `transform` and `opacity` (see the note in `base.css`), nothing moves while nobody can see it, texts are written only when they change (`write`), and no code asks the page for sizes during a game.
- The small sounds are made in a thread of their own (`src/audio/maker.ts`), or a little at a time where that is not allowed.
- The published APK is a release build. Android runs an app that can be debugged much slower.

## Balance

Levels, marks and coins are not guessed. Bots play them, and the tables hold what came out:

- `npm run tune`: two kinds of bot play every level 28 times each and write the drop limits and star marks to `src/data/tuned.ts`. Run it after changing a level or the physics. Several levels begin with big pieces on the floor (`friends` in `src/data/levels.ts`), so that the dome never looks empty; level 1 also deals its first three pieces in a fixed order (`first`), because the lesson needs a twin to point at.
- `npm run marks`: how many points weak, normal and strong bots make in the dome games. For the Daily marks (`src/play/modes.ts`) and the medals (`src/save/medals.ts`).
- `npm run arcade [-- game]`: the same for the Arcade games.

Every medal pays once (30, 60, 120 coins). The coins per game are in `PAY` in `src/save/finish.ts`; a good round of any game pays about 50 to 110.

## Tools

- `tools/art/build.py`: cuts the painted sheets into sprites and packs the WebP atlases. `tools/art/icons.py` makes the launcher icons.
- `tools/audio/build.py`: makes the songs loop without a gap and cuts the short sounds.
- `tools/sky/build.py`: makes `src/data/sky.ts` from real star positions.
- `tools/autoplay.ts`: in the dev server, `import('/tools/autoplay.ts')` gives the console `fast(n)` (drop n pieces at once) and `auto()` (watch a bot play). `window.game`, `window.play`, `window.arcade` and `window.host` show what is running.

## Android

A Capacitor shell around the web build. `MainActivity` hides the system bars, paints around the camera hole and keeps the phone's font size out of the layout. The back button closes what is on top and never quits a game without asking. The update check compares the build number of the running APK with the release `apk-latest`.

## In a browser

`npm run build` makes a folder that runs anywhere, also inside a sandboxed frame. It loads its own files only. Wide windows show the game in the middle with a soft sky on both sides, and it can be played with the keyboard. The settings offer the Android app there instead of the update check.
