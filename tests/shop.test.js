import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import catalog from '../config/shop.json' with { type: 'json' };
import { canWalk } from '../shared/layout.js';
import {
  DEPARTMENTS,
  SHOP_DOOR,
  STAIR_DOOR,
  SHOP_ENTRY,
  UPPER_FLOOR,
  floorHeight,
  areaAt,
} from '../shared/shop.js';
import { buildDisplays, Pickup } from '../src/shop-items.js';

test('both flights connect to the landing and the shop key only opens the upper door', () => {
  const open = new Set();
  const walk = (x, z) => canWalk([], open, x, z);
  assert.equal(walk(0, 22.15), false);
  open.add(STAIR_DOOR);
  assert.equal(walk(0, SHOP_ENTRY), false);
  open.add(SHOP_DOOR);
  for (let z = 19; z < 50.7; z += 0.1) assert.ok(walk(0, z));
  for (let x = 0; x >= -3; x -= 0.1) assert.ok(walk(x, 23.6));
  for (let z = 23.6; z < 33.1; z += 0.1) assert.ok(walk(-3, z));
  assert.equal(walk(-3, SHOP_ENTRY), false);
  assert.equal(walk(-1.5, 29), false);
  assert.equal(floorHeight(0, 19), 0);
  assert.equal(floorHeight(0, 28), UPPER_FLOOR / 2);
  assert.equal(floorHeight(-3, 28), -UPPER_FLOOR / 2);
  assert.equal(floorHeight(-3, 32), -UPPER_FLOOR);
  assert.equal(areaAt({ x: -3, z: 32 }), 'lower');
  assert.equal(areaAt({ x: 0, z: 32 }), 'upper');
  assert.equal(areaAt({ x: -3, z: 38 }), 'shop');
  assert.equal(floorHeight(-3, 38), UPPER_FLOOR);
});

test('there is room to browse every department without walking through the fixtures', () => {
  const walk = (x, z) => canWalk([], new Set(), x, z);
  for (const { side, z } of DEPARTMENTS) {
    assert.ok(walk(side * 3.78, z));
    assert.equal(walk(side * 2.78, z), false);
    assert.equal(walk(side * 5.6, z), false);
    for (let x = 0; x < 4.5; x += 0.1) assert.ok(walk(side * x, z - 1.8));
  }
  assert.equal(walk(0, 51.6), false);
  assert.equal(walk(0, 54), false);
});

const empty = Object.fromEntries(DEPARTMENTS.map(({ id }) => [id, []]));
const box = () => new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.05));
const stock = (count) =>
  Array.from({ length: count }, (_, i) => ({ name: 'Product ' + i, model: '/p.glb' }));

test('every shelf and island piece can be targeted from a walkable position', async () => {
  const shop = new THREE.Group();
  shop.position.y = UPPER_FLOOR;
  const full = Object.fromEntries(DEPARTMENTS.map(({ id }) => [id, stock(30)]));
  const targets = buildDisplays(shop, async () => box(), full);
  await Promise.resolve();
  assert.equal(targets.length, 165);
  shop.updateMatrixWorld();
  for (const target of targets) {
    const centre = target.getWorldPosition(new THREE.Vector3());
    const eye = centre.clone();
    eye.y = UPPER_FLOOR + 1.68;
    eye.x = Math.sign(centre.x) * (Math.abs(centre.x) > 5 ? 4 : 1.5);
    assert.ok(canWalk([], new Set(), eye.x, eye.z));
    const ray = new THREE.Raycaster(eye, centre.sub(eye).normalize(), 0, 2.55);
    assert.ok(ray.intersectObjects(targets, false)[0]?.object === target);
  }
});

test('only Misc items shows samples, which support Pickup and returning the original', () => {
  const shop = new THREE.Group();
  const targets = buildDisplays(shop, null, empty);
  assert.deepEqual(new Set(targets.map((t) => t.userData.department)), new Set(['Misc items']));
  assert.equal(targets.filter((t) => Math.abs(t.parent.position.x) > 5).length, 30);
  assert.equal(targets.length, 33);
  const mesh = shop.children.find((c) => c.isInstancedMesh);
  const before = mesh.instanceMatrix.array.slice();
  const pickup = new Pickup(targets[0].userData, new THREE.PerspectiveCamera(64, 1));
  assert.notDeepEqual(mesh.instanceMatrix.array, before);
  const renderer = { clearDepth() {}, render() {} };
  pickup.render(renderer, 1, 0.6);
  assert.ok(pickup.angle > 0);
  const angle = pickup.angle;
  pickup.spinning = false;
  pickup.render(renderer, 0.5, 0.5);
  assert.equal(pickup.angle, angle);
  pickup.returning = true;
  pickup.render(renderer, 1, 0.6);
  assert.equal(pickup.t, 0);
  pickup.dispose();
  assert.deepEqual(mesh.instanceMatrix.array, before);
});

test('a product takes the first shelf place and island, and gift boxes fill the rest of Misc items', async () => {
  const shop = new THREE.Group();
  const item = {
    name: 'Test product',
    description: 'A test description',
    model: '/models/product.glb',
    shopifyUrl: 'https://example.org/product',
  };
  const source = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.3));
  const targets = buildDisplays(shop, async () => source, { ...empty, misc: [item] });
  await Promise.resolve();
  const shelved = targets.filter((t) => t.userData.department === 'Misc items');
  assert.equal(shelved.length, 33);
  const places = new Set(shelved.map((t) => t.parent.position.toArray().join()));
  assert.equal(places.size, 33, 'every place holds exactly one thing');
  const placed = shelved.filter((t) => t.userData.item === item);
  assert.equal(placed.length, 2);
  // Misc items is on the right-hand wall, where the first place is the one nearest the door.
  assert.equal(placed[0].parent.position.z, Math.min(...shelved.map((t) => t.parent.position.z)));
  assert.equal(placed[0].parent.position.y, Math.max(...shelved.map((t) => t.parent.position.y)));
  const model = placed[0].userData.model;
  assert.equal(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y, 0.32);
  placed[0].userData.toggle(false);
  assert.equal(model.visible, false);
  assert.equal(placed[1].userData.model.visible, true);
});

test('a department with more than 30 products makes its rows longer', async () => {
  const products = stock(32);
  const source = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.01));
  const shop = new THREE.Group();
  const targets = buildDisplays(shop, async () => source, { ...empty, pamphlets: products });
  await Promise.resolve();
  shop.updateMatrixWorld();
  const stocked = targets.filter((t) => t.userData.department === 'Pamphlets');
  const shelved = stocked.filter((t) => Math.abs(t.parent.position.x) > 5);
  assert.deepEqual(new Set(shelved.map((t) => t.userData.item)), new Set(products));
  assert.equal(shelved.length, 32);
  assert.equal(stocked.length, 35);
  const boxes = shelved.map((t) => new THREE.Box3().setFromObject(t).expandByScalar(-1e-6));
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(!a.intersectsBox(b))));
});

test('every product in the catalogue has a model file and a valid shop link', () => {
  for (const { id } of DEPARTMENTS)
    for (const item of catalog[id]) {
      assert.ok(item.name);
      const [file, name] = item.model.split('#');
      const glb = readFileSync(new URL('../public' + file, import.meta.url));
      const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
      if (name)
        assert.ok(
          nodes.some((node) => node.name === name),
          item.model,
        );
      if (item.shopifyUrl) assert.equal(new URL(item.shopifyUrl).protocol, 'https:');
    }
});
