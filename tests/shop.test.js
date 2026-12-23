import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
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

test('both flights connect to the landing and only the upstairs door opens', () => {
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
test('every shelf and island piece can be targeted from a walkable position', () => {
  const shop = new THREE.Group();
  shop.position.y = UPPER_FLOOR;
  const targets = buildDisplays(shop, null, empty);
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

test('150 shelf positions plus featured islands support Pickup and returning the original', () => {
  const shop = new THREE.Group();
  const targets = buildDisplays(shop, null, empty);
  assert.equal(targets.length, 165);
  for (const { name } of DEPARTMENTS) {
    const items = targets.filter((t) => t.userData.department === name);
    assert.equal(items.filter((t) => Math.abs(t.parent.position.x) > 5).length, 30);
    assert.equal(items.length, 33);
  }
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

test('a populated section features its own model, description and optional shop link', async () => {
  const shop = new THREE.Group();
  const item = {
    name: 'Test book',
    description: 'A test description',
    model: '/models/book.glb',
    shopifyUrl: 'https://example.org/books',
  };
  const source = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.3));
  const targets = buildDisplays(shop, async () => source, { ...empty, books: [item] });
  await Promise.resolve();
  const books = targets.filter((t) => t.userData.department === 'Books');
  assert.deepEqual(
    books.map((t) => t.userData.item),
    [item, item],
  );
  const model = books[0].userData.model;
  assert.equal(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y, 0.32);
  books[0].userData.toggle(false);
  assert.equal(model.visible, false);
  assert.equal(books[1].userData.model.visible, true);
});
