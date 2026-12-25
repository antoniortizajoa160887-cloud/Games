# Stellar Drop 2: how it is built

This is the map of the game for whoever works on it next.

## The idea

The night sky went dark. Luma, a moon-cat in a small saucer, collects star-stuff in a glass dome. Two equal
pieces that touch join into the next one. Every level is one of the 88 real constellations: when its goals are
done, the constellation lights up and goes into the Atlas with its name, a drawing and one true fact.

- **Voyage**: 88 levels in 4 worlds of 22 (Space, Sea, Gems, Sweets). Bosses at levels 11 and 22 of each world.
- **Endless** and the bonus modes: Meteor Rush, Tiny Dome, Zen Orbit, Daily Challenge, Star Lines (daily drawing puzzle), Star Catcher.
- **Arcade**: Planet Fusion, Meteor Blocks, Bubble Nebula, Comet Trail, Gem Swap, Star Pairs.
- **Rewards**: Lucky Wheel, Star Chest, trophies, missions. Coins are only earned by playing. No ads, no purchases.

## Code

| Folder | What is in it |
| --- | --- |
| `src/sim` | The dome without pictures: `world.ts` (circle physics), `dome.ts` (shapes), `game.ts` (rules, goals, trouble, bosses), `bot.ts` (test players). Runs in Node. |
| `src/data` | Tables: pieces, themes, levels, constellations, legends, trophies, missions, shop. `sky.ts`, `tuned.ts` and `art.json` are made by tools. |
| `src/engine` | WebGL sprite painter, particles, code-drawn effects and popup words, the frame loop. |
| `src/play` | The play screen: draws a `Game`, reads touches, shows the HUD, hands out results. |
| `src/arcade` | The six arcade games, Star Catcher and Star Lines, on a shared host. |
| `src/ui` | Menus and sheets (plain DOM), the router, small components. |
| `src/audio` | Music player and sound effects. |
| `src/i18n` | All text in English and Spanish, by key, and the how-to-play guides. |
| `src/save` | The saved profile, and the move from version 1 saves. |
| `src/platform` | Android things: back button, vibration, update check. |

Rules that keep it healthy:

- The physics step is always 1/60 s and uses only the seeded generator, so a seed always gives the same run.
- The simulation reports what happened as events; the picture and the sound only listen.
- Text never appears in code outside `src/i18n` and `src/data/legends.ts`.
- The save key of version 1 (`stellar-drop-save-v1`) is read once and never changed or deleted.

## Tools

- `npm run tune`: two kinds of bot play every level 28 times each and write the drop limits and star marks to `src/data/tuned.ts`. Run it after changing a level or the physics.
- `tools/art/build.py`: cuts the painted sheets into sprites and packs the WebP atlases (see `tools/art/README.md`).
- `tools/sky/build.py`: makes `src/data/sky.ts` from real star positions.
