// Real recordings only (see CREDITS.md). Loops are mixed live by the gust passing over you.
const LOOPS = ['rain', 'hiss', 'gusts', 'howl', 'roof'];
const THUNDER = { near: ['thunder_close1', 'thunder_close2'], mid: ['thunder_mid', 'thunder_mid2'], far: ['thunder_far', 'thunder_mid2'] };
export class Sound {
  constructor() { this.on = false; this.vol = .8; this.n = {}; }
  async start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = c.createGain(); this.master.gain.value = 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; this.master.connect(lim).connect(c.destination);
    // everything outdoors, thunder included, passes through one filter that closes when you step inside
    this.out = c.createBiquadFilter(); this.out.type = 'lowpass'; this.out.frequency.value = 20000; this.out.Q.value = .5; this.out.connect(this.master);
    const get = async n => { const r = await fetch(`audio/${n}.mp3`); if (!r.ok) throw Error(n); return c.decodeAudioData(await r.arrayBuffer()); };
    await Promise.all(LOOPS.map(async n => {
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.buffer = await get(n); s.loop = true;
      s.loopStart = .1; s.loopEnd = .1 + { rain: 26, hiss: 24, gusts: 40, howl: 22, roof: 20 }[n]; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 16000;
      s.connect(f).connect(p).connect(g).connect(n === 'roof' || n === 'howl' ? this.master : this.out); s.start(0, Math.random() * 15); this.n[n] = { s, g, f, p };
    }));
    this.on = true; this.bufs = {};
    for (const n of new Set(Object.values(THUNDER).flat())) get(n).then(b => this.bufs[n] = b).catch(() => {});
  }
  thunder({ dist, angle }, yaw) {
    if (!this.on) return; const k = dist < 700 ? 'near' : dist < 1700 ? 'mid' : 'far', b = this.bufs[THUNDER[k][Math.random() * 2 | 0]]; if (!b) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = .9 + Math.random() * .16;
    f.type = 'lowpass'; f.frequency.value = Math.min(15000, 5.5e6 / dist); g.gain.value = { near: 1.9, mid: 1.3, far: .8 }[k]; p.pan.value = Math.sin(angle + yaw + Math.PI / 2) * .5;
    s.connect(f).connect(p).connect(g).connect(this.out); s.start(c.currentTime + dist / 343);
  }
  update(W, g, cover, inside, yaw, muted) {
    if (!this.on) return; const t = this.ctx.currentTime, L = W.live, w = Math.min(1.5, L.wind / 14), set = (p, v, k = .18) => p.setTargetAtTime(v, t, k), N = this.n;
    set(this.master.gain, muted ? 0 : this.vol, .25);
    set(this.out.frequency, 20000 * Math.pow(620 / 20000, inside), .22);
    const r = L.rain * (.4 + .75 * g), gw = Math.pow(Math.max(0, g), 1.7) * w;
    const shut = 1 - .45 * inside;                                       // indoors: roof drumming, muffled wind, a whistle at the frames
    set(N.rain.g.gain, r * (1 - .5 * cover) * shut); set(N.hiss.g.gain, r * r * (1 - .8 * cover) * 1.5 * shut); set(N.roof.g.gain, r * cover * (1.5 - .5 * inside));
    set(N.gusts.g.gain, (.18 + 1.9 * gw) * w * shut, .3); set(N.howl.g.gain, .5 * Math.max(0, gw - .28) * (1 + .5 * cover), .4);
    set(N.howl.s.playbackRate, .88 + .16 * g, .5); set(N.rain.f.frequency, 15000 - 9500 * cover); set(N.hiss.f.frequency, 16000 - 9000 * cover); set(N.gusts.f.frequency, (900 + 5200 * g) * (1 - .7 * inside));
    const d = W.U.uDir.value, side = -(d.x * Math.cos(yaw) - d.y * Math.sin(yaw)); set(N.gusts.p.pan, side * .4, .3); set(N.howl.p.pan, side * .55, .3);
  }
}
