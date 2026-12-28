# Storm engine

A first-person weather simulator in three.js. Version 1 does one thing: hard rain that arrives in walls of wind, at an old weather station beside a highway. Two candles are lit. You can climb the tower and watch the weather come in.

One noise map slides downwind across the world. The rain, mist, ground spray, puddle ripples, grass, trees, radar scope, camera and sound all read that same map, so a gust you see crossing the field is the gust that hits you.

| File | What it does |
| --- | --- |
| `js/presets.js` | Weather scenes and times of day, as plain numbers |
| `js/weather.js` | The gust field, squalls, lightning, shared shader code |
| `js/ground.js` | Wet asphalt, puddles, reflections, water blowing over the ground |
| `js/rain.js` | Falling rain, splashes, spray, roof runoff, leaves |
| `js/bolt.js` | The visible lightning: a new forked bolt for every strike. One in fifty finds the lightning rod on the tower, and the building burns white (`ROD_ODDS` in `weather.js`) |
| `js/forest.js` | Distant trees (octahedral impostors). Knows nothing about the storm, so it can be copied into any three.js project; how to use it is at the top of the file |
| `js/meadow.js` | Grass beyond the reach of single blades: tufts that lie over and flash pale as each gust passes |
| `js/gi.js` | Traced light and wet surfaces for every material |
| `js/station.js` | The tower, its rooms, stair and instruments, and where you can walk |
| `js/world.js` | The car, trees, grass, utility line, sky |
| `js/post.js` | Mist, bloom, film look |
| `js/audio.js` | Mixes the recordings to match the wind |

**Run it:** serve the repository folder (`python3 -m http.server`) and open `/storm/`. There is no build step.

**If you move a wall, window, door or candle:** the light in `assets/light_*.bin` is traced ahead of time, so it has to be traced again. `tools/bake.cpp` does that from a list of the building's triangles; the exact input is described at the top of the file.

**Keys:** WASD walk, Shift run, E open or shut a door, G squall, L lightning, K direct hit on the tower, T tune, H hide, M menu.

**Time and sky:** `time` runs from 2 pm through sunset (0.3) to the small hours and `rain` decides how much cloud there is (`skyFor`). The light for each hour is a row in `OPEN` in `js/presets.js`.

**Doors:** `DOORS` in `js/station.js`. The rooms are lit as if every door were shut, and `assets/light_door_*.bin` holds the daylight each open one adds. Outdoor sound is one bus in `js/audio.js` that reaches you through the walls and, separately, through each open door.

**As a background:** the home page loads `/storm/?backdrop` in a frame: no menu, lighter graphics, 30 frames a second. The messages it understands are at the top of `js/main.js`. If the camera or scenes change, retake the `img/sky-*` pictures from `/storm/#hold-still`.

**Browsers keep these files for four hours.** After editing `js/main.js` or `js/presets.js`, raise the `?v=` number where it is loaded (`index.html`, and the import at the top of `main.js`) so visitors get the new one straight away.
