// Real recordings only (see CREDITS.md). Loops are mixed live by the gust passing over you.
const LOOPS = ['rain', 'hiss', 'gusts', 'howl', 'roof'];
const THUNDER = { near: ['thunder_close1', 'thunder_close2', 'thunder_close3'], mid: ['thunder_mid1', 'thunder_mid2'], far: ['thunder_far1', 'thunder_far2'] };
export class Sound {
  constructor() { this.on = false; this.vol = .8; this.n = {}; }
  async start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = c.createGain(); this.master.gain.value = 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -5; lim.ratio.value = 7; lim.attack.value = .004; this.master.connect(lim).connect(c.destination);
    // everything outdoors, thunder included, passes through one filter that closes when you step inside
    this.out = c.createBiquadFilter(); this.out.type = 'lowpass'; this.out.frequency.value = 20000; this.out.Q.value = .5; this.out.connect(this.master);
    const get = async n => { const r = await fetch(`audio/${n}.mp3`); if (!r.ok) throw Error(n); return c.decodeAudioData(await r.arrayBuffer()); };
    await Promise.all(LOOPS.map(async n => {
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.buffer = await get(n); s.loop = true;
      s.loopStart = .1; s.loopEnd = .1 + { rain: 26, hiss: 24, gusts: 40, howl: 22, roof: 20 }[n]; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 16000;
      s.connect(f).connect(p).connect(g).connect(n === 'roof' || n === 'howl' ? this.master : this.out); s.start(0, Math.random() * 15); this.n[n] = { s, g, f, p };
    }));
    this.on = true; this.bufs = {};
    for (const n of new Set([...Object.values(THUNDER).flat(), 'arc'])) get(n).then(b => this.bufs[n] = b).catch(() => {});
  }
  thunder({ dist, angle, rod }, yaw) {
    if (!this.on) return; const c = this.ctx, side = Math.max(-.7, Math.min(.7, Math.cos(angle) * Math.cos(yaw) - Math.sin(angle) * Math.sin(yaw))), at = c.currentTime + dist / 343;      // light first, then sound
    const play = (kind, when, gain, cut, pan) => { const l = THUNDER[kind].filter(n => this.bufs[n] && n !== this.lastT); if (!l.length) return; const n = l[Math.random() * l.length | 0]; this.lastT = n;
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.buffer = this.bufs[n]; s.playbackRate.value = .88 + Math.random() * .18; f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = gain; p.pan.value = pan;
      s.connect(f).connect(p).connect(g).connect(this.out); s.start(when); };
    if (rod) {                                                          // it hit the building: the crack, the wiring screaming, then the sky falling in
      play('near', at, 2.9, 18000, side * .3); play('near', at + .06, 1.8, 6000, -side * .3); play('mid', at + .9, 1.5, 5000, 0); play('far', at + 3.4, 1.3, 900, -side * .5); this.duck = [at, .4];
      if (this.bufs.arc) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.bufs.arc; g.gain.value = Math.min(1.1, 14 / (dist + 6)) + .12; s.connect(g).connect(this.master); s.start(at + .12); }
    } else if (dist < 480) { play('near', at, 2.1 * Math.pow(200 / Math.max(dist, 140), .35), 17000, side * .45); play('far', at + 3.2 + Math.random() * 2, 1.0, 900, -side * .5); this.duck = [at, .55]; }
    else if (dist < 1600) { play('mid', at, 1.75, 5.2e6 / dist, side * .6); if (Math.random() < .6) play('far', at + 4 + Math.random() * 3, .8, 800, -side * .5); this.duck = [at, .72]; }
    else play('far', at, 1.35, 4.5e6 / dist, side * .7);
  }
  update(W, g, cover, inside, yaw, muted) {
    if (!this.on) return; const t = this.ctx.currentTime, L = W.live, w = Math.min(1.5, L.wind / 14), set = (p, v, k = .18) => p.setTargetAtTime(v, t, k), N = this.n;
    set(this.master.gain, muted ? 0 : this.vol, .25);
    set(this.out.frequency, 20000 * Math.pow(620 / 20000, inside), .22);
    // the rain drops back for a moment so the boom has room
    const dk = this.duck && t > this.duck[0] - .1 ? 1 - (1 - this.duck[1]) * Math.exp(-Math.max(0, t - this.duck[0]) / 3.5) : 1, r = dk * L.rain * (.4 + .75 * g), gw = Math.pow(Math.max(0, g), 1.7) * w;
    const shut = 1 - .45 * inside;                                       // indoors: roof drumming, muffled wind, a whistle at the frames
    set(N.rain.g.gain, r * (1 - .5 * cover) * shut); set(N.hiss.g.gain, r * r * (1 - .8 * cover) * 1.5 * shut); set(N.roof.g.gain, r * cover * (1.5 - .5 * inside));
    set(N.gusts.g.gain, (.18 + 1.9 * gw) * w * shut, .3); set(N.howl.g.gain, .5 * Math.max(0, gw - .28) * (1 + .5 * cover), .4);
    set(N.howl.s.playbackRate, .88 + .16 * g, .5); set(N.rain.f.frequency, 15000 - 9500 * cover); set(N.hiss.f.frequency, 16000 - 9000 * cover); set(N.gusts.f.frequency, (900 + 5200 * g) * (1 - .7 * inside));
    const d = W.U.uDir.value, side = -(d.x * Math.cos(yaw) - d.y * Math.sin(yaw)); set(N.gusts.p.pan, side * .4, .3); set(N.howl.p.pan, side * .55, .3);
  }
}
