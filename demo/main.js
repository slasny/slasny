import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';
import { build, makeDrone, makePortal, makeRoom, makeBlaster } from './models.js';
import { sound, unlockAudio } from './sound.js';
import { loadPose, detect, drawPose, zoneAt } from './duel.js';

const $ = id => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const FLOOR = -1.5, WALL = 3.9, MAX_HP = 5, MAG = 8, LONG_SIDE_FOV = 65;

const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 40);
scene.add(camera, new THREE.HemisphereLight(0xffffff, 0x8a5a50, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(2, 5, 3);
scene.add(sun);

const room = makeRoom(FLOOR);
const blaster = makeBlaster();
camera.add(blaster);
const poster = new THREE.Group();
const posterPortal = makePortal(), posterDrone = makeDrone();
posterPortal.scale.setScalar(2.1);
posterDrone.position.z = 0.75;
posterDrone.scale.setScalar(3.1);
poster.add(posterPortal, posterDrone);
scene.add(room, poster);

let state = 'menu', time = 0, resume = 'play';
let score, hp, ammo, reload, cooldown, wave, waveWait, toSpawn, spawnWait;
let drones = [], bolts = [], portals = [], fx = [];
let stats;
let best = 0;
try { best = +localStorage.getItem('drones-best') || 0; } catch {}

function setState(s) {
  state = s;
  document.body.dataset.state = s;
  const menu = s === 'menu';
  poster.visible = menu;
  blaster.visible = s === 'play' || s === 'pause';
  room.visible = !menu && !document.body.classList.contains('live');
  resize();
}

// ---------- прицілювання ----------
const look = { yaw: 0, pitch: 0, gyro: false, target: new THREE.Quaternion(), zero: null };
const zAxis = V(0, 0, 1), yAxis = V(0, 1, 0);
const tiltFix = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const euler = new THREE.Euler(), q = new THREE.Quaternion();
const RAD = Math.PI / 180;

addEventListener('deviceorientation', e => {
  if (e.alpha === null || e.beta === null) return;
  euler.set(e.beta * RAD, e.alpha * RAD, -e.gamma * RAD, 'YXZ');
  look.target.setFromEuler(euler).multiply(tiltFix)
    .multiply(q.setFromAxisAngle(zAxis, -(screen.orientation?.angle ?? window.orientation ?? 0) * RAD));
  if (look.zero === null) {
    const f = V(0, 0, -1).applyQuaternion(look.target);
    look.zero = Math.atan2(-f.x, -f.z);
    look.yaw = 0;
  }
  if (!look.gyro) { look.gyro = true; document.body.classList.add('gyro'); }
});

function aim(dt) {
  if (look.gyro) {
    q.setFromAxisAngle(yAxis, look.yaw - look.zero).multiply(look.target);
    camera.quaternion.slerp(q, 1 - Math.exp(-dt * 30));
  } else {
    camera.quaternion.setFromEuler(euler.set(look.pitch, look.yaw, 0, 'YXZ'));
  }
}

// Гіроскоп не бачить кроків, тож ухилення - це нахил телефону вбік.
const held = { left: false, right: false };
function dodge(dt) {
  const right = V(1, 0, 0).applyQuaternion(camera.quaternion);
  let lean = (held.right ? 1 : 0) - (held.left ? 1 : 0);
  if (look.gyro && !lean) {
    const roll = -Math.asin(clamp(right.y, -1, 1)) / RAD;
    lean = Math.sign(roll) * clamp((Math.abs(roll) - 18) / 18, 0, 1);
  }
  right.y = 0;
  const goal = right.normalize().multiplyScalar(lean * 0.9);
  const step = goal.sub(camera.position);
  camera.position.add(step.clampLength(0, 3.6 * dt));
}

const gl = $('gl');
let drag = null;
gl.addEventListener('pointerdown', e => {
  drag = { x: e.clientX, y: e.clientY, moved: 0 };
  try { gl.setPointerCapture(e.pointerId); } catch {}
});
gl.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  look.yaw += dx * 0.005;
  look.pitch = clamp(look.pitch + dy * 0.005, -1.3, 1.3);
});
gl.addEventListener('pointerup', () => { if (drag && drag.moved < 8) shoot(); drag = null; });
gl.addEventListener('pointercancel', () => { drag = null; });
$('fire').addEventListener('pointerdown', shoot);
for (const side of ['left', 'right']) {
  $(side).addEventListener('pointerdown', () => { held[side] = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $(side).addEventListener(ev, () => { held[side] = false; });
}
const KEYS = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
addEventListener('keydown', e => {
  if (KEYS[e.code]) held[KEYS[e.code]] = true;
  if (state !== 'play' && state !== 'duel') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) shoot(); }
  if (e.code === 'Escape') pause();
});
addEventListener('keyup', e => { if (KEYS[e.code]) held[KEYS[e.code]] = false; });

