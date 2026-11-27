import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Track } from './track.js';
import { createCar, rollWheels, disposeCar, CAR_SHAPES } from './cars.js';
import { buildBrowserRoster, readSelectedCar, saveSelectedCar, saveBestLap } from './roster.js';

const $ = (id) => document.getElementById(id);
const ui = {
  loading: $('loading'), garage: $('garage'), race: $('race'),
  grid: $('carGrid'), search: $('search'),
  detailNumber: $('detailNumber'), detailSeries: $('detailSeries'), detailName: $('detailName'),
  detailBody: $('detailBody'), detailBest: $('detailBest'), stats: $('stats'),
  startBtn: $('startBtn'), resumeBtn: $('resumeBtn'), againBtn: $('againBtn'), toGarageBtn: $('toGarageBtn'),
  lap: $('hudLap'), time: $('hudTime'), best: $('hudBest'), pos: $('hudPos'),
  speedValue: $('hudSpeedValue'), speedBar: $('speedBar'), boostBar: $('boostBar'), carTag: $('hudName'),
  message: $('message'), countIn: $('countIn'), pause: $('pause'), results: $('results'),
  resultTime: $('resultTime'), resultBest: $('resultBest'), resultPos: $('resultPos'),
  minimap: $('minimap')
};

const LAPS = 3;
const keys = Object.create(null);
let bridge = null;
let cars = [];
let selectedId = 0;
let state = 'loading';
let renderer, scene, camera, track, playerCar, platform, ground, showroom;
let player, rivals = [], raceTime = 0, lapStart = 0, countdown = 3, lastCount = 4;
let messageTimer = 0, cameraShake = 0;
let mouse = { down: false, x: 0, y: 0, azimuth: 0, elevation: .62 };
let garageDistance = 78;
let audio = null, engine = null, engineGain = null, muted = false;
let minimapPath = [];
let lastFrame = performance.now();

/* ---------------- Native bridge ---------------- */

// QWebChannel always wraps C++ method calls in a Promise, so tr() would print
// "[object Promise]". Fetch the whole catalog once with a callback instead.
const dictionary = Object.create(null);
const RUNTIME_TEXT = [
  'TOP SPEED', 'ACCEL', 'GRIP', 'HANDLING', 'GO!', 'BOOST!', 'AIR!',
  'LAP COMPLETE', 'SOUND OFF', 'SOUND ON'
];

function T(text) {
  return dictionary[text] || text;
}

function loadTranslations() {
  if (!bridge?.translateMany) { applyTranslations(); return; }
  const sources = new Set(RUNTIME_TEXT);
  for (const node of document.querySelectorAll('[data-i18n], [data-i18n-placeholder]'))
    sources.add(node.dataset.i18n || node.dataset.i18nPlaceholder);
  const keys = [...sources];
  bridge.translateMany(keys, (values) => {
    keys.forEach((key, index) => { dictionary[key] = values[index]; });
    applyTranslations();
  });
}

function applyTranslations() {
  for (const node of document.querySelectorAll('[data-i18n]'))
    node.textContent = T(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-i18n-placeholder]'))
    node.placeholder = T(node.dataset.i18nPlaceholder);
  if (playerCar) ui.carTag.textContent = cars[selectedId]?.name.toUpperCase() || '';
}

function setAccent(accent) {
  if (accent)
    document.documentElement.style.setProperty('--accent', accent);
}

function initBridge() {
  return new Promise((resolve) => {
    if (!window.qt?.webChannelTransport) { resolve(false); return; }
    new QWebChannel(window.qt.webChannelTransport, (channel) => {
      bridge = channel.objects.bridge;
      if (bridge) {
        setAccent(bridge.accent);
        bridge.changed.connect(() => {
          setAccent(bridge.accent);
          loadTranslations();
        });
        loadTranslations();
      }
      resolve(true);
    });
  });
}

/* ---------------- Audio ---------------- */

function initAudio() {
  if (audio) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engine = audio.createOscillator();
    engine.type = 'sawtooth';
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 650;
    engineGain = audio.createGain();
    engineGain.gain.value = 0;
    engine.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(audio.destination);
    engine.start();
  } catch { audio = null; }
}

function beep(freq, duration = .12, type = 'square', volume = .05) {
  if (!audio || muted) return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, audio.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(freq * 1.5, audio.currentTime + duration);
  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + duration);
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + duration);
}

