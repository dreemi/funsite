import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Weather, PORCH, TOWER, ROAD } from './weather.js';
import { floorAt, indoors, DOORS } from './station.js';
import { SCENES, clock, skyFor } from './presets.js?v=2';
import { makeGround } from './ground.js';
import { makeRain, makeLeaves } from './rain.js';
import { makeWorld, makeSky } from './world.js';
import { makePost } from './post.js';
import { Sound } from './audio.js';
import { loadGI, bakeTop, lightDoors } from './gi.js';
import { makeBolt } from './bolt.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
// Backdrop mode (storm/?backdrop): the home page shows this page behind itself. No menu, lighter graphics, and the
// home page picks the weather by sending { storm: 'weather' | 'enter' }. We send back { storm: 'ready' | 'wind' | 'left' | 'fail' }.
const BACK = new URLSearchParams(location.search).has('backdrop') && parent !== window, tell = (storm, more) => { if (BACK) parent.postMessage({ storm, ...more }, '*'); };
if (BACK) document.documentElement.classList.add('backdrop');
const KEY = 'storm-settings', load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const fail = m => { document.body.className = 'failed'; $('msg').textContent = m; tell('fail'); };

async function boot(kept) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }); }
  catch { return fail('This needs WebGL 2, and this browser has it turned off or does not support it.'); }
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false;

  // ---- load, with honest progress
  const TEX = { asphalt_c: 'jpg', asphalt_n: 'jpg', grass_c: 'jpg', blade: 'jpg', bark_c: 'jpg', ...Object.fromEntries(['brick', 'plaster', 'floor', 'ceil', 'conc', 'slate', 'metal', 'wood', 'door'].flatMap(n => [[n + '_c', 'jpg'], [n + '_n', 'jpg']])), leaves: 'png', leaf: 'png', seed: 'png' }, GLB = ['covered_car', 'metal_trash_can', 'plastic_monobloc_chair_01', 'metal_office_desk', 'metal_stool_01', 'vintage_radio_transceiver', 'desk_lamp_arm_01', 'vintage_telephone_wall_clock', 'binoculars', 'painted_wooden_bench', 'Rockingchair_01', 'painted_wooden_cabinet', 'wooden_bookshelf_worn', 'Television_01',
    'wooden_candlestick', 'wooden_table_02', 'painted_wooden_chair_02', 'vintage_spacecraft_instrument', 'binder_notebook', 'seadogs_compass', 'vintage_suitcase', 'rubber_boots', 'power_box_01', 'hanging_industrial_lamp', 'industrial_wall_lamp', 'vintage_day_bed',
    'WoodenTable_03', 'book_encyclopedia_set_01', 'standing_chalkboard_01', 'painted_wooden_table', 'scandinavian_masonry_heater', 'hanging_picture_frame_02', 'vintage_grandfather_clock_01', 'wooden_crate_01', 'modular_electricity_poles', 'tree_a', 'tree_b', 'tree_c'];
  let done = 0; const total = Object.keys(TEX).length + GLB.length, tick = v => { $('bar').style.width = ++done / total * 100 + '%'; return v; };
  const tex = {}, glb = {}, tl = new THREE.TextureLoader(), gl = new GLTFLoader();
  await Promise.all([
    ...Object.entries(TEX).map(async ([n, e]) => { const t = tick(await tl.loadAsync(`assets/${n}.${e}`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (!n.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace; tex[n] = t; }),
    ...GLB.map(async n => { glb[n] = tick(await gl.loadAsync(`assets/${n}.glb`).catch(() => null))?.scene; }),   // props are optional
    document.fonts?.load('900 80px Overpass').catch(() => {})
  ]);

  // ---- build
  const W = new Weather(); Object.assign(W.p, SCENES.start); Object.assign(W.live, SCENES.start); const sound = new Sound(), saved = { ...load(), ...kept };
  if (saved.look !== 3) { delete saved.lightning; if (saved.look !== 2) { delete saved.time; if (kept) delete kept.me; } }          // settings from before the darker version
  for (const k in W.p) if (typeof saved[k] === 'number') W.p[k] = W.live[k] = saved[k];
  W.p.clear = W.live.clear = skyFor(W.p.rain); const mine = { ...W.p };                                         // your storm; the menu runs its own calm evening
  if (typeof saved.vol === 'number') sound.vol = saved.vol;
  if (calm) mine.lightning = 0; Object.assign(W.p, SCENES.calm); Object.assign(W.live, SCENES.calm); W.U.uWet.value = 0; W.calmFlash = calm;
  await loadGI(W); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const camera = new THREE.PerspectiveCamera(64, 1, .08, 900);
  const post = makePost(renderer, W), world = makeWorld(renderer, W, tex, glb), ground = makeGround(W, tex, post.refl), rain = makeRain(W), leaves = makeLeaves(W, tex.leaf);
  const skyDome = makeSky(W); world.scene.add(ground, leaves, skyDome); bakeTop(renderer, world, [ground, leaves, skyDome, world.grass, world.wires, world.meadow, ...world.cards, ...world.trees]);

  // a small sky-only environment so wet metal and paint have something to reflect
  const env = new THREE.Scene(); env.add(makeSky(W)); const pm = new THREE.PMREMGenerator(renderer); let envT = -1, envRT;
  const refreshEnv = () => { const e = W.live.time + W.U.uClear.value * 2; if (Math.abs(e - envT) < (W.U.uClear.value > .02 && envT > 0 ? .10 : .02)) return; envT = e; const o = pm.fromScene(env, .02); envRT?.dispose(); envRT = o; world.scene.environment = o.texture; world.scene.environmentIntensity = .8; };

  // ---- you
  const me = { x: 12.2, z: 13.2, y: 0, fl: 0, yaw: .50, pitch: .13, vx: 0, vz: 0, bob: 0 }, keys = new Set(), camV = new THREE.Vector3(), last = new THREE.Vector3();
  if (kept?.me) Object.assign(me, kept.me);
  const move = { x: 0, y: 0 };
  // the menu's own viewpoint, and how much of it we are using (1 menu, 0 you)
  const shot = { p: new THREE.Vector3(27.5, 2.35, 21.5), at: new THREE.Vector3(-9, 5.2, 2), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3() }; let menu = 1, menuTo = 1, idle = SCENES.calm;       // idle: the weather while nobody is playing
  if (BACK || location.hash.includes('still')) shot.at.set(-9, 2.2, 2);                      // tilt down a little, so the tower stands clear above the page
  const walk = dt => {
    if (menu > .15) { me.vx = me.vz = 0; return; }
    const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0); let f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - move.y, s = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + move.x;
    const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const v = keys.has('ShiftLeft') ? 5.2 : 2.3, sn = Math.sin(me.yaw), cs = Math.cos(me.yaw), e = 1 - Math.exp(-dt * 9);
    me.vx += ((-sn * f + cs * s) * v - me.vx) * e; me.vz += ((-cs * f - sn * s) * v - me.vz) * e; 
    // try the full step, then slide: around the tower, then along each axis
    const nx = me.x + me.vx * dt, nz = me.z + me.vz * dt, rx = me.x - TOWER.x, rz = me.z - TOWER.z, rr = Math.hypot(rx, rz) || 1, td = (me.vx * -rz + me.vz * rx) / rr * dt, k2 = rr / Math.hypot(rx - rz / rr * td, rz + rx / rr * td);
    for (const [x, z] of [[nx, nz], ...(rr < 7 ? [[TOWER.x + (rx - rz / rr * td) * k2, TOWER.z + (rz + rx / rr * td) * k2]] : []), [nx, me.z], [me.x, nz]]) { const h = floorAt(x, z, me.fl); if (h !== null) { me.x = x; me.z = z; me.fl = h; break; } }
    me.y += (me.fl - me.y) * (1 - Math.exp(-dt * 14));
    for (const [x0, z0, x1, z1, up] of world.solids) { if (up ? me.fl < 6 : me.fl > 1) continue; const r = .32, a = x0 - r, b = z0 - r, c = x1 + r, d = z1 + r; if (me.x > a && me.x < c && me.z > b && me.z < d) { const m = [me.x - a, c - me.x, me.z - b, d - me.z], i = m.indexOf(Math.min(...m)); if (i === 0) me.x = a; else if (i === 1) me.x = c; else if (i === 2) me.z = b; else me.z = d; } }
    me.x = Math.max(-48, Math.min(48, me.x)); me.z = Math.max(-26, Math.min(ROAD + 16, me.z)); me.bob += Math.hypot(me.vx, me.vz) * dt;
  };

  // ---- doors: E opens or shuts whichever one you are standing at and facing
  const near = () => { if (menu > .05) return null; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw); let best = null, bd = 2.3; for (const d of DOORS) { if (Math.abs(me.fl - d.fl) > 1) continue; const dx = d.x - me.x, dz = d.z - me.z, l = Math.hypot(dx, dz); if (l < bd && (l < .9 || (dx * fx + dz * fz) / l > .45)) { bd = l; best = d; } } return best; };
  const use = d => { if (!d) return; d.want = d.want ? 0 : 1; if (d.want) sound.door(d, 'open', me); };
  let lit = 0; const swing = dt => {
    const d0 = near(), say = d0 ? (d0.want ? 'Close' : 'Open') : ''; if ($('act').dataset.say !== say) { $('act').dataset.say = say; $('act').hidden = !say; if (say) $('actw').textContent = say + ' door'; }
    let moved = false; for (const d of DOORS) { if (d.t === d.want) continue; const inWay = me.x > d.block[0] - .05 && me.x < d.block[2] + .05 && me.z > d.block[1] - .05 && me.z < d.block[3] + .05 && Math.abs(me.fl - d.fl) < 1; if (!d.want && inWay) { d.want = 1; }      // never shuts on you
      const was = d.t; d.t = d.want ? Math.min(1, d.t + dt / 1.25) : Math.max(0, d.t - dt / .85); if (!d.want && was > .30 && d.t <= .30) sound.door(d, 'close', me); d.pose(); moved = true; }
    if (moved) { W.doorsMoved = true; if ((lit += dt) > .07 || DOORS.every(d => d.t === d.want)) { lit = 0; lightDoors([DOORS[0].open, DOORS[1].open]); } } };
  // ---- frame
  let count = 0, since = 0, detail = 1, scale = 1, avg = 14, held = 0, mode = saved.quality || 'auto';
  const cap = () => Math.min(devicePixelRatio || 1, 1.5);
  const resize = () => { const w = innerWidth, h = innerHeight, r = Math.min(cap() * scale, 2200 / Math.max(w, 1)); renderer.setPixelRatio(1); renderer.setSize(Math.max(2, w * r | 0), Math.max(2, h * r | 0), false); post.size(Math.max(2, w * r | 0), Math.max(2, h * r | 0)); camera.aspect = w / h; camera.fov = w < h ? 78 : 60; camera.updateProjectionMatrix(); };
  const quality = m => { mode = m; [scale, detail] = { auto: [.85, 1], high: [1, 1], low: [.5, .55] }[m]; rain.update.detail = detail; world.grass.geometry.instanceCount = 190000 * detail | 0; world.meadow.geometry.instanceCount = world.meadow.userData.count * detail | 0; post.ao = m !== 'low'; resize(); };
  const backdrop = () => { quality('low'); mode = 'backdrop'; scale = .6; resize(); };       // behind a page of text: fewer pixels, 30 frames a second
  addEventListener('resize', resize); if (BACK) { const m = mode; backdrop(); mode = m; } else quality(mode); refreshEnv(); let chosen = mode;
  const eye = { x: 0, y: 0, z: 0, fov: 1 };
  let gLocal = .5, cover = 0, inside = 0; const bolt = makeBolt(W); let rumble = []; rain.scene.add(bolt.mesh, world.water, world.shine); W.nextFront = 3;
  const step = (dt, draw = true) => {
    walk(dt); swing(dt); W.update(dt, me); refreshEnv();
    const g = gLocal = W.gustAt(me.x, me.z), t = W.time, k = calm ? 0 : Math.min(1, W.live.wind / 18) * g * (1 - inside) * (me.fl > 5 ? 1.5 : 1);
    const buf = (a, b) => Math.sin(t * a) * .6 + Math.sin(t * b + 1.3) * .4;
    camera.position.set(me.x, me.y + 1.66 + (calm ? 0 : Math.sin(me.bob * 4.2) * .018), me.z);
    camera.rotation.set(me.pitch + k * .0035 * buf(5.1, 8.7), me.yaw + k * .003 * buf(4.3, 7.1), k * .006 * buf(1.7, 5.9), 'YXZ'); 
    if (!calm) { rumble = rumble.filter(q => t < q[0] + 2.5); for (const [t0, a] of rumble) if (t > t0) { const e = a * .011 * Math.exp(-(t - t0) * 1.9); camera.rotation.x += e * Math.sin(t * 41); camera.rotation.z += e * .7 * Math.sin(t * 53 + 1); camera.position.y += e * .5 * Math.sin(t * 37); } }      // you feel the close ones
    camera.updateMatrixWorld();
    const ind = menu < .3 && indoors(me.x, me.y + 1.6, me.z), pr = Math.min(me.x - PORCH.x0, PORCH.x1 - me.x, PORCH.z1 - me.z, me.z - PORCH.z0), want = ind ? 1 : me.fl > 5 ? .3 : Math.max(0, Math.min(.75, pr / 1.6 + .2));
    cover += (want - cover) * Math.min(1, dt * 4); inside += (ind - inside) * Math.min(1, dt * 4);
    W.inCab = ind && me.fl > 6; W.inHall = ind && me.fl < 6; const eyes = W.surge > .1 ? .62 : ind && me.fl < 5.5 ? 3.9 : ind ? 1.9 : 1; W.adapt = (W.adapt || 1) + (eyes - (W.adapt || 1)) * (1 - Math.exp(-dt * (W.surge > .1 ? 3.5 : 1.1)));      // your eyes adjust to the dark rooms, slowly
    if (menu > 0) {
      const sp = calm ? 9 : 1 / 7; menu = menuTo > menu ? Math.min(1, menu + dt * sp * 1.8) : Math.max(0, menu - dt * sp); const e = menu * menu * menu * (menu * (menu * 6 - 15) + 10), dr = calm ? 0 : 1;
      shot.v.copy(shot.p); shot.v.x += dr * .55 * Math.sin(t * .061); shot.v.y += dr * .10 * Math.sin(t * .13); shot.v.z += dr * .4 * Math.sin(t * .047 + 1); shot.m.lookAt(shot.v, shot.at, camera.up); shot.q.setFromRotationMatrix(shot.m);
      camera.position.lerp(shot.v, e); camera.position.y += Math.sin(e * Math.PI) * 1.6; camera.quaternion.slerp(shot.q, e); camera.updateMatrixWorld();
    }
    Object.assign(eye, { x: camera.position.x, y: camera.position.y, z: camera.position.z, fov: camera.fov * Math.PI / 180 });
    camV.subVectors(camera.position, last).divideScalar(Math.max(dt, .001)); if (camV.length() > 12) camV.set(0, 0, 0); camV.multiplyScalar(calm ? 0 : 1); last.copy(camera.position);
    W.U.uEye.value.copy(camera.position); bolt.update(dt, 2 * Math.tan(eye.fov / 2) / W.U.uRes.value.y, post.fog.texture); rain.update(dt, eye, camV); leaves.userData.update(dt, camera.position); world.update(dt);
    world.grass.material.uniforms.uPix.value = 2 * Math.tan(eye.fov / 2) / W.U.uRes.value.y;
    sound.update(W, g, cover, inside, me, document.hidden, DOORS);
    if (draw) { renderer.info.reset(); post.render(world, ground, rain.scene, camera); }
  };
  W.onBolt = b => { sound.thunder(b, me.yaw); bolt.strike(camera.position, b); if (b.dist < 700) rumble.push([W.time + b.dist / 343, b.rod ? 1.7 : Math.min(1, 220 / b.dist)]); };
  let prev = 0, ui = 0;
  const loop = now => {
    const behind = BACK && menuTo && menu > .99; if (behind && now - prev < 30) return;
    const gap = now - prev, ms = Math.min(100, gap); prev = now; step(Math.min(.05, ms / 1000));
    if (!behind) { avg += (ms - avg) * .04; held += ms; } else if (gap < 2000) { avg += (Math.min(400, gap) - avg) * .08; held += gap; }       // a gap that long is a tab you left, not a slow frame
    if (++count && now - since > 500) { $('fps').textContent = Math.round(count * 1000 / (now - since)) + ' fps'; count = 0; since = now; }
    if (behind && held > 3000 && !document.hidden && avg > 48) { held = 0; if (scale > .34) { scale *= .8; resize(); } else if (avg > 80) { renderer.setAnimationLoop(null); return tell('fail'); } }       // too slow for this computer: the page goes back to a still picture
    if (!behind && mode === 'auto' && held > 2500 && !document.hidden) {                 // trade pixels for smoothness, never the other way round
      if (avg > 21 && scale > .42) { scale = Math.max(.42, scale * .86); held = 0; if (scale < .55) { detail = .6; rain.update.detail = detail; world.grass.geometry.instanceCount = 100000; world.meadow.geometry.instanceCount = world.meadow.userData.count * .6 | 0; } resize(); }
      else if (avg < 12.5 && scale < 1) { scale = Math.min(1, scale * 1.08); held = 0; resize(); }
    }
    if ((ui += ms) > 200) { ui = 0; $('mph').textContent = Math.round(W.speed(gLocal) * 2.237); tell('wind', { mph: Math.round(W.speed(gLocal) * 2.237) }); }
  };
  window.storm = { DOORS, use, near, sound, get menu() { return menu; }, set menu(v) { menu = menuTo = v; if (!v) { Object.assign(W.p, mine); Object.assign(W.live, mine); W.U.uWet.value = 1; } }, THREE, W, me, step, post, renderer, camera, world, quality, stop: () => renderer.setAnimationLoop(null), stats: () => ({ avg, scale, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }) };
  if (!location.hash.includes('hold')) renderer.setAnimationLoop(loop);

  // ---- controls
  const snap = () => ({ ...mine, vol: sound.vol, quality: chosen, look: 3 }), save = () => { try { localStorage.setItem(KEY, JSON.stringify(snap())); } catch { } };
  window.claude?.hot?.snapshot(() => ({ ...snap(), me: { x: me.x, y: me.y, fl: me.fl, z: me.z, yaw: me.yaw, pitch: me.pitch } }));
  const CTL = ['rain', 'wind', 'gust', 'mist', 'lightning', 'time'], told = () => { $('clock').textContent = clock(mine.time); $('time').setAttribute('aria-valuetext', clock(mine.time)); };
  const show = () => { for (const n of CTL) $(n).value = mine[n]; told(); $('vol').value = sound.vol; $('quality').value = chosen; };
  for (const n of CTL) $(n).addEventListener('input', e => { mine[n] = +e.target.value; if (n === 'rain') mine.clear = skyFor(mine.rain); if (!menuTo) { W.p[n] = mine[n]; W.p.clear = mine.clear; } told(); save(); });
  $('vol').addEventListener('input', e => { sound.vol = +e.target.value; save(); }); $('quality').addEventListener('change', e => { quality(chosen = e.target.value); save(); });
  for (const b of document.querySelectorAll('[data-scene]')) b.onclick = () => { Object.assign(mine, SCENES[b.dataset.scene]); if (calm) mine.lightning = 0; if (!menuTo) Object.assign(W.p, mine); show(); save(); }; show();
  const squall = () => W.squall(me, 1, 48); $('squall').onclick = squall;
  const panel = v => { $('panel').hidden = !v; for (const b of ['tune', 'options']) $(b).setAttribute('aria-expanded', v); }; $('tune').onclick = () => panel($('panel').hidden);
  let entered = false; const view = $('view'), lock = () => { try { view.requestPointerLock?.()?.catch?.(() => { }); } catch { } };
  // ---- menu: the storm rolls in when you start, and clears when you come back
  const body = document.body, begin = () => {
    if (entered) return; entered = true; menuTo = 0; if (BACK) quality(chosen); W.rate = calm ? 9 : .62; Object.assign(W.p, mine); W.nextFront = 7; W.nextBolt = 6.5; panel(false); body.className = 'play'; view.focus(); if (matchMedia('(pointer:fine)').matches) lock();
    setTimeout(() => { if (entered) W.rate = 1.6; }, 9000); sound.start().catch(() => { $('note').textContent = 'Sound could not load here.'; });
  };
  const leave = () => { if (!entered) return; entered = false; keys.clear(); move.x = move.y = 0; document.exitPointerLock?.(); menuTo = 1; if (menu === 0) menu = .001; W.rate = calm ? 9 : .9; Object.assign(W.p, idle); if (BACK) { backdrop(); tell('left'); } W.pulses = []; panel(false); body.className = 'menu'; document.activeElement?.blur?.(); };
  if (BACK) {
    idle = SCENES.drizzle; Object.assign(W.p, idle); Object.assign(W.live, idle); W.U.uWet.value = .35;
    addEventListener('message', e => { if (e.source !== parent || !e.data) return; if (e.data.storm === 'enter') begin();
      if (e.data.storm === 'weather') { const at = Math.max(0, Math.min(2, +e.data.at || 0)), a = at < 1 ? SCENES.drizzle : SCENES.goldenStorm, b = at < 1 ? SCENES.goldenStorm : SCENES.hardRain, m = at < 1 ? at : at - 1; idle = {}; for (const k in a) if (typeof a[k] === 'number') idle[k] = a[k] + (b[k] - a[k]) * m;       // 0 drizzle at sunset, 1 rain with the sun in it, 2 the full storm
        idle.lightning *= .6; if (calm) idle.lightning = 0; if (menuTo) { W.rate = .9; Object.assign(W.p, idle); } } });
    $('home').hidden = false; $('home').onclick = leave; $('leave').textContent = 'Back to the site'; $('keys').firstChild.textContent = $('keys').textContent.replace('M menu', 'M back to the site');
  }
  tell('ready');
  body.className = 'menu'; $('go').onclick = begin; $('options').onclick = () => panel($('panel').hidden); $('leave').onclick = leave;
  const look = (dx, dy, k) => { me.yaw -= dx * k; me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - dy * k)); };
  addEventListener('mousemove', e => { if (document.pointerLockElement === view) look(e.movementX, e.movementY, .0021); });
  const ptr = new Map();
  view.addEventListener('pointerdown', e => { if (!entered) return; if (e.pointerType === 'mouse') { panel(false); lock(); } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, walk: e.pointerType !== 'mouse' && e.clientX < innerWidth * .4 }); view.setPointerCapture?.(e.pointerId); });
  view.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p || document.pointerLockElement) return; if (p.walk) { const c = v => Math.max(-1, Math.min(1, v / 60)); move.x = c(e.clientX - p.sx); move.y = c(e.clientY - p.sy); } else look(e.clientX - p.x, e.clientY - p.y, .0042); p.x = e.clientX; p.y = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, e => { if (ptr.get(e.pointerId)?.walk) move.x = move.y = 0; ptr.delete(e.pointerId); });
  addEventListener('keydown', e => { if (!entered && !BACK && e.code === 'Enter' && document.activeElement === body) return begin(); if (!entered || /INPUT|SELECT/.test(e.target.tagName) && e.code.startsWith('Arrow')) return; if (/^(Arrow|Space)/.test(e.code) && e.target.tagName !== 'BUTTON') e.preventDefault(); keys.add(e.code); if (e.repeat) return;
    if (e.code === 'KeyG') squall(); if (e.code === 'KeyM') return leave(); if (e.code === 'KeyL' && !calm) W.strike(me, true); if (e.code === 'KeyE') use(near()); if (e.code === 'KeyK' && !calm) W.strike(me, true, true); if (e.code === 'KeyT') { document.exitPointerLock?.(); panel($('panel').hidden); } if (e.code === 'KeyH') $('hud').classList.toggle('bare'); });
  $('act').onclick = () => { use(near()); view.focus(); };
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
}
const start = d => boot(d || {}).catch(e => { console.error(e); fail('The storm could not load. Reload the page to try again.'); });
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
