// Every scene is plain data, so a new kind of weather is a new entry here, not new code.
// Sliders in the panel write to a live copy of these numbers.
// Rain brings its own cloud: dry is open sky, a shower lets the sun through, a downpour closes it over
export const skyFor = rain => Math.max(0, 1 - Math.pow(rain / .95, 1.6));

export const SCENES = {
  start: {            // what you walk into the first time, before touching any slider: everything about half way
    name: 'Evening shower', rain: 0.47, wind: 12, gust: 0.47, mist: 0.46, lightning: 0.5, time: 0.52, windAngle: 14, clear: skyFor(0.47)
  },
  drizzle: {          // behind the top of the home page: the calm sunset with a little rain in it
    name: 'Drizzle', rain: 0.2, wind: 4.5, gust: 0.5, mist: 0.1, lightning: 0, time: 0.3, windAngle: 14, clear: skyFor(0.2)
  },
  calm: {             // the menu: an hour before the storm, sun going down, barely a breeze
    name: 'Calm', rain: 0, wind: 3.2, gust: 0.5, mist: 0, lightning: 0, time: 0.3, windAngle: 14, clear: 1
  },
  hardRain: {
    name: 'Hard rain',
    rain: 0.95,       // 0..1  how much water is falling
    wind: 13,         // m/s   average wind
    gust: 0.85,       // 0..1  how uneven the wind is: 0 steady, 1 comes in walls
    mist: 0.7,        // 0..1  blown spray and rain curtains
    lightning: 0.45,  // 0..1  how often it strikes
    time: 0.58,       // 0 afternoon, 0.3 sunset, 0.5 dusk, 1 the middle of the night
    windAngle: 14,    // degrees; 0 blows left to right along the road
    clear: 0          // 0 storm cloud, 1 open sky
  },
  goldenStorm: {      // rain with the sun breaking in under the cloud
    name: 'Stormy sunset', rain: 0.6, wind: 11, gust: 0.8, mist: 0.38, lightning: 0.4, time: 0.3, windAngle: 14, clear: 0.52
  }
};

// Light under an open sky at each time of day, used in place of TIMES as `clear` rises. `sun` is direct light (the moon's, at the end),
// `el` how high the sun stands in degrees, `sky` how much of the painted sky is [day, dusk, night].
export const OPEN = [
  { t: 0,   zenith: [.200, .310, .520], horizon: [.420, .480, .540], lamp: .5, exposure: .80, sun: [3.05, 2.80, 2.42], el: 47, az: 0.62, warm: 0, sky: [1, 0, 0] },
  { t: .16, zenith: [.170, .235, .370], horizon: [.380, .375, .385], lamp: .6, exposure: .95, sun: [3.05, 2.12, 1.28], el: 21, az: 0.26, warm: .55, sky: [.55, 0, 0] },
  { t: .30, zenith: [.105, .150, .235], horizon: [.300, .262, .262], lamp: .8, exposure: 1.12, sun: [2.9, 1.42, .56], el: 6.81, az: -0.081, warm: 1, sky: [0, 0, 0] },       // the menu's sunset
  { t: .40, zenith: [.045, .060, .110], horizon: [.115, .085, .100], lamp: 1, exposure: 1.75, sun: [.30, .09, .05], el: -.4, az: -0.16, warm: .6, sky: [0, .62, 0] },
  { t: .50, zenith: [.018, .026, .056], horizon: [.040, .034, .048], lamp: 1, exposure: 2.7, sun: [0, 0, 0], el: -5, az: -0.24, warm: .1, sky: [0, 1, .08] },
  { t: .72, zenith: [.0052, .0072, .0140], horizon: [.0085, .0105, .0165], lamp: 1, exposure: 3.4, sun: [.040, .050, .074], el: -16, az: -0.4, warm: 0, sky: [0, 1, .92] },
  { t: 1,   zenith: [.0042, .0060, .0120], horizon: [.0070, .0090, .0145], lamp: 1, exposure: 3.6, sun: [.050, .062, .090], el: -30, az: -0.6, warm: 0, sky: [0, 1, 1] }
];
export const MOON = [.62, .52, .58];

// What the clock says at each point on the slider
const HOURS = [[0, 14], [.16, 18], [.30, 20], [.5, 21], [1, 25.5]];
export const clock = t => { let i = 0; while (i < HOURS.length - 2 && t > HOURS[i + 1][0]) i++; const [a, x] = HOURS[i], [b, y] = HOURS[i + 1], m = Math.round((x + (y - x) * (t - a) / (b - a)) * 12) * 5 % 1440, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

// Sky and light under storm cloud at three times of day (linear light), blended by `time`.
export const TIMES = [
  { zenith: [.30, .33, .36],  horizon: [.46, .49, .51],   lamp: .55, exposure: 0.95 },
  { zenith: [.034, .041, .050], horizon: [.040, .048, .057], lamp: 1.0, exposure: 2.7 },
  { zenith: [.0045, .0052, .0075], horizon: [.0062, .0070, .0088], lamp: 1.0, exposure: 3.2 }
];
