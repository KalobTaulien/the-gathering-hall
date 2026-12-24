import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import catalog from '../config/shop.json' with { type: 'json' };
import { DEPARTMENTS, SHELF_COLUMNS, SHELF_ROWS } from '../shared/shop.js';

const pi = Math.PI;
const colours = ['#773858', '#58673c', '#226660', '#ba583f', '#ceb174', '#385575'];
// Gift boxes stand in for Misc items until it has products of its own.
const SAMPLED = 'misc';
const sample = {
  name: 'Gift box preview',
  description: 'A display sample. The shop collection is coming soon.',
};

// Merge the details so repeated samples share one draw call per finish.
// The same geometry comes forward during Pickup.
function giftBox(colour) {
  const gold = '#f6ca7c',
    ivory = '#fff2cf';
  const parts = [
    [0.285, 0.218, 0.26, -0.025, colour, 0.012],
    [0.299, 0.056, 0.276, 0.105, ivory, 0.009],
    [0.04, 0.274, 0.279, 0, gold, 0.004],
    [0.302, 0.274, 0.039, 0, gold, 0.004],
  ].map(([w, h, d, y, tint, radius]) => {
    const geometry = new RoundedBoxGeometry(w, h, d, 1, radius).translate(0, y, 0);
    const count = geometry.attributes.position.count;
    const color = new THREE.Color(tint);
    const rgb = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) rgb.setXYZ(i, color.r, color.g, color.b);
    geometry.setAttribute('color', rgb);
    return geometry;
  });
  const geometry = mergeGeometries(parts);
  geometry.center();
  geometry.computeBoundingBox();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.06 }),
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
  for (const d of DEPARTMENTS) {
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
    if (d.id !== SAMPLED) continue;
    colours.forEach((colour, index) => {
      const batch = slots.filter((_, i) => !itemAt(i) && i % colours.length === index);
      if (!batch.length) return;
      const model = giftBox(colour);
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