// ---------- камера ----------
const video = $('cam');
async function startCamera() {
  try { sessionStorage.setItem('asked', 1); } catch {}
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  await video.play();
  try { sessionStorage.removeItem('asked'); } catch {}
  document.body.classList.add('live');
}
function stopCamera() {
  video.srcObject?.getTracks().forEach(t => t.stop());
  video.srcObject = null;
  document.body.classList.remove('live');
}
video.addEventListener('resize', resize);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w > h ? 60 : 68;
  if (document.body.classList.contains('live') && video.videoWidth) {
    // Кут огляду 3D-сцени підганяємо під обрізане object-fit: cover відео.
    const cover = Math.max(w / video.videoWidth, h / video.videoHeight);
    const focal = Math.max(video.videoWidth, video.videoHeight) * cover / 2 / Math.tan(LONG_SIDE_FOV / 2 * RAD);
    camera.fov = 2 * Math.atan(h / 2 / focal) / RAD;
  }
  camera.updateProjectionMatrix();
  const half = Math.tan(camera.fov / 2 * RAD);
  blaster.scale.setScalar(Math.min(half / 0.62, 1));
  blaster.position.set(0, -half * 0.47, -0.55);
  const dist = 6, side = w > h;
  const scale = side ? 1 : clamp(half * dist * camera.aspect / 2.1, 0.4, 1);
  poster.scale.setScalar(scale);
  poster.position.set(side ? half * dist * camera.aspect * 0.5 : 0, side ? 0 : half * dist * 0.46, -dist);
}
addEventListener('resize', resize);

// ---------- хід гри ----------
function clearWorld() {
  for (const o of [...drones, ...portals]) scene.remove(o.mesh, ...(o.shadow ? [o.shadow] : []));
  for (const o of [...bolts, ...fx]) scene.remove(o.mesh);
  drones = []; bolts = []; portals = []; fx = [];
}

function newGame() {
  clearWorld();
  score = 0; hp = MAX_HP; ammo = MAG; reload = 0; cooldown = 0;
  look.zero = null; look.yaw = look.pitch = 0;
  camera.position.set(0, 0, 0);
  startWave(1);
  setState('play');
  drawHud();
}

function startWave(n) {
  wave = n; waveWait = 1.6; toSpawn = Math.min(2 + n, 9); spawnWait = 0;
  say('Хвиля ' + n, 1.5);
  drawHud();
}

function spawn() {
  // Перші хвилі йдуть спереду, далі портали розповзаються довкола гравця.
  const spread = Math.min(0.55 + wave * 0.3, Math.PI);
  const f = V(0, 0, -1).applyQuaternion(camera.quaternion);
  const base = wave < 3 ? 0 : Math.atan2(f.x, -f.z);
  const a = base + rand(-spread, spread);
  const dir = V(Math.sin(a), 0, -Math.cos(a));
  const alongX = Math.abs(dir.x) > Math.abs(dir.z);
  const pos = dir.multiplyScalar(WALL / Math.max(Math.abs(dir.x), Math.abs(dir.z)));
  pos.y = rand(-0.3, 0.6);
  const normal = alongX ? V(-Math.sign(pos.x), 0, 0) : V(0, 0, -Math.sign(pos.z));
  const portal = makePortal();
  portal.position.copy(pos);
  portal.lookAt(pos.clone().add(normal));
  portal.scale.setScalar(0.001);
  scene.add(portal);
  portals.push({ mesh: portal, t: 0, angle: a, normal, spawned: false });
  sound.portal();
}

