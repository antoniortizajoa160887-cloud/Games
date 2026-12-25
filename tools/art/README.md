# Where the pictures come from

All pictures were painted for this game with Higgsfield (Nano Banana), as sheets with several objects on a transparent ground. `build.py` cuts the sheets apart, finds the round body of every piece, scales it and packs everything into the WebP atlases in `public/art`. Their places are written to `src/data/art.json`.

The original sheets are too big for the repository. A copy is in the project's files under `stellar-drop/source/art`.

```bash
pip install numpy scipy pillow
python tools/art/build.py RAW_DIR public/art src/data/art.json                 # everything
python tools/art/build.py RAW_DIR public/art src/data/art.json pieces-sea      # one atlas
python tools/art/icons.py RAW_DIR/appicon.png                                  # launcher icons
```

## The look

"Painterly storybook 3D style, soft light from the upper left, rounded chunky shapes, blue-hour palette." The planets (`p_space2`) and the home picture (`home_a`) were painted first; every other sheet got them as a reference picture, so the light and the finish stay the same.

- Pieces have no face on the sheet. The game draws the eyes and mouths (`src/engine/face.ts`), so they can look around, blink and laugh. `FACES` in `src/data/themes.ts` says where the face sits.
- `FIX` in `build.py` moves the round body of pieces with fins and arms, `TURN` turns a sprite. After a change look at the pieces in a dome, next to both walls.
- Constellation figures are gold lines on black; the script turns the brightness into transparency.
- Sheets: `p_*` pieces (4 x 3, the twelfth is the joker), `objects`, `icons1` and `icons2`, `luma_*`, `boss_*` (idle, hurt, attack, calm), `bases_*`, `isl_*`, `clouds`, `covers`, `fig0` to `fig5`, `match3`, `blocks`, `bubbles`, `cards`, `rewards`, `wheel`, `logo`, `bg_*`.

The glass of the dome, the sparks, the words that pop up and the small signs on buttons are drawn in code (`src/play/domeart.ts`, `src/engine/paint.ts`, `src/ui/parts.ts`).

The star positions behind the 88 constellations come from the data of [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD 3-Clause).
