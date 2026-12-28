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
    this.out = c.createBiquadFilter(); this.out.type = 'lowpass'; this.out.frequency.value = 20000; this.out.Q.value = .5; this.wall = c.createGain(); this.out.connect(this.wall).connect(this.master);
    // The storm outside is one bus. It reaches you through the walls (above), and through each open door, from that door's direction.
    this.raw = c.createGain(); this.raw.connect(this.out); this.ways = [0, 1, 2].map(() => { const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0; this.raw.connect(f).connect(p).connect(g).connect(this.master); return { f, g, p }; });
    const get = async n => { const r = await fetch(`audio/${n}.mp3`); if (!r.ok) throw Error(n); return c.decodeAudioData(await r.arrayBuffer()); };
    await Promise.all(LOOPS.map(async n => {
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.buffer = await get(n); s.loop = true;
      s.loopStart = .1; s.loopEnd = .1 + { rain: 26, hiss: 24, gusts: 40, howl: 22, roof: 20 }[n]; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 16000;
      s.connect(f).connect(p).connect(g).connect(n === 'roof' || n === 'howl' ? this.master : this.raw); s.start(0, Math.random() * 15); this.n[n] = { s, g, f, p };
    }));
    this.on = true; this.bufs = {};
    for (const n of new Set([...Object.values(THUNDER).flat(), 'arc', 'door_open', 'door_close', 'gdoor_open', 'gdoor_close'])) get(n).then(b => this.bufs[n] = b).catch(() => {});
  }
  thunder({ dist, angle, rod }, yaw) {
    if (!this.on) return; const c = this.ctx, side = Math.max(-.7, Math.min(.7, Math.cos(angle) * Math.cos(yaw) - Math.sin(angle) * Math.sin(yaw))), at = c.currentTime + dist / 343;      // light first, then sound
    const play = (kind, when, gain, cut, pan) => { const l = THUNDER[kind].filter(n => this.bufs[n] && n !== this.lastT); if (!l.length) return; const n = l[Math.random() * l.length | 0]; this.lastT = n;
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.buffer = this.bufs[n]; s.playbackRate.value = .88 + Math.random() * .18; f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = gain; p.pan.value = pan;
      s.connect(f).connect(p).connect(g).connect(this.raw); s.start(when); };
    if (rod) {                                                          // it hit the building: the crack, the wiring screaming, then the sky falling in
      play('near', at, 2.9, 18000, side * .3); play('near', at + .06, 1.8, 6000, -side * .3); play('mid', at + .9, 1.5, 5000, 0); play('far', at + 3.4, 1.3, 900, -side * .5); this.duck = [at, .4];
      if (this.bufs.arc) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.bufs.arc; g.gain.value = Math.min(1.1, 14 / (dist + 6)) + .12; s.connect(g).connect(this.master); s.start(at + .12); }
    } else if (dist < 480) { play('near', at, 2.1 * Math.pow(200 / Math.max(dist, 140), .35), 17000, side * .45); play('far', at + 3.2 + Math.random() * 2, 1.0, 900, -side * .5); this.duck = [at, .55]; }
    else if (dist < 1600) { play('mid', at, 1.75, 5.2e6 / dist, side * .6); if (Math.random() < .6) play('far', at + 4 + Math.random() * 3, .8, 800, -side * .5); this.duck = [at, .72]; }
    else play('far', at, 1.35, 4.5e6 / dist, side * .7);
  }
  // how far sound travels from a door to you, and which way it seems to come from. Rooms join through the arch and up the stairs.
  route(d, me) {
    const up = me.fl > 5, dn = d.fl > 5, wing = me.x < -3.8 && !up, dw = d.x < -3.8, A = [-3.8, -6], S = [-1.6, -7.9]; let to = [d.x, d.z], l = 0;
    if (up !== dn) { l = 6.5 + Math.hypot(d.x - S[0], d.z - S[1]) * .6; if (up) to = S; else { to = S; if (wing) { l += Math.hypot(S[0] - A[0], S[1] - A[1]); to = A; } } } else if (wing !== dw && !up) { l = Math.hypot(d.x - A[0], d.z - A[1]); to = A; }
    const x = to[0] - me.x, z = to[1] - me.z, r = Math.hypot(x, z); return { l: l + r, pan: Math.max(-.85, Math.min(.85, (x * Math.cos(me.yaw) - z * Math.sin(me.yaw)) / Math.max(r, .8))) };
  }
  door(d, what, me) {
    const b = this.on && this.bufs[(d.glass ? 'gdoor_' : 'door_') + what]; if (!b) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), { l, pan } = this.route(d, me); s.buffer = b; s.playbackRate.value = .95 + Math.random() * .08; g.gain.value = 1.5 / (1 + l * .35); p.pan.value = pan * .7; s.connect(p).connect(g).connect(this.master); s.start();
  }
  update(W, g, cover, inside, me, muted, doors) {
    if (!this.on) return; const yaw = me.yaw, t = this.ctx.currentTime, L = W.live, w = Math.min(1.5, L.wind / 14), set = (p, v, k = .18) => p.setTargetAtTime(v, t, k), N = this.n;
    set(this.master.gain, muted ? 0 : this.vol, .25);
    // shut in: brick keeps out nearly everything, the glass room lets through more and brighter
    const glassy = me.fl > 5 ? 1 : 0, leak = glassy ? .50 : .20, dull = glassy ? 1250 : 380; this.seen = { leak, ways: [] };
    set(this.wall.gain, 1 - (1 - leak) * inside, .22); set(this.out.frequency, 20000 * Math.pow(dull / 20000, inside), .22);
    doors.forEach((d, i) => { const { l, pan } = this.route(d, me), v = inside * d.open * Math.min(1, 1.15 / (1 + Math.pow(l / 3.2, 1.35))), w = this.ways[i]; this.seen.ways.push(+v.toFixed(2)); set(w.g.gain, v, .08); set(w.f.frequency, 500 + 13500 * d.open / (1 + l * .16), .1); set(w.p.pan, pan * Math.min(1, l / 1.5), .08); });
    // the rain drops back for a moment so the boom has room
    const dk = this.duck && t > this.duck[0] - .1 ? 1 - (1 - this.duck[1]) * Math.exp(-Math.max(0, t - this.duck[0]) / 3.5) : 1, r = dk * L.rain * (.4 + .75 * g), gw = Math.pow(Math.max(0, g), 1.7) * w;
    const snug = 1 - inside * (glassy ? .25 : .62) * (1 - .7 * Math.min(1, doors.reduce((q, d) => q + d.open * (Math.abs(d.fl - me.fl) < 1 ? 1 : .25), 0)));                                       // indoors: roof drumming, muffled wind, a whistle at the frames
    const cv = cover * (1 - .75 * inside); set(N.rain.g.gain, r * (1 - .5 * cv)); set(N.hiss.g.gain, r * r * (1 - .8 * cv) * 1.5); set(N.roof.g.gain, r * cover * (1.5 - .5 * inside) * (1 - inside * (glassy ? .10 : .68)));
    set(N.gusts.g.gain, (.18 + 1.9 * gw) * w, .3); set(N.howl.g.gain, .5 * Math.max(0, gw - .28) * (1 + .5 * cover) * snug, .4);
    set(N.howl.s.playbackRate, .88 + .16 * g, .5); set(N.rain.f.frequency, 15000 - 9500 * cv); set(N.hiss.f.frequency, 16000 - 9000 * cv); set(N.gusts.f.frequency, 900 + 5200 * g);
    const d = W.U.uDir.value, side = -(d.x * Math.cos(yaw) - d.y * Math.sin(yaw)); set(N.gusts.p.pan, side * .4, .3); set(N.howl.p.pan, side * .55, .3);
  }
}
