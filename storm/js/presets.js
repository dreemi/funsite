// Every scene is plain data, so a new kind of weather is a new entry here, not new code.
// Sliders in the panel write to a live copy of these numbers.
export const SCENES = {
  hardRain: {
    name: 'Hard rain',
    rain: 0.95,       // 0..1  how much water is falling
    wind: 13,         // m/s   average wind
    gust: 0.85,       // 0..1  how uneven the wind is: 0 steady, 1 comes in walls
    mist: 0.7,        // 0..1  blown spray and rain curtains
    lightning: 0.35,  // 0..1  how often it strikes
    time: 0.44,       // 0 day, 0.5 dusk, 1 night
    windAngle: 14     // degrees; 0 blows left to right along the road
  }
};

// Sky and light at three times of day (linear light), blended by `time`.
export const TIMES = [
  { zenith: [.30, .33, .36],  horizon: [.46, .49, .51],   lamp: .55, exposure: 0.95 },
  { zenith: [.032, .044, .064], horizon: [.076, .096, .120], lamp: 1.0, exposure: 1.75 },
  { zenith: [.0045, .0052, .0075], horizon: [.017, .018, .022], lamp: 1.0, exposure: 2.0 }
];
