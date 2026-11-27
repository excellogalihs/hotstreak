import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The garage has no downloaded models: every car is assembled from die-cast
// parts. Body style changes the silhouette, paint and number make each of the
// fifty entries its own machine.

export const CAR_SHAPES = {
  supercar:  { length: 4.7, width: 2.05, lower: .58, ride: .34, cabin: .58, cabinX: -.25, wheel: .43, nose: .16, wing: 'low' },
  muscle:    { length: 4.9, width: 2.18, lower: .68, ride: .34, cabin: .62, cabinX: -.55, wheel: .44, nose: .1,  wing: 'none' },
  rally:     { length: 4.5, width: 2.12, lower: .72, ride: .52, cabin: .66, cabinX: -.15, wheel: .5,  nose: .14, wing: 'tall' },
  coupe:     { length: 4.35, width: 1.95, lower: .6,  ride: .32, cabin: .6,  cabinX: -.2,  wheel: .4,  nose: .12, wing: 'none' },
  formula:   { length: 4.9, width: 1.55, lower: .36, ride: .2,  cabin: .34, cabinX: -.1,  wheel: .42, nose: .3,  wing: 'tall', open: true },
  pickup:    { length: 5.25, width: 2.2, lower: .78, ride: .48, cabin: .72, cabinX: -1.1, wheel: .49, nose: .1,  wing: 'none', bed: true },
  vintage:   { length: 4.25, width: 1.9, lower: .72, ride: .34, cabin: .7,  cabinX: -.35, wheel: .4,  nose: .08, wing: 'none' },
  buggy:     { length: 4.05, width: 2.3, lower: .5,  ride: .62, cabin: .5,  cabinX: -.3,  wheel: .58, nose: .18, wing: 'low', open: true },
  prototype: { length: 5.05, width: 2.05, lower: .46, ride: .28, cabin: .44, cabinX: -.1,  wheel: .44, nose: .34, wing: 'tall' },
  van:       { length: 5.15, width: 2.22, lower: 1.02, ride: .36, cabin: .68, cabinX: -.5,  wheel: .44, nose: .06, wing: 'none' }
};

// Hand-painted flame decals: transparent canvas art on the hood and doors.
function flameTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 4; i++) {
    const y = 18 + i * 28;
    const gradient = ctx.createLinearGradient(0, 0, 256, 0);
    gradient.addColorStop(0, i % 2 ? '#ffcc00' : '#fff2a0');
    gradient.addColorStop(.45, '#ff6a13');
    gradient.addColorStop(1, 'rgba(220,25,0,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(6, y + 9);
    ctx.quadraticCurveTo(95, y - 16, 190, y + 5);
    ctx.quadraticCurveTo(235, y + 13, 250, y + 9);
    ctx.quadraticCurveTo(190, y + 19, 120, y + 15);
    ctx.quadraticCurveTo(60, y + 25, 6, y + 9);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function numberTexture(number, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#12161a';
  ctx.font = '900 74px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number).padStart(2, '0'), 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addBox(parent, geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeWheel(radius, width, hubColor) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const tireGeometry = new THREE.CylinderGeometry(radius, radius, width, 24, 1);
  tireGeometry.rotateX(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeometry,
    new THREE.MeshStandardMaterial({ color: 0x0a0b0c, roughness: .92, metalness: 0 }));
  tire.castShadow = true;
  spin.add(tire);

  const hubGeometry = new THREE.CylinderGeometry(radius * .58, radius * .58, width + .03, 20);
  hubGeometry.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeometry,
    new THREE.MeshStandardMaterial({ color: hubColor, metalness: .88, roughness: .24 }));
  spin.add(hub);

  // Five die-cast spokes make the wheels read as a toy at speed.
  const spokeGeometry = new THREE.BoxGeometry(radius * .62, radius * .11, width + .06);
  const spokeMaterial = new THREE.MeshStandardMaterial({ color: 0xe6eaed, metalness: .85, roughness: .3 });
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    const spoke = new THREE.Mesh(spokeGeometry, spokeMaterial);
    spoke.rotation.z = angle;
    spoke.position.set(Math.cos(angle) * radius * .28, Math.sin(angle) * radius * .28, 0);
    spin.add(spoke);
  }
  return { pivot, spin };
}

