import * as THREE from 'three';

const SEGMENTS = 900;
const WIDTH = 11;
const HALF = WIDTH / 2;
const LOOP_RADIUS = 13;

function signTexture(title, subtitle = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#11161b';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#ff6a13';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);
  ctx.fillStyle = '#FFD60A';
  ctx.font = 'italic 900 58px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, subtitle ? 52 : 66);
  if (subtitle) {
    ctx.fillStyle = '#f3f6f8';
    ctx.font = '700 22px Trebuchet MS, sans-serif';
    ctx.fillText(subtitle, 256, 100);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function pushQuad(positions, indices, a, b, c, d) {
  const base = positions.length / 3;
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function ribbonGeometry(build) {
  const positions = [], indices = [];
  build(positions, indices);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class Track {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.width = WIDTH;

    const points = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(55, 0, 0),
      new THREE.Vector3(105, 0, 0)
    ];
    // A real vertical loop: the road climbs, inverts, and comes back to the
    // same ground point with its tangent still pointing forward.
    const loopSteps = 26;
    for (let i = 1; i < loopSteps; i++) {
      const theta = i * Math.PI * 2 / loopSteps;
      points.push(new THREE.Vector3(
        105 + LOOP_RADIUS * Math.sin(theta),
        LOOP_RADIUS * (1 - Math.cos(theta)),
        0
      ));
    }
    points.push(
      new THREE.Vector3(160, 0, 0),
      new THREE.Vector3(215, 0, -8),
      new THREE.Vector3(248, 2, -45),
      new THREE.Vector3(247, 6, -100),
      new THREE.Vector3(210, 5, -140),
      new THREE.Vector3(150, 3, -150),
      new THREE.Vector3(90, 1, -140),
      new THREE.Vector3(40, 0, -115),
      new THREE.Vector3(12, 0, -70),
      new THREE.Vector3(0, 0, -25)
    );

    this.curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', .5);
    this.length = this.curve.getLength();
    this.frames = this.curve.computeFrenetFrames(SEGMENTS, true);

    const orange = new THREE.MeshPhysicalMaterial({
      color: 0xff6a13, roughness: .3, metalness: .05, clearcoat: .9, clearcoatRoughness: .2,
      side: THREE.DoubleSide
    });
    const edge = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: .42, side: THREE.DoubleSide });
    const sideMaterial = new THREE.MeshStandardMaterial({ color: 0xb84008, roughness: .5, side: THREE.DoubleSide });
    const dashMaterial = new THREE.MeshBasicMaterial({ color: 0xffe9b0, side: THREE.DoubleSide });

    const road = new THREE.Mesh(this.buildRoad(), orange);
    road.receiveShadow = true;
    road.castShadow = true;
    this.group.add(road);

    this.group.add(new THREE.Mesh(this.buildEdge(-HALF + .35, .55), edge));
    this.group.add(new THREE.Mesh(this.buildEdge(HALF - .9, .55), edge));
    this.group.add(new THREE.Mesh(this.buildDashes(), dashMaterial));
    this.buildSupports();

    this.crowd = [];
    this.time = 0;
    this.buildStands();
    this.buildGantry();

    this.pads = [
      { s: this.length * .09, type: 'boost' },
      { s: this.length * .24, type: 'jump' },
      { s: this.length * .43, type: 'boost' },
      { s: this.length * .57, type: 'jump' },
      { s: this.length * .76, type: 'boost' },
      { s: this.length * .89, type: 'jump' }
    ];
    this.buildPads();
  }

  station(i) {
    const u = i / SEGMENTS;
    return {
      point: this.curve.getPointAt(u),
      tangent: this.frames.tangents[i].clone().normalize(),
      // computeFrenetFrames() seeds the normal as -Y for this loop, which
      // would put the road, cars and camera upside-down. Flip both vectors
      // together so right remains tangent x up and up points to the sky.
      up: this.frames.normals[i].clone().negate().normalize(),
      right: this.frames.binormals[i].clone().negate().normalize()
    };
  }

  frameAt(s) {
    const wrapped = ((s % this.length) + this.length) % this.length;
    const exact = wrapped / this.length * SEGMENTS;
    const i = Math.floor(exact) % SEGMENTS;
    const j = (i + 1) % SEGMENTS;
    const t = exact - Math.floor(exact);
    const a = this.station(i), b = this.station(j);
    const point = a.point.clone().lerp(b.point, t);
    const tangent = a.tangent.clone().lerp(b.tangent, t).normalize();
    const up = a.up.clone().lerp(b.up, t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const matrix = new THREE.Matrix4().makeBasis(tangent, up, right);
    return { point, tangent, up, right, quaternion: new THREE.Quaternion().setFromRotationMatrix(matrix) };
  }

  place(s, lateral = 0, height = 0, target = new THREE.Object3D()) {
    const frame = this.frameAt(s);
    target.position.copy(frame.point)
      .addScaledVector(frame.right, lateral)
      .addScaledVector(frame.up, height);
    target.quaternion.copy(frame.quaternion);
    return frame;
  }

  buildRoad() {
    const bottom = .7;
    const positions = [], indices = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const a = this.station(i);
      const b = this.station(i === SEGMENTS - 1 ? 0 : i + 1);
      const nextPoint = i === SEGMENTS - 1 ? this.curve.getPointAt(0) : b.point;
      const nextRight = i === SEGMENTS - 1 ? a.right : b.right;
      const corners = (point, right, up) => ({
        tl: point.clone().addScaledVector(right, -HALF),
        tr: point.clone().addScaledVector(right, HALF),
        bl: point.clone().addScaledVector(right, -HALF).addScaledVector(up, -bottom),
        br: point.clone().addScaledVector(right, HALF).addScaledVector(up, -bottom)
      });
      const A = corners(a.point, a.right, a.up);
      const B = corners(nextPoint, nextRight, a.up);
      pushQuad(positions, indices, A.tl, A.tr, B.tl, B.tr); // driving surface
      pushQuad(positions, indices, A.tl, B.tl, A.bl, B.bl); // left skirt
      pushQuad(positions, indices, A.tr, A.br, B.tr, B.br); // right skirt
      pushQuad(positions, indices, A.bl, B.bl, A.br, B.br); // underside
    }
    return ribbonGeometry((p, idx) => { p.push(...positions); idx.push(...indices); });
  }

  buildEdge(offset, width) {
    return ribbonGeometry((positions, indices) => {
      for (let i = 0; i < SEGMENTS; i++) {
        const a = this.station(i);
        const b = this.station(i === SEGMENTS - 1 ? 0 : i + 1);
        const bPoint = i === SEGMENTS - 1 ? this.curve.getPointAt(0) : b.point;
        const bRight = i === SEGMENTS - 1 ? a.right : b.right;
        const a1 = a.point.clone().addScaledVector(a.right, offset).addScaledVector(a.up, .025);
        const a2 = a.point.clone().addScaledVector(a.right, offset + width).addScaledVector(a.up, .025);
        const b1 = bPoint.clone().addScaledVector(bRight, offset).addScaledVector(a.up, .025);
        const b2 = bPoint.clone().addScaledVector(bRight, offset + width).addScaledVector(a.up, .025);
        pushQuad(positions, indices, a1, a2, b1, b2);
      }
    });
  }

  buildDashes() {
    return ribbonGeometry((positions, indices) => {
      const step = 9, dash = 4.2, width = .22;
      for (let s = 0; s < this.length - dash; s += step) {
        for (let d = 0; d < dash; d += 1.4) {
          const a = this.frameAt(s + d), b = this.frameAt(s + d + 1.1);
          const a1 = a.point.clone().addScaledVector(a.up, .03);
          const a2 = a.point.clone().addScaledVector(a.right, width).addScaledVector(a.up, .03);
          const b1 = b.point.clone().addScaledVector(b.up, .03);
          const b2 = b.point.clone().addScaledVector(b.right, width).addScaledVector(b.up, .03);
          pushQuad(positions, indices, a1, a2, b1, b2);
        }
      }
    });
  }

  buildSupports() {
    const material = new THREE.MeshStandardMaterial({ color: 0x8f3507, roughness: .65 });
    const pillar = new THREE.CylinderGeometry(.42, .6, 1, 8);
    for (let s = 0; s < this.length; s += 26) {
      const frame = this.frameAt(s);
      if (frame.point.y < 2) continue;
      const mesh = new THREE.Mesh(pillar, material);
      const height = frame.point.y + 1.4;
      mesh.scale.y = height;
      mesh.position.set(frame.point.x, height / 2 - .2, frame.point.z);
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    // A wide base under the loop makes the stunt read from the grid.
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 20, .5, 32),
      new THREE.MeshStandardMaterial({ color: 0x19222a, roughness: .9 })
    );
    base.position.set(105, -.25, 0);
    base.receiveShadow = true;
    this.group.add(base);
  }

  // Grandstands full of cheering people: instanced low-poly bodies so the
  // race feels like a real Hot Wheels event without hurting frame rate.
  buildStands() {
    const concrete = new THREE.MeshStandardMaterial({ color: 0x2b3239, roughness: .85 });
    const bodyGeometry = new THREE.CylinderGeometry(.17, .21, .52, 6);
    const headGeometry = new THREE.SphereGeometry(.16, 8, 6);
    const bodyMaterial = new THREE.MeshStandardMaterial({ roughness: .85 });
    const headMaterial = new THREE.MeshStandardMaterial({ roughness: .9 });
    const palette = [0xffd60a, 0xff6a13, 0xe63917, 0x35a7ff, 0xf3f6f8, 0x8fd6ef, 0x6ddf6d];
    const layouts = [
      { x: 30, z: 17, rot: 0, rows: 7, cols: 24 },
      { x: 82, z: -18, rot: Math.PI, rows: 6, cols: 20 },
      { x: 105, z: 28, rot: 0, rows: 6, cols: 22 },
      { x: 202, z: -130, rot: Math.PI * .78, rows: 5, cols: 18 }
    ];

    for (const layout of layouts) {
      const stand = new THREE.Group();
      stand.position.set(layout.x, -.65, layout.z);
      stand.rotation.y = layout.rot;
      const { rows, cols } = layout;
      for (let r = 0; r < rows; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(cols * 1.05, .3, .95), concrete);
        step.position.set(0, .2 + r * .42, r * .9);
        step.receiveShadow = true;
        stand.add(step);
      }

      const count = rows * cols;
      const bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, count);
      const heads = new THREE.InstancedMesh(headGeometry, headMaterial, count);
      bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      stand.add(bodies, heads);
      const base = [];
      const dummy = new THREE.Object3D();
      let n = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = (c - (cols - 1) / 2) * 1.05;
          const y = .2 + r * .42 + .42;
          const z = r * .9;
          const color = new THREE.Color(palette[(c + r * 3) % palette.length]);
          dummy.position.set(x, y, z);
          dummy.updateMatrix();
          bodies.setMatrixAt(n, dummy.matrix);
          bodies.setColorAt(n, color);
          dummy.position.y = y + .42;
          dummy.updateMatrix();
          heads.setMatrixAt(n, dummy.matrix);
          heads.setColorAt(n, color);
          base.push({ x, y, z, phase: (n % 17) * .39 });
          n++;
        }
      }
      this.crowd.push({ bodies, heads, base });

      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(cols * 1.05, 1.4),
        new THREE.MeshBasicMaterial({
          map: signTexture('HOT STREAK', 'CROWD STAND'), side: THREE.DoubleSide
        })
      );
      banner.position.set(0, .2 + rows * .42 + 1.2, rows * .9 + .1);
      banner.rotation.y = Math.PI;
      stand.add(banner);

      for (const side of [1, -1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, 5, 8), concrete);
        pole.position.set(side * cols * .54, 2.5, rows * .9);
        stand.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .9),
          new THREE.MeshBasicMaterial({
            color: palette[(cols + rows + side) % palette.length], side: THREE.DoubleSide
          }));
        flag.position.set(side * cols * .54 + side * .75, 4.3, rows * .9);
        stand.add(flag);
      }
      this.group.add(stand);
    }
  }

  buildGantry() {
    const group = new THREE.Group();
    this.place(5, 0, 0, group);
    const metal = new THREE.MeshStandardMaterial({ color: 0x39434c, metalness: .6, roughness: .4 });
    for (const side of [1, -1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(.16, .22, 7, 10), metal);
      post.position.set(0, 3.5, side * (HALF + 1));
      post.castShadow = true;
      group.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, (HALF + 1) * 2), metal);
    beam.position.set(0, 7, 0);
    group.add(beam);
    const bannerMaterial = new THREE.MeshBasicMaterial({
      map: signTexture('HOT STREAK', 'START / FINISH'), side: THREE.DoubleSide
    });
    for (const direction of [1, -1]) {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(13, 1.6), bannerMaterial);
      banner.rotation.y = direction * Math.PI / 2;
      banner.position.set(direction * .3, 6.2, 0);
      group.add(banner);
    }
    this.group.add(group);
  }

  update(dt) {
    this.time += dt;
    const dummy = new THREE.Object3D();
    for (const stand of this.crowd) {
      stand.base.forEach((person, i) => {
        const wave = Math.sin(this.time * 3.2 + person.phase);
        dummy.position.set(person.x, person.y + wave * .1, person.z);
        dummy.rotation.set(0, wave * .12, 0);
        dummy.updateMatrix();
        stand.bodies.setMatrixAt(i, dummy.matrix);
        dummy.position.y = person.y + .42 + wave * .1;
        dummy.updateMatrix();
        stand.heads.setMatrixAt(i, dummy.matrix);
      });
      stand.bodies.instanceMatrix.needsUpdate = true;
      stand.heads.instanceMatrix.needsUpdate = true;
    }
  }

  buildPads() {
    const boostMaterial = new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide });
    const jumpMaterial = new THREE.MeshBasicMaterial({ color: 0xf4f4f4, side: THREE.DoubleSide });
    const blackMaterial = new THREE.MeshBasicMaterial({ color: 0x111418, side: THREE.DoubleSide });

    for (const pad of this.pads) {
      const group = new THREE.Group();
      this.place(pad.s, 0, .04, group);
      this.group.add(group);
      pad.object = group;
      if (pad.type === 'boost') {
        for (let k = -1; k <= 1; k++) {
          const x = k * 2.5;
          const geometry = ribbonGeometry((positions, indices) => {
            pushQuad(positions, indices,
              new THREE.Vector3(x - .8, 0, -3), new THREE.Vector3(x + .8, 0, -3),
              new THREE.Vector3(x + 2, 0, 0), new THREE.Vector3(x - .2, 0, 0));
            pushQuad(positions, indices,
              new THREE.Vector3(x - .2, 0, 0), new THREE.Vector3(x + 2, 0, 0),
              new THREE.Vector3(x + .8, 0, 3), new THREE.Vector3(x - .8, 0, 3));
          });
          group.add(new THREE.Mesh(geometry, boostMaterial));
        }
      } else {
        const stripeGeometry = ribbonGeometry((positions, indices) => {
          for (let z = -HALF + .6; z < HALF - .6; z += 1.5)
            pushQuad(positions, indices,
              new THREE.Vector3(-1.4, 0, z), new THREE.Vector3(.2, 0, z),
              new THREE.Vector3(-1.4, 0, z + .8), new THREE.Vector3(.2, 0, z + .8));
        });
        const surface = ribbonGeometry((positions, indices) =>
          pushQuad(positions, indices,
            new THREE.Vector3(-1.6, -.01, -HALF + .5), new THREE.Vector3(.5, -.01, -HALF + .5),
            new THREE.Vector3(-1.6, -.01, HALF - .5), new THREE.Vector3(.5, -.01, HALF - .5)));
        group.add(new THREE.Mesh(surface, blackMaterial));
        group.add(new THREE.Mesh(stripeGeometry, jumpMaterial));
      }
    }
  }

  padNear(s, previousS) {
    for (const pad of this.pads) {
      const a = pad.s, b = previousS;
      const crossed = s >= b ? (a > b && a <= s) : (a > b || a <= s);
      if (crossed && Math.abs(a - s) < 8) return pad;
    }
    return null;
  }

  minimap() {
    return this.curve.getSpacedPoints(220).map((p) => ({ x: p.x, z: p.z }));
  }
}