/* ---------------- Scene ---------------- */

function checkerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1c3524';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#24432e';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillRect(64, 64, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(70, 70);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// The opening screen is a full 50-car showroom. Instanced geometry keeps it
// cheap even on software rendering, while the selected car gets a larger
// instance and a glowing ring. The race still uses the detailed car generator.
function showroomSlot(id) {
  const column = id % 10;
  const row = Math.floor(id / 10);
  const baseRotation = -Math.PI / 5 + ((id % 3) - 1) * .12;
  return { x: (column - 4.5) * 6.4, z: (row - 2) * 7.6, baseRotation, rotation: baseRotation };
}

function writeShowroomCar(id, scale = 1, lift = 0) {
  if (!showroom || !showroom.cars[id]) return;
  const slot = showroom.cars[id];
  const shape = CAR_SHAPES[slot.spec.body] || CAR_SHAPES.supercar;
  const L = shape.length, W = shape.width, lowerH = shape.lower;
  const bodyTop = shape.ride + lowerH;
  const world = new THREE.Matrix4().compose(
    new THREE.Vector3(slot.x, lift, slot.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), slot.rotation),
    new THREE.Vector3(scale, scale, scale)
  );
  const noRotation = new THREE.Quaternion();
  const put = (mesh, index, px, py, pz, sx, sy, sz) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz), noRotation, new THREE.Vector3(sx, sy, sz));
    mesh.setMatrixAt(index, world.clone().multiply(local));
  };

  put(showroom.bodies, id, 0, shape.ride + lowerH / 2, 0, L, lowerH, W);
  put(showroom.cabins, id, shape.cabinX, bodyTop + shape.cabin / 2, 0,
    L * .42, shape.cabin, W * .8);
  put(showroom.stripes, id, shape.cabinX, bodyTop + shape.cabin + .02, 0,
    L * .36, .025, W * .14);
  const wingY = shape.wing === 'tall' ? bodyTop + shape.cabin * .95 : bodyTop + .32;
  const wingSize = shape.wing === 'none' ? 0 : 1;
  put(showroom.wings, id, -L * .43, wingY, 0,
    .38 * wingSize, .07 * wingSize, W * .9 * wingSize);

  const wheelBase = L * .33, wheelTrack = W / 2 + .08;
  let wheelIndex = id * 4;
  for (const x of [wheelBase, -wheelBase])
    for (const z of [wheelTrack, -wheelTrack])
      put(showroom.wheels, wheelIndex++, x, shape.wheel, z,
        shape.wheel * 2, shape.wheel * 2, .3);

  for (const mesh of [showroom.bodies, showroom.cabins, showroom.stripes,
    showroom.wings, showroom.wheels])
    mesh.instanceMatrix.needsUpdate = true;
}

function buildShowroom() {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(76, .5, 48),
    new THREE.MeshPhysicalMaterial({ color: 0x1a232b, roughness: .55, metalness: .25, clearcoat: .5 })
  );
  floor.position.y = -.25;
  floor.receiveShadow = true;
  group.add(floor);

  const trimMaterial = new THREE.MeshBasicMaterial({ color: 0xff6a13 });
  for (const [w, d, x, z] of [
    [76.4, .18, 0, 24], [76.4, .18, 0, -24],
    [.18, 48.4, 38, 0], [.18, 48.4, -38, 0]
  ]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, .08, d), trimMaterial);
    strip.position.set(x, .02, z);
    group.add(strip);
  }

  const bodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: .55, roughness: .22, clearcoat: 1 }),
    cars.length);
  const cabins = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: .5, roughness: .2, clearcoat: 1 }),
    cars.length);
  const stripes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: .35, roughness: .25, clearcoat: 1 }),
    cars.length);
  const wings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .7, roughness: .3 }),
    cars.length);
  const wheelGeometry = new THREE.CylinderGeometry(1, 1, 1, 12);
  wheelGeometry.rotateX(Math.PI / 2);
  const wheels = new THREE.InstancedMesh(
    wheelGeometry,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 }),
    cars.length * 4);

  showroom = { group, floor, bodies, cabins, stripes, wings, wheels, ring: null, cars: [] };
  const wheelColor = new THREE.Color(0x12161a);
  cars.forEach((spec, id) => {
    const slot = showroomSlot(id);
    slot.spec = spec;
    showroom.cars.push(slot);
    bodies.setColorAt(id, new THREE.Color(spec.color));
    cabins.setColorAt(id, new THREE.Color(spec.color).multiplyScalar(.9));
    stripes.setColorAt(id, new THREE.Color(spec.accent));
    wings.setColorAt(id, new THREE.Color(spec.accent));
    for (let i = 0; i < 4; i++) wheels.setColorAt(id * 4 + i, wheelColor);
  });
  for (const mesh of [bodies, cabins, stripes, wings, wheels])
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(bodies, cabins, stripes, wings, wheels);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.7, .09, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: .75 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = .07;
  group.add(ring);
  showroom.ring = ring;

  scene.add(group);
  updateShowroomSelection();
}

