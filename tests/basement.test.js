import test from 'node:test';
import assert from 'node:assert/strict';
import { canWalk } from '../shared/layout.js';
import { areaAt, floorHeight, SHOP_DOOR } from '../shared/shop.js';
import { atriumSeatPosition, hallwayGain } from '../shared/atrium.js';
import {
  BASEMENT_DOOR,
  BACK_ROW,
  basementPosition,
  GALLERY_END,
  GALLERY_START,
  LOCKED_DOORS,
  SEATS,
} from '../shared/basement.js';
import { POSTERS } from '../src/gallery.js';

const doors = new Set([BASEMENT_DOOR]);
const walk = (x, z) => canWalk([], doors, x, z, true);
test('lower stairs open onto a continuous T junction and stay separate from the shop', () => {
  assert.ok(!canWalk([], new Set([SHOP_DOOR]), -3, 33.6, true));
  for (let z = 31; z <= 36; z += 0.05) assert.ok(walk(-3, z));
  for (let x = -14.5; x < 23.3; x += 0.05) assert.ok(walk(x, 36));
  assert.ok(!walk(-15, 36));
  assert.ok(!walk(24, 36));
  assert.ok(!walk(-1.5, 33.6));
  assert.equal(areaAt(basementPosition(0, -3)), 'speaker');
  assert.equal(areaAt(basementPosition(0, 3)), 'gallery');
  assert.equal(areaAt({ x: -3, z: 36 }), 'shop');
  assert.equal(floorHeight(-3, 36, true), -3.6);
  assert.equal(floorHeight(-3, 36), 3.6);
  assert.equal(hallwayGain(basementPosition(0, 0), { x: -3, z: 36 }), 0);
  assert.equal(hallwayGain(basementPosition(0, 0), basementPosition(0, 1)), 1);
  assert.equal(hallwayGain(basementPosition(0, -2), basementPosition(0, -2.2)), 0);
});

test('the 25 m gallery keeps its four doors closed and all posters reachable', () => {
  assert.equal(GALLERY_END - GALLERY_START, 25);
  assert.deepEqual(
    LOCKED_DOORS.map((d) => d.side),
    [-1, 1, -1, 0],
  );
  for (const door of LOCKED_DOORS) {
    const { x, z } = basementPosition(door.side * 2.25, door.z);
    assert.equal(walk(x, z), false);
  }
  assert.equal(POSTERS.length, 3);
  for (const poster of POSTERS) {
    const { x, z } = basementPosition(0, poster.z);
    assert.ok(walk(x, z));
    assert.ok(!LOCKED_DOORS.some((d) => d.side === poster.side && Math.abs(d.z - poster.z) < 2));
  }
});
test('six reservable seats face the lectern and have clear standing space', () => {
  assert.equal(SEATS.length, 6);
  SEATS.forEach((_, i) => {
    const seat = atriumSeatPosition(BACK_ROW, i);
    const standing = atriumSeatPosition(BACK_ROW, i, true);
    assert.equal(areaAt(seat), 'speaker');
    assert.equal(walk(seat.x, seat.z), false);
    assert.ok(walk(standing.x, standing.z));
    assert.ok(Math.sin(seat.yaw) > 0.9);
    assert.equal(hallwayGain(seat, standing), 0);
  });
  assert.equal(atriumSeatPosition(BACK_ROW, SEATS.length), null);
});
