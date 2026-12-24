import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import catalog from '../config/shop.json' with { type: 'json' };
import { DEPARTMENTS, SHELF_COLUMNS, SHELF_ROWS } from '../shared/shop.js';

const pi = Math.PI;
const colours = ['#226660', '#ba583f', '#ceb174', '#385575', '#773858', '#58673c'];
const samples = {
  keytags: 'Keytag',
  medallions: 'Medallion',
  pamphlets: 'Pamphlet',
  books: 'Book',
  misc: 'Gift box',
};

// Temporary unbranded forms. Merge the details so repeated samples share
// one draw call per finish. The same geometry comes forward during Pickup.
function sampleModel(category, colour) {
  const parts = [];
  const gold = '#f6ca7c',
    ivory = '#fff2cf';
  function piece(geometry, x, y, z, tint, tilt = 0) {
    geometry.rotateZ(tilt);
    geometry.translate(x, y, z);
    const count = geometry.attributes.position.count;
    const color = new THREE.Color(tint);
    const rgb = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) rgb.setXYZ(i, color.r, color.g, color.b);
    geometry.setAttribute('color', rgb);
    parts.push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  function block(w, h, d, x, y, z, tint, r = 0.004, tilt = 0) {
    const shape =
      Math.min(w, h, d) <= 0.006
        ? new THREE.BoxGeometry(w, h, d)
        : new RoundedBoxGeometry(w, h, d, 1, r);
    piece(shape, x, y, z, tint, tilt);
  }
  function ring(r, t, y, z, tint) {
    piece(new THREE.TorusGeometry(r, t, 6, 32), 0, y, z, tint);
  }
  function sun(y, z, r) {
    ring(r, 0.0028, y, z, gold);
    for (let i = 0; i < 12; i++) {
      const a = (i * pi) / 6;
      block(
        0.004,
        r * 0.39,
        0.004,
        -Math.sin(a) * r * 1.41,
        y + Math.cos(a) * r * 1.41,
        z,
        gold,
        0.001,
        a,
      );
    }
  }
  if (category === 'keytags') {
    block(0.147, 0.253, 0.032, 0, -0.035, 0, colour, 0.015);
    ring(0.054, 0.008, 0.114, 0, gold);
    ring(0.012, 0.004, 0.074, 0.016, ivory);
    sun(-0.031, 0.017, 0.035);
    block(0.086, 0.004, 0.004, 0, -0.119, 0.017, ivory);
  } else if (category === 'medallions') {
    piece(new THREE.CylinderGeometry(0.143, 0.143, 0.027, 64).rotateX(pi / 2), 0, 0, 0, gold);
    for (const side of [-1, 1]) {
      const z = side * 0.017;
      piece(new THREE.CylinderGeometry(0.125, 0.125, 0.008, 64).rotateX(pi / 2), 0, 0, z, colour);
      ring(0.136, 0.006, 0, z, gold);
      ring(0.112, 0.003, 0, side * 0.021, ivory);
      sun(0, side * 0.022, 0.055);
    }
  } else if (category === 'misc') {
    block(0.285, 0.218, 0.26, 0, -0.025, 0, colour, 0.012);
    block(0.299, 0.056, 0.276, 0, 0.105, 0, ivory, 0.009);
    block(0.04, 0.274, 0.279, 0, 0, 0, gold);
    block(0.302, 0.274, 0.039, 0, 0, 0, gold);
  } else {
    const book = category === 'books',
      depth = book ? 0.062 : 0.014;
    block(0.207, 0.299, depth - 0.006, 0, 0, 0, ivory);
    for (const s of [-1, 1]) block(0.219, 0.312, 0.006, 0, 0, (s * depth) / 2, colour);
    block(0.022, 0.312, depth + 0.006, -0.103, 0, 0, colour, 0.006);
    const z = depth / 2 + 0.004;
    sun(0.03, z, 0.039);
    for (const y of [-0.13, -0.084, 0.13]) block(0.173, 0.004, 0.002, 0.004, y, z, gold);
    if (book)
      for (const y of [-0.124, -0.102, 0.102, 0.124]) block(0.024, 0.007, 0.07, -0.103, y, 0, gold);
  }
  const geometry = mergeGeometries(parts);
  geometry.center();
  geometry.computeBoundingBox();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: category === 'medallions' ? 0.35 : 0.06,
    }),
  );
}

// Shelves have room for ten to a row. A department with more than that stands them closer together.
function slotsFor(d, columns) {
  const slots = [];
  const spacing = 4.07 / columns;
  for (const y of SHELF_ROWS)
    for (let col = 0; col < columns; col++) {
      slots.push({
        x: d.side * 5.785,
        z: d.z + d.side * (col - (columns - 1) / 2) * spacing,
        y,
        yaw: (-d.side * pi) / 2,
        scale: 1,
        spacing,
      });
    }
  for (const j of [-1, 0, 1]) {
    slots.push({
      x: d.side * 2.78,
      z: d.z + j * 0.68,
      y: j === 0 ? 1.17 : 1.065,
      yaw: j === 0 ? (-d.side * pi) / 2 : j < 0 ? pi : 0,
      scale: 1.48,
    });
  }
  return slots;
}

function fitted(source) {
  const model = source.clone(true);
  model.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const factor = 0.32 / Math.max(size.x, size.y, size.z);
  const group = new THREE.Group();
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  group.add(model);
  group.scale.setScalar(factor);
  return group;
}