export function createCar(spec) {
  const shape = CAR_SHAPES[spec.body] || CAR_SHAPES.supercar;
  const group = new THREE.Group();
  group.name = spec.name;

  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.color),
    metalness: .62,
    roughness: .2,
    clearcoat: 1,
    clearcoatRoughness: .1,
    envMapIntensity: 1.35
  });
  const trim = new THREE.MeshStandardMaterial({ color: 0x171b1f, metalness: .7, roughness: .4 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dde1, metalness: .95, roughness: .18 });
  const stripe = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.accent), metalness: .35, roughness: .24, clearcoat: 1
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x12202a, metalness: .1, roughness: .07, transparent: true, opacity: .78,
    clearcoat: 1, clearcoatRoughness: .05, side: THREE.DoubleSide
  });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff4d0, emissive: 0xffe7a8, emissiveIntensity: 1.4 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x8b0d0d, emissive: 0xff1a0a, emissiveIntensity: 1.1 });

  const L = shape.length, W = shape.width, lowerH = shape.lower;
  const bodyY = shape.ride + lowerH / 2;
  const bodyTop = shape.ride + lowerH;

  // Lower shell, nose and tail.
  addBox(group, new RoundedBoxGeometry(L, lowerH, W, 3, .16), paint, 0, bodyY, 0);
  addBox(group, new RoundedBoxGeometry(L * .34, lowerH * .42, W * .95, 3, .12), paint,
    L * .38, bodyTop - lowerH * .1, 0, 0, 0, shape.nose * -.35);
  addBox(group, new THREE.BoxGeometry(.18, .2, W * .92), trim, L * .51, shape.ride + .1, 0);
  addBox(group, new THREE.BoxGeometry(.16, .16, W * .88), tail, -L * .5 + .02, bodyTop - .16, 0);

  // Cabin / greenhouse.
  const cabinL = L * (shape.bed ? .34 : .46);
  const cabinY = bodyTop + shape.cabin / 2;
  if (!shape.open) {
    addBox(group, new RoundedBoxGeometry(cabinL, shape.cabin, W * .82, 3, .17), paint,
      shape.cabinX, cabinY, 0);
    addBox(group, new THREE.BoxGeometry(.05, shape.cabin * .62, W * .7), glass,
      shape.cabinX + cabinL * .49, cabinY, 0, 0, 0, -.16);
    addBox(group, new THREE.BoxGeometry(cabinL * .62, shape.cabin * .5, .03), glass,
      shape.cabinX, cabinY, W * .415);
    addBox(group, new THREE.BoxGeometry(cabinL * .62, shape.cabin * .5, .03), glass,
      shape.cabinX, cabinY, -W * .415);
    addBox(group, new THREE.BoxGeometry(.04, shape.cabin * .5, W * .7), glass,
      shape.cabinX - cabinL * .49, cabinY, 0, 0, 0, .12);
  } else {
    addBox(group, new RoundedBoxGeometry(cabinL * .7, .2, W * .68, 3, .08), trim,
      shape.cabinX, bodyTop + .08, 0);
    addBox(group, new THREE.BoxGeometry(.07, .3, .26), glass,
      shape.cabinX + cabinL * .28, bodyTop + .28, 0, 0, 0, -.4);
  }

  // Roof / hood racing stripes and number roundel.
  const stripeY = shape.open ? bodyTop + .19 : bodyTop + shape.cabin + .012;
  const stripeLength = shape.open ? L * .7 : cabinL * .84;
  addBox(group, new THREE.BoxGeometry(stripeLength, .018, W * .13), stripe,
    shape.cabinX, stripeY, W * .16);
  addBox(group, new THREE.BoxGeometry(stripeLength, .018, W * .13), stripe,
    shape.cabinX, stripeY, -W * .16);
  addBox(group, new THREE.BoxGeometry(L * .34, .02, W * .13), stripe,
    L * .34, bodyTop + .012, W * .2);
  addBox(group, new THREE.BoxGeometry(L * .34, .02, W * .13), stripe,
    L * .34, bodyTop + .012, -W * .2);

  const decal = numberTexture(spec.number, spec.accent);
  const decalMaterial = new THREE.MeshBasicMaterial({ map: decal, transparent: true, depthWrite: false });
  const roofNumber = new THREE.Mesh(new THREE.PlaneGeometry(.52, .52), decalMaterial);
  roofNumber.rotation.x = -Math.PI / 2;
  roofNumber.position.set(shape.cabinX, stripeY + .02, 0);
  group.add(roofNumber);
  for (const side of [1, -1]) {
    const doorNumber = new THREE.Mesh(new THREE.PlaneGeometry(.46, .46), decalMaterial);
    doorNumber.position.set(shape.cabinX - .1, bodyTop + shape.cabin * .45, side * (W * .83 / 2 + .02));
    doorNumber.rotation.y = side === 1 ? 0 : Math.PI;
    group.add(doorNumber);
  }

  // Movie-car extras: flames, a detailed cockpit and a chrome V8 make the
  // toy read like the hero car instead of a plain block.
  const flameMap = flameTexture();
  const flameMaterial = new THREE.MeshBasicMaterial({
    map: flameMap, transparent: true, depthWrite: false, side: THREE.DoubleSide
  });
  const hoodFlames = new THREE.Mesh(new THREE.PlaneGeometry(L * .42, W * .72), flameMaterial);
  hoodFlames.rotation.x = -Math.PI / 2;
  hoodFlames.position.set(L * .28, bodyTop + .028, 0);
  group.add(hoodFlames);
  for (const side of [1, -1]) {
    const sideFlames = new THREE.Mesh(new THREE.PlaneGeometry(L * .55, .42), flameMaterial);
    sideFlames.position.set(-L * .06, shape.ride + lowerH * .36, side * (W / 2 + .022));
    sideFlames.rotation.y = side === 1 ? 0 : Math.PI;
    group.add(sideFlames);
  }

  const seatMaterial = new THREE.MeshStandardMaterial({ color: 0x10151a, roughness: .85 });
  for (const side of [1, -1])
    addBox(group, new RoundedBoxGeometry(.46, .42, .4, 2, .08), seatMaterial,
      shape.cabinX + .12, bodyTop + .27, side * W * .2);
  addBox(group, new THREE.BoxGeometry(.12, .24, W * .66), trim,
    shape.cabinX + cabinL * .36, bodyTop + .28, 0);
  const steering = new THREE.Mesh(new THREE.TorusGeometry(.16, .035, 8, 16), trim);
  steering.rotation.y = Math.PI / 2;
  steering.position.set(shape.cabinX + cabinL * .22, bodyTop + .43, -W * .2);
  group.add(steering);

  if (shape.open) {
    addBox(group, new RoundedBoxGeometry(.66, .28, .66, 2, .05), chrome,
      L * .16, bodyTop + .16, 0);
    for (let i = -1; i <= 1; i++)
      addBox(group, new THREE.CylinderGeometry(.07, .07, .08, 10), trim,
        L * .16 + i * .19, bodyTop + .32, 0);
    addBox(group, new THREE.BoxGeometry(.2, .2, .16), chrome, L * .16 - .4, bodyTop + .16, 0);
  } else {
    addBox(group, new RoundedBoxGeometry(.72, .18, .62, 2, .05), trim,
      L * .18, bodyTop + .09, 0);
    addBox(group, new THREE.BoxGeometry(.56, .03, .48), chrome, L * .18, bodyTop + .19, 0);
  }
  addBox(group, new THREE.BoxGeometry(L * .86, .08, W * .82), trim, 0, shape.ride - .12, 0);
  for (const side of [1, -1])
    addBox(group, new THREE.BoxGeometry(L * .72, .12, .14), chrome,
      -.1, shape.ride - .04, side * (W / 2 + .02));

  // Lights, mirrors, splitter, exhaust.
  for (const side of [1, -1]) {
    addBox(group, new RoundedBoxGeometry(.08, .16, W * .2, 2, .03), lamp,
      L * .505, shape.ride + lowerH * .62, side * W * .3);
    addBox(group, new THREE.BoxGeometry(.3, .12, .2), trim,
      L * .12, bodyTop - .06, side * (W / 2 + .12));
  }
  addBox(group, new THREE.BoxGeometry(.34, .07, W * .98), trim, L * .49, shape.ride + .03, 0);
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe9a8, transparent: true, opacity: .3,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const boostFlames = new THREE.Group();
  for (const side of [1, -1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .16, 12), chrome);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-L * .505, shape.ride + .18, side * W * .22);
    group.add(pipe);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(.16, 16), glowMaterial);
    glow.rotation.y = Math.PI / 2;
    glow.position.set(L * .53, shape.ride + lowerH * .62, side * W * .3);
    group.add(glow);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(.12, .5, 10),
      new THREE.MeshBasicMaterial({ color: 0xff7a13 }));
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-L * .56, shape.ride + .18, side * W * .22);
    boostFlames.add(flame);
  }
  boostFlames.visible = false;
  group.add(boostFlames);

  // Spoiler.
  if (shape.wing !== 'none') {
    const wingY = shape.wing === 'tall' ? bodyTop + shape.cabin * .95 : bodyTop + .32;
    const span = W * (shape.open ? .96 : .9);
    for (const side of [1, -1])
      addBox(group, new THREE.BoxGeometry(.08, wingY - bodyTop, .08), trim,
        -L * .43, (wingY + bodyTop) / 2, side * span * .34);
    addBox(group, new THREE.BoxGeometry(.38, .07, span), trim, -L * .43, wingY, 0);
    addBox(group, new THREE.BoxGeometry(.12, .04, span * .92), stripe, -L * .43, wingY + .05, 0);
  }

  // Pickup bed and buggy roll bar give those bodies a distinct silhouette.
  if (shape.bed) {
    addBox(group, new THREE.BoxGeometry(L * .32, .12, W * .84), trim, -L * .33, bodyTop + .06, 0);
    for (const side of [1, -1])
      addBox(group, new THREE.BoxGeometry(L * .32, .28, .1), paint, -L * .33, bodyTop + .18, side * W * .43);
  }
  if (spec.body === 'buggy') {
    for (const side of [1, -1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, shape.cabin + .2, 8), chrome);
      bar.position.set(shape.cabinX - cabinL * .2, bodyTop + (shape.cabin + .2) / 2, side * W * .36);
      group.add(bar);
    }
  }

  // Wheels: pivot steers, spin rolls.
  const wheels = { front: [], rear: [] };
  const wheelBase = L * .66;
  const track = W / 2 + .07;
  for (const axle of ['front', 'rear']) {
    const x = axle === 'front' ? wheelBase / 2 : -wheelBase / 2;
    for (const side of [1, -1]) {
      const w = makeWheel(shape.wheel, .3, spec.id % 3 === 0 ? 0xb87333 : 0xd8dde1);
      w.pivot.position.set(x, shape.wheel, side * track);
      group.add(w.pivot);
      wheels[axle].push(w);
    }
  }

  // A soft contact shadow keeps the car grounded even without shadow maps.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(L * 1.1, W * 1.2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .012;
  group.add(shadow);

  return { group, wheels, paint, stripe, flames: boostFlames, spec, shape };
}

export function rollWheels(car, distance, steer, dt) {
  const spinDelta = distance / car.shape.wheel;
  for (const w of car.wheels.front) {
    w.spin.rotation.z -= spinDelta;
    w.pivot.rotation.y += (steer * .42 - w.pivot.rotation.y) * Math.min(1, dt * 12);
  }
  for (const w of car.wheels.rear)
    w.spin.rotation.z -= spinDelta;
}

export function disposeCar(car) {
  car.group.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material.map) material.map.dispose();
      material.dispose();
    }
  });
}