function addDrone(p) {
  const mesh = makeDrone();
  mesh.position.copy(p.mesh.position);
  const shadow = new THREE.Mesh(build.shadowGeo, build.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  scene.add(mesh, shadow);
  drones.push({ mesh, shadow, angle: p.angle, hp: wave < 3 ? 1 : 2, goal: hoverPoint(p.angle), move: rand(4, 6), attack: rand(2.5, 4), charge: 0, flash: 0, phase: rand(0, 6) });
}

function hoverPoint(a) {
  const b = a + rand(-0.45, 0.45), r = rand(2.1, 3);
  return V(Math.sin(b) * r, rand(-0.45, 0.55), -Math.cos(b) * r);
}

const ray = new THREE.Ray();
// Допуск росте з відстанню, щоб далекий дрон був не важчою ціллю за ближнього.
function targetInSight() {
  camera.updateMatrixWorld();
  ray.origin.setFromMatrixPosition(camera.matrixWorld);
  ray.direction.set(0, 0, -1).transformDirection(camera.matrixWorld);
  let target = null, near = 9;
  for (const [list, radius] of [[drones, 0.3], [bolts, 0.2]]) for (const o of list) {
    const along = o.mesh.position.clone().sub(ray.origin).dot(ray.direction);
    if (along > 0 && along < near && ray.distanceToPoint(o.mesh.position) < radius + along * 0.06) { near = along; target = o; }
  }
  return { target, near };
}
function shoot(e) {
  e?.preventDefault?.();
  if (state === 'duel') return duelShot();
  if (state !== 'play' || cooldown > 0) return;
  if (reload > 0) return;
  ammo--; cooldown = 0.17;
  if (ammo === 0) { reload = 1.1; sound.reload(); }
  blaster.userData.kick = 1;
  sound.shot();
  const { target, near } = targetInSight();
  tracer(ray.at(target ? near : 6, V()));
  if (target) {
    flashCross();
    if (bolts.includes(target)) {
      burst(target.mesh.position, build.boltMat, 6);
      remove(bolts, target);
      score += 5;
      sound.pop();
    } else {
      target.hp--; target.flash = 0.12;
      if (target.hp <= 0) {
        burst(target.mesh.position, build.shell, 8);
        burst(target.mesh.position, build.redMat, 7);
        remove(drones, target);
        score += 10 * wave;
        sound.boom();
      } else sound.hit();
    }
  }
  drawHud();
}

function remove(list, o) {
  scene.remove(o.mesh);
  if (o.shadow) scene.remove(o.shadow);
  list.splice(list.indexOf(o), 1);
}

let crossTimer;
function flashCross() {
  $('cross').classList.add('hit');
  clearTimeout(crossTimer);
  crossTimer = setTimeout(() => $('cross').classList.remove('hit'), 120);
}

function tracer(end) {
  const start = V(0, 0.03, -0.35).applyMatrix4(blaster.matrixWorld);
  const mesh = new THREE.Mesh(build.tracerGeo, build.tracerMat);
  mesh.position.copy(start).lerp(end, 0.5);
  mesh.lookAt(end);
  mesh.scale.z = start.distanceTo(end);
  scene.add(mesh);
  fx.push({ mesh, life: 0.07 });
}

function burst(pos, mat, n) {
  for (let i = 0; i < n; i++) {
    const mesh = new THREE.Mesh(build.shardGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(rand(0.5, 1.4));
    scene.add(mesh);
    fx.push({ mesh, life: rand(0.5, 0.9), vel: V(rand(-2, 2), rand(-0.5, 2.6), rand(-2, 2)) });
  }
}

function hurt() {
  hp--;
  sound.hurt();
  try { navigator.vibrate?.(120); } catch {}
  $('hurt').animate([{ opacity: 1 }, { opacity: 0 }], { duration: calm ? 250 : 500 });
  drawHud();
  if (hp > 0) return;
  const record = score > best;
  if (record) { best = score; try { localStorage.setItem('drones-best', best); } catch {} }
  panel('over', 'Дрони перемогли', `Очки: ${score}, хвиля ${wave}.\n${record ? 'Це новий рекорд.' : 'Рекорд: ' + best + '.'}`, 'Ще раз');
}

function step(dt) {
  cooldown -= dt;
  if (reload > 0 && (reload -= dt) <= 0) { ammo = MAG; drawHud(); }
  if (waveWait > 0) waveWait -= dt;
  else if (toSpawn > 0) {
    if ((spawnWait -= dt) <= 0) { spawn(); toSpawn--; spawnWait = Math.max(2.4 - wave * 0.2, 0.9); }
  } else if (!drones.length && !portals.length) startWave(wave + 1);

  for (const p of [...portals]) {
    p.t += dt;
    p.mesh.scale.setScalar(Math.max(0.001, p.t < 0.6 ? p.t / 0.6 : p.t > 1.9 ? 1 - (p.t - 1.9) / 0.4 : 1));
    if (!p.spawned && p.t > 0.7) { p.spawned = true; addDrone(p); }
    if (p.t > 2.3) remove(portals, p);
  }

  const head = camera.position;
  for (const d of drones) {
    if ((d.move -= dt) <= 0) { d.goal = hoverPoint(d.angle); d.move = rand(4, 6); }
    // Перед пострілом дрон зависає: це найкращий момент, щоб його збити.
    const speed = d.charge > 0 ? 0 : Math.min(0.4 + wave * 0.06, 0.9);
    const way = d.goal.clone().sub(d.mesh.position);
    d.mesh.position.add(way.clampLength(0, Math.min(speed, way.length() * 1.5) * dt));
    d.mesh.position.y += Math.sin(time * 3 + d.phase) * 0.12 * dt;
    d.mesh.lookAt(head);
    d.shadow.position.set(d.mesh.position.x, FLOOR + 0.01, d.mesh.position.z);
    d.flash -= dt;
    if (d.charge > 0) {
      if ((d.charge -= dt) <= 0) { fireBolt(d, head); d.attack = rand(2.2, 4); }
    } else if ((d.attack -= dt) <= 0) {
      if (drones.filter(o => o.charge > 0).length < 1 + (wave > 3)) { d.charge = 0.9; sound.charge(); }
      else d.attack = 0.5;
    }
    d.mesh.userData.pose(time + d.phase, d.charge > 0 ? 1 - d.charge / 0.9 : 0, d.flash > 0);
  }

  for (const b of [...bolts]) {
    b.mesh.position.addScaledVector(b.vel, dt);
    b.mesh.rotation.x += dt * 6; b.mesh.rotation.y += dt * 8;
    b.life -= dt;
    if (b.mesh.position.distanceTo(head) < 0.32) {
      remove(bolts, b);
      hurt();
      if (state !== 'play') return;
    } else if (b.life <= 0) remove(bolts, b);
  }
}

function fireBolt(d, head) {
  const mesh = new THREE.Mesh(build.boltGeo, build.boltMat);
  mesh.position.copy(d.mesh.position);
  scene.add(mesh);
  const vel = head.clone().sub(mesh.position).setLength(Math.min(1.5 + wave * 0.12, 3));
  bolts.push({ mesh, vel, life: 4 });
  sound.bolt();
}

// ---------- тест хіта ----------
let pose = null, lastDetect = 0;
function duelFrame(now) {
  if (now - lastDetect < 90 || video.readyState < 2) return;
  lastDetect = now;
  pose = detect(video, now);
  drawPose($('pose'), video, pose);
  $('cross').classList.toggle('lock', !!zoneAt(pose));
  $('wave').textContent = pose.points ? `Людину видно, ${Math.round(pose.ms)} мс` : 'Людини не видно';
}
function duelShot() {
  if (video.readyState < 2) return;
  sound.shot();
  pose = detect(video, performance.now());
  const zone = zoneAt(pose);
  stats.shots++;
  if (zone) { stats.hits++; flashCross(); zone === 'Голова' ? sound.boom() : sound.hit(); }
  $('score').textContent = `${stats.hits}/${stats.shots}`;
  say(zone || 'Мимо', 0.9);
}

// ---------- інтерфейс ----------
let sayLeft = 0;
function say(text, seconds) { $('msg').textContent = text; sayLeft = seconds; }
const pips = (n, max) => Array.from({ length: max }, (_, i) => `<i class="${i < n ? '' : 'off'}"></i>`).join('');
function drawHud() {
  $('score').textContent = score;
  $('wave').textContent = 'Хвиля ' + wave;
  $('hp').innerHTML = pips(hp, MAX_HP);
  $('ammo').innerHTML = pips(ammo, MAG);
}

function arrows() {
  const box = $('arrows'), list = state === 'play' ? [...drones, ...bolts] : [];
  while (box.children.length < list.length) box.append(document.createElement('i'));
  while (box.children.length > list.length) box.lastChild.remove();
  list.forEach((o, i) => {
    const el = box.children[i], v = o.mesh.position.clone().applyMatrix4(camera.matrixWorldInverse);
    const ndc = v.clone().applyMatrix4(camera.projectionMatrix);
    const seen = v.z < 0 && Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1;
    el.hidden = seen;
    el.style.display = seen ? 'none' : '';
    el.className = bolts.includes(o) ? 'bolt' : '';
    const a = Math.atan2(-v.y, v.x);
    el.style.transform = `translate(${innerWidth / 2 + Math.cos(a) * (innerWidth / 2 - 30)}px,${innerHeight / 2 + Math.sin(a) * innerHeight * 0.32}px) rotate(${a}rad)`;
  });
}

function panel(s, title, text, button) {
  $('ptitle').textContent = title; $('ptext').textContent = text; $('again').textContent = button;
  setState(s);
  $('again').focus({ preventScroll: true });
}
function pause() {
  if (state !== 'play' && state !== 'duel') return;
  resume = state;
  panel('pause', 'Пауза', resume === 'play' ? 'Перевір, що поруч немає меблів і людей.' : 'Наведи приціл на людину й тисни вогонь.', 'Продовжити');
}
$('pause').addEventListener('click', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
$('again').addEventListener('click', () => {
  if (state === 'over') newGame();
  else { look.zero = null; setState(resume); }
});
$('exit').addEventListener('click', toMenu);
function toMenu() {
  clearWorld();
  stopCamera();
  camera.position.set(0, 0, 0);
  $('cross').classList.remove('lock');
  setState('menu');
}

const note = text => { $('note').textContent = text; };
// В артефакті claude.ai рух треба окремо дозволити, на звичайному хостингу perms немає.
let perms = null;
window.claude?.use?.('permissions').then(p => { perms = p; }, () => {});
async function askMotion() {
  // iOS показує запит лише з самого натискання, тому це йде першим.
  try { await window.DeviceOrientationEvent?.requestPermission?.(); } catch {}
  if (!perms || !matchMedia('(pointer: coarse)').matches) return;
  await new Promise(done => setTimeout(done, 700));
  if (look.gyro) return;
  try { sessionStorage.setItem('asked', 1); await perms.request(['motion']); } catch {}
}
try {
  // Після дозволу claude.ai перезавантажує сторінку, тож кнопку треба натиснути вдруге.
  if (sessionStorage.getItem('asked')) note('Якщо щойно дав дозвіл, тисни кнопку ще раз.');
  sessionStorage.removeItem('asked');
} catch {}
const buttons = [$('solo'), $('nocam'), $('duel')];
async function launch(run) {
  buttons.forEach(b => { b.disabled = true; });
  note('');
  unlockAudio();
  try { await run(); } finally { buttons.forEach(b => { b.disabled = false; }); }
}
const NO_CAM = 'Камера тут недоступна. Відкрий лінк у Safari або Chrome на телефоні й дозволь камеру.';

$('solo').addEventListener('click', () => launch(async () => {
  await askMotion();
  try { await startCamera(); } catch (e) { console.warn(e); return note(NO_CAM + ' Або грай без неї.'); }
  newGame();
}));
$('nocam').addEventListener('click', () => launch(async () => { await askMotion(); newGame(); }));
$('duel').addEventListener('click', () => launch(async () => {
  try { await startCamera(); } catch (e) { console.warn(e); return note(NO_CAM); }
  try { await loadPose(p => note(`Вантажу детектор: ${Math.round(p * 100)}%`)); } catch (e) {
    console.error(e); stopCamera(); return note('Детектор не завантажився. Перевір мережу й спробуй ще раз.');
  }
  note('');
  stats = { shots: 0, hits: 0 };
  $('score').textContent = '0/0';
  setState('duel');
  say('Наведи на людину', 2);
}));

// ---------- цикл ----------
let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (state === 'menu') {
    time += dt;
    camera.quaternion.identity();
    posterDrone.position.y = calm ? 0 : Math.sin(time * 1.6) * 0.12;
    posterDrone.rotation.set(0.08, calm ? -0.3 : Math.sin(time * 0.7) * 0.45, 0);
    posterDrone.userData.pose(time, 0, false);
  } else if (state === 'play') {
    time += dt;
    aim(dt); dodge(dt); step(dt);
    blaster.userData.pose(dt);
    $('cross').classList.toggle('lock', !!targetInSight().target);
  } else if (state === 'duel') duelFrame(now);
  if (sayLeft > 0 && (sayLeft -= dt) <= 0) $('msg').textContent = '';
  build.time.value = calm ? 0 : time;
  camera.updateMatrixWorld();
  arrows();
  renderer.render(scene, camera);
});

setState('menu');
if (location.hash === '#debug') window.debug = { look, camera, get drones() { return drones; }, get bolts() { return bolts; }, get s() { return { state, score, hp, ammo, wave }; } };
