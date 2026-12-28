# Storm engine

A first-person weather simulator in three.js. Version 1 does one thing: hard rain that arrives in walls of wind, at an old weather station beside a highway. One lantern is lit. You can climb the tower and watch the weather come in.

One noise map slides downwind across the world. The rain, mist, ground spray, puddle ripples, grass, trees, windsock, wind dial, radar scope, camera and sound all read that same map, so a gust you see crossing the field is the gust that hits you.

| File | What it does |
| --- | --- |
| `js/presets.js` | Weather scenes and times of day, as plain numbers |
| `js/weather.js` | The gust field, squalls, lightning, shared shader code |
| `js/ground.js` | Wet asphalt, puddles, reflections, water blowing over the ground |
| `js/rain.js` | Falling rain, splashes, spray, roof runoff, leaves |
| `js/station.js` | The tower, its rooms, stair and instruments, and where you can walk |
| `js/world.js` | The car, instrument plot, windsock, trees, grass, wires, sky |
| `js/post.js` | Mist, bloom, film look |
| `js/audio.js` | Mixes the recordings to match the wind |

**Run it:** serve the repository folder (`python3 -m http.server`) and open `/storm/`. There is no build step.

**Keys:** WASD walk, Shift run, G squall, L lightning, T tune, H hide.
