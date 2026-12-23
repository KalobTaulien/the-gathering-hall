import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createGait } from '../src/walk.js';

const FRAME = 1 / 60;
const walkFor = (gait, seconds, speed) =>
  Array.from({ length: Math.round(seconds / FRAME) }, () => gait(speed * FRAME, FRAME));
const widest = (poses, joint) => Math.max(...poses.map((pose) => Math.abs(pose.angles[joint])));

test('limbs swing while someone walks and settle when they stop', () => {
  const gait = createGait();
  const walking = walkFor(gait, 2, 3.1);
  assert.ok(widest(walking, 'LegL') > 0.4);
  assert.ok(widest(walking, 'ArmL') > 0.3);
  for (const { angles } of walking) {
    assert.equal(angles.LegL, -angles.LegR);
    assert.ok(angles.ShinL <= 0 && angles.ShinR <= 0, 'knees only bend backwards');
    assert.ok(angles.ForearmL >= 0 && angles.ForearmR >= 0, 'elbows only bend forwards');
  }
  const stopped = walkFor(gait, 2, 0).at(-1);
  assert.ok(Object.values(stopped.angles).every((angle) => Math.abs(angle) < 1e-9));
  assert.ok(Math.abs(stopped.drop) < 1e-9);
});

test('being moved across the hall does not look like a sprint', () => {
  const pose = createGait()(6, FRAME);
  assert.equal(pose.angles.LegL, 0);
});

test('the avatar model has every joint the walk cycle turns', () => {
  const glb = readFileSync(new URL('../public/models/avatar.glb', import.meta.url));
  const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  const names = new Set(nodes.map((node) => node.name));
  for (const joint of Object.keys(createGait()(0, FRAME).angles))
    assert.ok(names.has(joint), `missing ${joint}`);
});
