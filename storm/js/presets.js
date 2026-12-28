// Every scene is plain data, so a new kind of weather is a new entry here, not new code.
// Sliders in the panel write to a live copy of these numbers.
export const SCENES = {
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
    time: 0.58,       // 0 day, 0.5 dusk, 1 night
    windAngle: 14,    // degrees; 0 blows left to right along the road
    clear: 0          // 0 storm cloud, 1 open evening sky with a low sun
  }
};

// Sky and light at three times of day (linear light), blended by `time`.
// The open evening sky, used in place of TIMES as `clear` rises
export const EVENING = { zenith: [.105, .150, .235], horizon: [.300, .262, .262], lamp: .8, exposure: 1.12, sun: [2.9, 1.42, .56], dir: [-.985, .118, .08] };

export const TIMES = [
  { zenith: [.30, .33, .36],  horizon: [.46, .49, .51],   lamp: .55, exposure: 0.95 },
  { zenith: [.034, .041, .050], horizon: [.040, .048, .057], lamp: 1.0, exposure: 2.7 },
  { zenith: [.0045, .0052, .0075], horizon: [.0062, .0070, .0088], lamp: 1.0, exposure: 3.2 }
];