export function buildDisplays(shop, loadModel, products = catalog) {
  const targets = [];
  const hitbox = new THREE.BoxGeometry(1, 1, 1);
  const invisible = new THREE.MeshBasicMaterial({ visible: false });
  const makeSpot = (slot, d, item, model, toggle) => {
    const h = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y;
    const anchor = new THREE.Group();
    anchor.position.set(slot.x, slot.y + (h * slot.scale) / 2, slot.z);
    anchor.rotation.y = slot.yaw;
    anchor.scale.setScalar(slot.scale);
    shop.add(anchor);
    if (!toggle) anchor.add(model);
    const target = new THREE.Mesh(hitbox, invisible);
    target.scale.set(Math.min(0.375, slot.spacing ?? 0.375), 0.39, 0.33);
    target.userData = {
      type: 'product',
      item,
      department: d.name,
      anchor,
      model,
      toggle:
        toggle ||
        ((visible) => {
          model.visible = visible;
        }),
    };
    anchor.add(target);
    targets.push(target);
    return anchor;
  };
  for (const [section, d] of DEPARTMENTS.entries()) {
    const items = products[d.id];
    const columns = Math.max(SHELF_COLUMNS, Math.ceil(items.length / SHELF_ROWS.length));
    const slots = slotsFor(d, columns);
    // Products fill the shelves from the top left, and an island features the first three.
    const itemAt = (i) => items[i % (columns * SHELF_ROWS.length)];
    slots.forEach((slot, i) => {
      const item = itemAt(i);
      if (!item) return;
      // One file can hold a whole range of products: `file.glb#name` picks an object in it.
      const [file, name] = item.model.split('#');
      loadModel(file)
        .then((source) =>
          makeSpot(slot, d, item, fitted(name ? source.getObjectByName(name) : source)),
        )
        .catch((error) => console.error('Could not load shop model', item.model, error));
    });
    // Samples stand in wherever there is no product yet, unless the products filled the usual rows.
    if (columns > SHELF_COLUMNS) continue;
    const sample = {
      name: samples[d.id] + ' preview',
      description: 'A display sample. The shop collection is coming soon.',
    };
    colours.forEach((colour, index) => {
      const batch = slots.filter((_, i) => !itemAt(i) && (i + section) % colours.length === index);
      if (!batch.length) return;
      const model = sampleModel(d.id, colour);
      const instances = new THREE.InstancedMesh(model.geometry, model.material, batch.length);
      instances.castShadow = true;
      shop.add(instances);
      batch.forEach((slot, i) => {
        const anchor = makeSpot(slot, d, sample, model, (visible) => {
          instances.setMatrixAt(
            i,
            visible ? anchor.matrix : new THREE.Matrix4().makeScale(0, 0, 0),
          );
          instances.instanceMatrix.needsUpdate = true;
        });
        anchor.updateMatrix();
        instances.setMatrixAt(i, anchor.matrix);
      });
    });
  }
  return targets;
}

// A separate depth pass keeps the inspected object clear of walls and fixtures
// even when standing right up against a shelf.
export class Pickup {
  constructor(target, camera) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, 0.01, 20);
    const light = new THREE.DirectionalLight('#fff4e1', 2.45);
    light.position.set(-2, 3, 3);
    const rim = new THREE.DirectionalLight('#eefaff', 2);
    rim.position.set(3, 2, -2);
    this.scene.add(new THREE.HemisphereLight('#fff9ef', '#d3c3b0', 1.9), light, rim);
    this.shade = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 40),
      new THREE.MeshBasicMaterial({ color: '#0a1f1b', transparent: true, depthWrite: false }),
    );
    this.shade.position.z = -10;
    this.scene.add(this.shade);
    this.target = target;
    this.object = new THREE.Group();
    const copy = target.model.clone(true);
    copy.visible = true;
    this.object.add(copy);
    this.scene.add(this.object);
    this.start = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
    this.scale = new THREE.Vector3();
    target.anchor.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    new THREE.Matrix4()
      .multiplyMatrices(camera.matrixWorldInverse, target.anchor.matrixWorld)
      .decompose(this.start, this.rotation, this.scale);
    target.toggle(false);
    this.t = 0;
    this.angle = 0;
    this.spinning = true;
    this.returning = false;
  }
  render(renderer, aspect, dt) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.t = THREE.MathUtils.clamp(this.t + (this.returning ? -1 : 1) * dt * 2.2, 0, 1);
    const e = this.t * this.t * (3 - 2 * this.t);
    if (this.spinning && this.t === 1) this.angle += dt * 0.88;
    this.object.position.lerpVectors(this.start, new THREE.Vector3(0, 0.095, -0.65), e);
    this.object.position.y += Math.sin(pi * e) * 0.065;
    this.object.quaternion.slerpQuaternions(
      this.rotation,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, this.angle, -0.05)),
      e,
    );
    this.object.scale.setScalar(
      THREE.MathUtils.lerp(this.scale.x, Math.min(1.19, aspect * 1.8), e),
    );
    this.shade.material.opacity = 0.76 * e;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }
  dispose() {
    this.target.toggle(true);
    this.shade.material.dispose();
    this.shade.geometry.dispose();
  }
}