function updateShowroomSelection() {
  if (!showroom) return;
  showroom.cars.forEach((slot, id) => {
    const active = id === selectedId;
    slot.rotation = slot.baseRotation;
    writeShowroomCar(id, active ? 1.14 : 1, active ? .08 : 0);
  });
  const slot = showroom.cars[selectedId];
  if (slot && showroom.ring) {
    showroom.ring.position.x = slot.x;
    showroom.ring.position.z = slot.z;
  }
}

function updateShowroom(dt) {
  if (!showroom || state !== 'garage') return;
  const slot = showroom.cars[selectedId];
  if (slot) {
    slot.rotation += dt * .35;
    writeShowroomCar(selectedId, 1.14, .08);
  }
  showroom.ring.rotation.z += dt * .7;
  showroom.ring.material.opacity = .55 + Math.sin(performance.now() * .004) * .2;
}

function setupScene() {
  const canvas = $('scene');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d141a);
  scene.fog = new THREE.FogExp2(0x0d141a, .0028);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  pmrem.dispose();

  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, .1, 700);

  scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x24352a, 2.1));
  const sun = new THREE.DirectionalLight(0xfff0d2, 3.4);
  sun.position.set(-70, 110, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -180;
  sun.shadow.camera.right = 180;
  sun.shadow.camera.top = 180;
  sun.shadow.camera.bottom = -180;
  sun.shadow.camera.far = 400;
  sun.shadow.bias = -.0004;
  scene.add(sun);

  // Studio lights follow the garage turntable so the selected car always
  // reads clearly against the dark room, even on software rendering.
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(6, 9, 8);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x8fd6ef, 1.5);
  fill.position.set(-8, 5, -6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffb169, 1.8);
  rim.position.set(2, 6, -10);
  scene.add(rim);
  const spot = new THREE.PointLight(0xffffff, 90, 28);
  spot.position.set(0, 7, 3);
  scene.add(spot);

  ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: .95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.75;
  ground.receiveShadow = true;
  scene.add(ground);

  platform = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(7.5, 7.9, .5, 48),
    new THREE.MeshPhysicalMaterial({ color: 0x20272e, roughness: .35, metalness: .45, clearcoat: .6 })
  );
  disc.position.y = -.25;
  disc.receiveShadow = true;
  platform.add(disc);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(7.1, .12, 10, 64),
    new THREE.MeshBasicMaterial({ color: 0xff6a13 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = .03;
  platform.add(ring);
  scene.add(platform);
  buildShowroom();

  track = new Track(scene);
  minimapPath = track.minimap();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function buildPlayer() {
  if (playerCar) {
    scene.remove(playerCar.group);
    disposeCar(playerCar);
  }
  playerCar = createCar(cars[selectedId]);
  scene.add(playerCar.group);
  ui.carTag.textContent = cars[selectedId].name.toUpperCase();
}

function buildRivals() {
  for (const rival of rivals) {
    scene.remove(rival.car.group);
    disposeCar(rival.car);
  }
  rivals = [];
  const available = cars.map((_, i) => i).filter((i) => i !== selectedId);
  for (let i = 0; i < 7; i++) {
    const id = available[(selectedId * 3 + i * 9) % available.length];
    const spec = cars[id];
    const car = createCar(spec);
    car.group.visible = false;
    scene.add(car.group);
    rivals.push({ car, spec, s: -8 * (i + 1), speed: 0, lap: 1, lateral: ((i % 3) - 1) * 2.6, phase: i * 1.7 });
  }
}

/* ---------------- Garage ---------------- */

function clock(seconds) {
  const value = Math.max(0, seconds || 0);
  const minutes = Math.floor(value / 60);
  const secs = Math.floor(value % 60);
  const cs = Math.floor((value * 100) % 100);
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatTime(seconds) {
  return seconds > 0 ? clock(seconds) : '--:--.--';
}

function renderStats(spec) {
  const rows = [
    [T('TOP SPEED'), spec.speed],
    [T('ACCEL'), spec.accel],
    [T('GRIP'), spec.grip],
    [T('HANDLING'), spec.handling]
  ];
  ui.stats.innerHTML = rows.map(([label, value]) => `
    <div class="stat-row"><span>${label}</span><div class="stat-track"><div class="stat-fill" style="width:${value}%"></div></div><b>${value}</b></div>
  `).join('');
}

function renderGrid() {
  const query = ui.search.value.trim().toLowerCase();
  ui.grid.innerHTML = '';
  for (const car of cars) {
    if (query && !`${car.name} ${car.series} ${car.body}`.toLowerCase().includes(query))
      continue;
    const button = document.createElement('button');
    button.className = 'car-chip' + (car.id === selectedId ? ' selected' : '');
    button.innerHTML = `
      <span class="num">${String(car.number).padStart(2, '0')}</span>
      <span class="name">${car.name}</span>
      <span class="series">${car.series}</span>
      <span class="swatch" style="background:${car.color}"></span>`;
    button.addEventListener('click', () => { initAudio(); selectCar(car.id); });
    ui.grid.appendChild(button);
  }
}

function selectCar(id) {
  if (!cars[id] || id === selectedId) return;
  selectedId = id;
  if (bridge) bridge.selectCar(id); else saveSelectedCar(id);
  buildPlayer();
  buildRivals();
  updateShowroomSelection();
  renderGrid();
  updateDetail();
  beep(520 + (id % 5) * 60, .07, 'triangle', .035);
}

function updateDetail() {
  const spec = cars[selectedId];
  ui.detailNumber.textContent = String(spec.number).padStart(2, '0');
  ui.detailSeries.textContent = spec.series.toUpperCase();
  ui.detailName.textContent = spec.name;
  ui.detailBody.textContent = spec.body;
  ui.detailBest.textContent = formatTime(spec.best);
  renderStats(spec);
}

function enterGarage() {
  state = 'garage';
  ui.loading.classList.add('hidden');
  ui.garage.classList.remove('hidden');
  ui.race.classList.add('hidden');
  ui.pause.classList.add('hidden');
  ui.results.classList.add('hidden');
  track.group.visible = false;
  showroom.group.visible = true;
  platform.visible = false;
  ground.visible = true;
  playerCar.group.visible = false;
  playerCar.flames.visible = false;
  for (const rival of rivals) rival.car.group.visible = false;
  if (engineGain) engineGain.gain.value = 0;
  updateShowroomSelection();
  renderGrid();
  updateDetail();
}

/* ---------------- Race ---------------- */

function placeRivals() {
  rivals.forEach((rival, i) => {
    rival.s = -8 * (i + 1);
    rival.speed = 20;
    rival.lap = 1;
    rival.lateral = ((i % 3) - 1) * 2.6;
    rival.car.flames.visible = false;
    track.place(rival.s, rival.lateral, rival.car.shape.ride + .04, rival.car.group);
  });
}

function resetRace() {
  player = {
    s: 0, previousS: 0, lateral: 0, latVel: 0, speed: 0, yaw: 0,
    lap: 1, boost: 100, padBoost: 0, air: 0, distance: 0
  };
  raceTime = 0;
  lapStart = 0;
  countdown = 3.2;
  lastCount = 4;
  cameraShake = 0;
  playerCar.flames.visible = false;
  placeRivals();
  ui.pause.classList.add('hidden');
  ui.results.classList.add('hidden');
  ui.lap.textContent = `1/${LAPS}`;
  ui.time.textContent = clock(0);
  ui.best.textContent = formatTime(cars[selectedId].best);
  ui.speedValue.textContent = '0';
  ui.speedBar.style.width = '0%';
  ui.boostBar.style.width = '100%';
  ui.pos.textContent = `1/${rivals.length + 1}`;
  ui.message.style.opacity = '0';
  messageTimer = 0;
  state = 'countdown';
}

function startRace() {
  initAudio();
  for (const code of Object.keys(keys)) keys[code] = false;
  if (!rivals.length) buildRivals();
  ui.garage.classList.add('hidden');
  ui.race.classList.remove('hidden');
  track.group.visible = true;
  showroom.group.visible = false;
  platform.visible = false;
  playerCar.group.scale.setScalar(1);
  playerCar.group.visible = true;
  for (const rival of rivals) rival.car.group.visible = true;
  camera.fov = 55;
  camera.updateProjectionMatrix();
  resetRace();
}

function showMessage(text, seconds = 1) {
  ui.message.textContent = text;
  ui.message.style.opacity = '1';
  messageTimer = seconds;
}

function showCount(text) {
  ui.countIn.textContent = text;
  ui.countIn.classList.add('show');
  clearTimeout(showCount.timer);
  showCount.timer = setTimeout(() => ui.countIn.classList.remove('show'), 620);
}

function updateCountdown(dt) {
  countdown -= dt;
  const n = Math.ceil(countdown);
  if (n !== lastCount) {
    lastCount = n;
    if (n > 0) { showCount(String(n)); beep(440, .12); }
  }
  if (countdown <= 0) {
    state = 'racing';
    showCount(T('GO!'));
    showMessage(T('GO!'), .9);
    beep(760, .3, 'sawtooth', .09);
  }
}

function finishRace() {
  state = 'results';
  playerCar.flames.visible = false;
  cameraShake = 0;
  const position = racePosition();
  ui.resultTime.textContent = clock(raceTime);
  ui.resultBest.textContent = formatTime(cars[selectedId].best);
  ui.resultPos.textContent = `${position}/${rivals.length + 1}`;
  ui.results.classList.remove('hidden');
  if (engineGain) engineGain.gain.value = 0;
  beep(1040, .35, 'square', .08);
}

function raceProgress(racer) {
  return (racer.lap - 1) * track.length + racer.s;
}

function racePosition() {
  const sorted = [{ progress: raceProgress(player), player: true },
    ...rivals.map((rival) => ({ progress: raceProgress(rival), player: false }))]
    .sort((a, b) => b.progress - a.progress);
  return sorted.findIndex((entry) => entry.player) + 1;
}

function applyPad(pad) {
  if (pad.type === 'boost') {
    player.padBoost = 1.6;
    player.boost = Math.min(100, player.boost + 25);
    showMessage(T('BOOST!'), .7);
    beep(880, .18, 'sawtooth', .06);
  } else {
    player.air = .85;
    cameraShake = 4;
    showMessage(T('AIR!'), .8);
    beep(520, .22, 'triangle', .07);
  }
}

function updateRace(dt) {
  raceTime += dt;
  const spec = cars[selectedId];
  const gas = !!(keys.ArrowUp || keys.KeyW);
  const brake = !!(keys.ArrowDown || keys.KeyS);
  const steer = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0);
  const handbrake = !!keys.Space;
  const manualBoost = !!(keys.ShiftLeft || keys.ShiftRight) && player.boost > 1 && gas;
  const boosting = manualBoost || player.padBoost > 0;
  playerCar.flames.visible = boosting;

  const frameBefore = track.frameAt(player.s);
  const frameAfter = track.frameAt(player.s + 9);
  const turn = 1 - Math.max(-1, Math.min(1, frameBefore.tangent.dot(frameAfter.tangent)));
  const offTrack = Math.abs(player.lateral) > track.width / 2 - .6;
  const gripFactor = .72 + spec.grip / 220;

  let maxSpeed = 30 + spec.speed * .52;
  if (boosting) maxSpeed += 20;
  if (offTrack) maxSpeed *= .52;
  maxSpeed *= 1 - Math.min(.34, turn * 5.5 * (1.25 - gripFactor));

  let accel = 6 + spec.accel * .16;
  if (boosting) accel += 19;
  if (!gas && !boosting) accel = 0;
  if (offTrack) accel *= .5;

  player.speed += accel * dt;
  if (brake) player.speed -= 28 * dt;
  player.speed -= (.0055 * player.speed * player.speed + (offTrack ? 4 : .5)) * dt;
  player.speed = Math.max(0, Math.min(maxSpeed, player.speed));

  const steerPower = (3.2 + player.speed * .06) * (handbrake ? 1.4 : 1) * (player.air > 0 ? .35 : 1);
  const targetLatVel = steer * steerPower;
  player.latVel += (targetLatVel - player.latVel) * Math.min(1, dt * 7);
  player.lateral += player.latVel * dt;
  if (offTrack) player.speed *= Math.max(0, 1 - dt * .7);
  player.lateral = Math.max(-track.width / 2 - 2.2, Math.min(track.width / 2 + 2.2, player.lateral));
  player.yaw += (-player.latVel * .055 - steer * .06 - player.yaw) * Math.min(1, dt * 8);

  if (manualBoost) player.boost = Math.max(0, player.boost - 30 * dt);
  else if (!offTrack) player.boost = Math.min(100, player.boost + 5 * dt);
  player.padBoost = Math.max(0, player.padBoost - dt);

  player.previousS = player.s;
  player.s += player.speed * dt;
  if (player.s >= track.length) {
    player.s -= track.length;
    const lapTime = raceTime - lapStart;
    lapStart = raceTime;
    if (bridge) bridge.setBestLap(selectedId, lapTime); else saveBestLap(selectedId, lapTime);
    spec.best = spec.best > 0 ? Math.min(spec.best, lapTime) : lapTime;
    player.lap++;
    ui.lap.textContent = `${Math.min(player.lap, LAPS)}/${LAPS}`;
    if (player.lap > LAPS) { finishRace(); return; }
    showMessage(T('LAP COMPLETE'), 1.2);
    beep(760, .2, 'square', .06);
  }

  const pad = track.padNear(player.s, player.previousS);
  if (pad) applyPad(pad);
  let height = playerCar.shape.ride + .04;
  if (player.air > 0) {
    player.air = Math.max(0, player.air - dt);
    height += Math.sin((1 - player.air / .85) * Math.PI) * 3.4;
    if (player.air === 0) { cameraShake = 5; beep(180, .12, 'triangle', .05); }
  }

  track.place(player.s, player.lateral, height, playerCar.group);
  playerCar.group.rotateY(player.yaw);
  const distance = player.speed * dt;
  player.distance += distance;
  rollWheels(playerCar, distance, steer, dt);

  // Rivals follow the same ribbon with a little rubber-banding.
  for (const rival of rivals) {
    const difference = raceProgress(player) - raceProgress(rival);
    const target = (38 + rival.spec.speed * .38) + (difference > 25 ? 9 : 0) - (difference < -25 ? 6 : 0);
    rival.speed += (target - rival.speed) * Math.min(1, dt * .9);
    rival.s += rival.speed * dt;
    if (rival.s >= track.length) { rival.s -= track.length; rival.lap++; }
    rival.lateral += Math.sin(raceTime * .35 + rival.phase) * dt * 1.4;
    rival.lateral = Math.max(-3.6, Math.min(3.6, rival.lateral));
    const separation = Math.abs(rival.s - player.s);
    const wrapped = Math.min(separation, track.length - separation);
    if (wrapped < 4.2 && Math.abs(rival.lateral - player.lateral) < 1.9) {
      rival.lateral += (rival.lateral >= player.lateral ? 1 : -1) * dt * 5;
      player.speed = Math.max(0, player.speed - dt * 4);
      cameraShake = Math.max(cameraShake, 1.4);
    }
    track.place(rival.s, rival.lateral, rival.car.shape.ride + .04, rival.car.group);
    rollWheels(rival.car, rival.speed * dt, 0, dt);
  }

  updateCamera(dt, frameBefore);
  updateHUD();
  updateAudio(spec);
}

function updateCamera(dt, frame) {
  const carPosition = playerCar.group.position;
  const desired = carPosition.clone()
    .addScaledVector(frame.tangent, -11.5 - player.speed * .045)
    .addScaledVector(frame.up, 4.6 + player.air * 1.4);
  const look = carPosition.clone().addScaledVector(frame.tangent, 9).addScaledVector(frame.up, 1.1);
  const k = 1 - Math.exp(-5.5 * dt);
  camera.position.lerp(desired, k);

  // Matrix4.lookAt gives a camera-facing rotation (-Z towards the target);
  // an Object3D.lookAt would face +Z and point the camera away from the car.
  const facing = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(camera.position, look, frame.up));
  camera.quaternion.slerp(facing, 1 - Math.exp(-7 * dt));

  if (cameraShake > 0 && dt > .001) {
    camera.position.x += (Math.random() - .5) * cameraShake * .08;
    camera.position.y += (Math.random() - .5) * cameraShake * .08;
    cameraShake = Math.max(0, cameraShake - dt * 14);
  }
  const targetFov = 55 + Math.min(11, player.speed * .11) + (player.padBoost > 0 ? 5 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
}

function updateHUD() {
  ui.time.textContent = clock(raceTime - lapStart);
  ui.best.textContent = formatTime(cars[selectedId].best);
  ui.speedValue.textContent = Math.round(player.speed * 3.6);
  const maxSpeed = 30 + cars[selectedId].speed * .52 + 20;
  ui.speedBar.style.width = `${Math.min(100, player.speed / maxSpeed * 100)}%`;
  ui.boostBar.style.width = `${player.boost}%`;
  ui.pos.textContent = `${racePosition()}/${rivals.length + 1}`;
}

function updateAudio(spec) {
  if (!engineGain) return;
  engineGain.gain.value = muted ? 0 : .012 + Math.min(player.speed / 70, 1) * .035;
  engine.frequency.setTargetAtTime(55 + player.speed * 2.3 + (player.padBoost > 0 ? 60 : 0),
    audio.currentTime, .05);
  void spec;
}

/* ---------------- Minimap ---------------- */

function drawMinimap() {
  const ctx = ui.minimap.getContext('2d');
  const w = ui.minimap.width, h = ui.minimap.height;
  ctx.clearRect(0, 0, w, h);
  if (!minimapPath.length || !player) return;
  const minX = Math.min(...minimapPath.map((p) => p.x));
  const maxX = Math.max(...minimapPath.map((p) => p.x));
  const minZ = Math.min(...minimapPath.map((p) => p.z));
  const maxZ = Math.max(...minimapPath.map((p) => p.z));
  const scale = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxZ - minZ));
  const project = (x, z) => ({
    x: 12 + (x - minX) * scale,
    y: h - 12 - (z - minZ) * scale
  });

  ctx.beginPath();
  minimapPath.forEach((p, i) => {
    const q = project(p.x, p.z);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  });
  ctx.strokeStyle = 'rgba(255,106,19,.85)';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,230,180,.75)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const point = track.frameAt(player.s).point;
  const dots = [{ point, color: '#FFD60A', radius: 5 },
    ...rivals.map((rival) => ({ point: track.frameAt(rival.s).point, color: '#8fd6ef', radius: 3 }))];
  for (const dot of dots) {
    const q = project(dot.point.x, dot.point.z);
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(q.x, q.y, dot.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------------- Input ---------------- */

function selectRelative(delta) {
  let next = selectedId;
  const query = ui.search.value.trim().toLowerCase();
  for (let i = 0; i < cars.length; i++) {
    next = (next + delta + cars.length) % cars.length;
    const label = `${cars[next].name} ${cars[next].series} ${cars[next].body}`.toLowerCase();
    if (!query || label.includes(query))
      break;
  }
  selectCar(next);
  const chip = ui.grid.querySelector('.car-chip.selected');
  chip?.scrollIntoView({ block: 'nearest' });
}

window.addEventListener('keydown', (event) => {
  initAudio();
  if (event.target === ui.search) {
    if (event.code === 'Enter') { ui.search.blur(); startRace(); }
    return;
  }
  keys[event.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code))
    event.preventDefault();
  if (state === 'garage') {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') selectRelative(-1);
    if (event.code === 'ArrowRight' || event.code === 'KeyD') selectRelative(1);
    if (event.code === 'Enter') startRace();
  } else if (state === 'paused') {
    if (event.code === 'KeyP') resumeRace();
    if (event.code === 'KeyR') startRace();
    if (event.code === 'KeyG') enterGarage();
  } else if (state === 'results') {
    if (event.code === 'KeyR' || event.code === 'Enter') startRace();
    if (event.code === 'KeyG') enterGarage();
  } else {
    if (event.code === 'KeyP' && (state === 'racing' || state === 'countdown')) pauseRace();
    if (event.code === 'KeyR') startRace();
    if (event.code === 'KeyG') enterGarage();
  }
  if (event.code === 'KeyM') {
    muted = !muted;
    showMessage(muted ? T('SOUND OFF') : T('SOUND ON'), .8);
  }
});

window.addEventListener('keyup', (event) => { keys[event.code] = false; });
window.addEventListener('blur', () => {
  for (const code of Object.keys(keys)) keys[code] = false;
  if (state === 'racing') pauseRace();
});

function pauseRace() {
  state = 'paused';
  playerCar.flames.visible = false;
  cameraShake = 0;
  ui.pause.classList.remove('hidden');
  if (engineGain) engineGain.gain.value = 0;
}

function resumeRace() {
  state = player.s === 0 && raceTime === 0 ? 'countdown' : 'racing';
  ui.pause.classList.add('hidden');
}

ui.startBtn.addEventListener('click', startRace);
ui.resumeBtn.addEventListener('click', resumeRace);
ui.againBtn.addEventListener('click', startRace);
ui.toGarageBtn.addEventListener('click', enterGarage);
ui.search.addEventListener('input', renderGrid);

const canvas = $('scene');
canvas.addEventListener('pointerdown', (event) => {
  mouse.down = true;
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  initAudio();
});
window.addEventListener('pointerup', () => { mouse.down = false; });
window.addEventListener('pointermove', (event) => {
  if (!mouse.down || state !== 'garage') return;
  mouse.azimuth -= (event.clientX - mouse.x) * .006;
  mouse.elevation = Math.max(.18, Math.min(1.15,
    mouse.elevation + (event.clientY - mouse.y) * .004));
  mouse.x = event.clientX;
  mouse.y = event.clientY;
});
canvas.addEventListener('wheel', (event) => {
  if (state !== 'garage') return;
  event.preventDefault();
  garageDistance = Math.max(45, Math.min(120, garageDistance + event.deltaY * .05));
}, { passive: false });

/* ---------------- Frame loop ---------------- */

function updateGarage(dt) {
  const horizontal = Math.cos(mouse.elevation) * garageDistance;
  camera.position.set(Math.sin(mouse.azimuth) * horizontal,
    Math.sin(mouse.elevation) * garageDistance + 2,
    Math.cos(mouse.azimuth) * horizontal);
  camera.lookAt(0, 0, 0);
  if (camera.fov !== 45) { camera.fov = 45; camera.updateProjectionMatrix(); }
  updateShowroom(dt);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - lastFrame) / 1000 || 0);
  lastFrame = now;

  if (state === 'garage') updateGarage(dt);
  if (state === 'countdown') { updateCountdown(dt); updateGarageCameraDuringCountdown(dt); }
  if (state === 'racing') updateRace(dt);
  if (state === 'paused' || state === 'results') updateCamera(0.0001, track.frameAt(player.s));

  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) ui.message.style.opacity = '0';
  }
  if (state !== 'loading') drawMinimap();
  if (track.group.visible) track.update(dt);
  renderer.render(scene, camera);
}

