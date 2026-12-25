# Where the music and the sounds come from

The nine songs, the two closing tunes and nine of the sounds were made for this game with ElevenLabs. The other sounds are calculated in the game itself (`src/audio/synth.ts`), so they fit the key of the song that is playing and need no download.

| Song | Mood | Where it plays |
| --- | --- | --- |
| `home` | warm and dreamy, like a storybook | menus |
| `space` | cosy and cosmic | Star Harbor, Planet Fusion |
| `sea` | under water | Pearl Lagoon |
| `gems` | enchanted crystal cave | Crystal Hollow, Gem Swap |
| `sweets` | bouncy candy shop | Sugar Meadow, Bubble Nebula |
| `boss` | mischievous cartoon chase | boss levels |
| `rush` | fast and bright | Meteor Rush, Star Catcher |
| `zen` | very calm | Zen Orbit, Star Lines, Star Pairs |
| `arcade` | smooth and happy | the other Arcade games |

The recordings are in the project's files under `stellar-drop/source/audio`. `build.py` finds the best lap of every song, joins its end to its beginning and brings all songs to the same loudness:

```bash
pip install numpy        # and ffmpeg
python tools/audio/build.py RAW_DIR public/audio            # everything
python tools/audio/build.py RAW_DIR public/audio sea,meow   # only these
```

It prints the length of the lap. Put that number into `TRACKS` in `src/audio/audio.ts`, or the song will stumble when it starts again.
