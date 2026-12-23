import { floorHeight } from './shop.js';

export const ATRIUM_TREES = [
  { id: 'sunlit-tree', name: 'The sunlit tree', x: 0, z: 5.7 },
  { id: 'quiet-tree', name: 'The quiet tree', x: 0, z: -7 },
];
export const TREE_SEAT_COUNT = 4;
export const TREE_BENCH_RADIUS = 2;
export const HALLWAY_VOICE_RANGE = 5;
const FULL_VOLUME_DISTANCE = 1.5;

export function hallwayGain(a, b) {
  const distance = Math.hypot(a.x - b.x, a.z - b.z, floorHeight(a.x, a.z) - floorHeight(b.x, b.z));
  if (distance <= FULL_VOLUME_DISTANCE) return 1;
  if (distance >= HALLWAY_VOICE_RANGE) return 0;
  return ((HALLWAY_VOICE_RANGE - distance) / (HALLWAY_VOICE_RANGE - FULL_VOLUME_DISTANCE)) ** 2;
}

export function atriumSeatPosition(treeId, index, standing = false) {
  const tree = ATRIUM_TREES.find((item) => item.id === treeId);
  if (!tree || !Number.isInteger(index) || index < 0 || index >= TREE_SEAT_COUNT) return null;
  const angle = Math.PI / 2 - (index * Math.PI) / 2;
  const radius = standing ? 2.55 : 1.7;
  return {
    x: tree.x + Math.cos(angle) * radius,
    z: tree.z + Math.sin(angle) * radius,
    yaw: -angle - Math.PI / 2,
  };
}
