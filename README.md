# Stellar Drop

A drop-and-join puzzle game for Android. The night sky went dark, and Luma, a small moon-cat in a saucer, wants to light it up again. Drop pieces into a glass dome: two equal ones that touch become the next, bigger one. Every level that you finish lights up one of the 88 real constellations.

A free, personal project: no ads, no purchases, no account. Coins are earned by playing. English and Spanish.

![Home, the glass dome, a boss, the Sky Map and the Star Atlas](docs/screens.webp)

## What is in the game

- **Voyage**: 88 levels in four worlds (Star Harbor, Pearl Lagoon, Crystal Hollow, Sugar Meadow), each with its own pieces, dome shapes, troubles and two boss fights. Drops that you save become stars.
- **Star Atlas**: every constellation that shines again, with its figure and one true fact, and all 48 pieces.
- **Endless** with Luma's wishes, **Meteor Rush** against the clock, **Tiny Dome**, and **Zen Orbit**, which never ends.
- **Daily Challenge**: the same pieces for everybody, new every day, with three marks to reach.
- **Arcade**: nine small games. Star Lines (three new drawings a day), Gem Swap, Meteor Blocks, Comet Trail, Planet Fusion, Bubble Nebula, Block Shower, Star Catcher and Star Pairs.
- **Helpers**: Pin, Switch, Wand, a pocket for one piece, and the Pulse that shakes the dome.
- **Rewards**: bronze, silver and gold medals, missions, 28 trophies, the Lucky Wheel, the Star Chest, and dome skins in the shop.
- **How to play** with pictures for every game, shown the first time.

Progress from version 1 of the game (coins, stars, records, skins) comes over by itself.

## Get it on a phone

Download the APK and open it on the phone. Android asks once if this source may install apps.

- **Newest version**: `https://github.com/antoniortizajoa160887-cloud/Games/releases/download/apk-latest/stellar-drop.apk`
- **Test version** of an open pull request: `https://github.com/antoniortizajoa160887-cloud/Games/releases/download/apk-preview/stellar-drop.apk`

Every new APK installs over the old one and keeps the progress, because all of them are signed with the same key (`android/app/stellardrop-debug.keystore`). The game looks for a newer version by itself and offers it.

## Work on it

```bash
npm install
npm run dev        # play in the browser, with test helpers
npm test           # physics, rules, all 88 levels, saves and texts
npm run build      # the finished web game in dist/
```

GitHub Actions builds the APK (`.github/workflows/android.yml`): a push to the main branch publishes `apk-latest`, a pull request publishes `apk-preview`. To build it on your own computer you need Android Studio: `npm run android:sync`, then `npm run android:open`.

[DEPLOY.md](DEPLOY.md) explains how the web version gets on the server, [DESIGN.md](DESIGN.md) how the game is put together, [tools/art](tools/art/README.md) and [tools/audio](tools/audio/README.md) where the pictures and the music come from.