// During the countdown the car sits on the grid while the camera settles.
function updateGarageCameraDuringCountdown(dt) {
  track.place(0, 0, playerCar.shape.ride + .04, playerCar.group);
  updateCamera(dt, track.frameAt(0));
}

/* ---------------- Boot ---------------- */

async function boot() {
  await initBridge();
  if (bridge) {
    cars = bridge.cars.map((car) => ({
      id: Number(car.id), name: car.name, series: car.series, body: car.body,
      color: car.color, accent: car.accent, number: Number(car.number),
      speed: Number(car.speed), accel: Number(car.accel), grip: Number(car.grip),
      handling: Number(car.handling), best: Number(car.best) || 0
    }));
  } else {
    // Plain browser (GitHub Pages): use the bundled roster and local records.
    cars = buildBrowserRoster();
  }
  const savedSelection = bridge ? Number(bridge.selectedCar) || 0 : readSelectedCar();
  selectedId = Math.max(0, Math.min(cars.length - 1, savedSelection));
  setupScene();
  if (cars.length !== 50) {
    ui.loading.querySelector('.loader-text').textContent = 'The native bridge did not provide 50 cars.';
    return;
  }
  applyTranslations();
  buildPlayer();
  buildRivals();
  enterGarage();
  requestAnimationFrame(frame);
}

boot();
