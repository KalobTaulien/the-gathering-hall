import { BACK_ROW, inSpeakerRoom, speakerSeat } from './basement.js';
import { floorHeight, SHOP_BENCH } from './shop.js';

export const ATRIUM_TREES = [
  { id: 'sunlit-tree', name: 'The sunlit tree', x: 0, z: 5.7 },
  { id: 'quiet-tree', name: 'The quiet tree', x: 0, z: -7 },
];
export const TREE_SEAT_COUNT = 4;
export const TREE_BENCH_RADIUS = 2;
export const HALLWAY_VOICE_RANGE = 5;
const FULL_VOLUME_DISTANCE = 1.5;

export function hallwayGain(a, b) {
  if (inSpeakerRoom(a) || inSpeakerRoom(b)) return 0;
  const distance = Math.hypot(
    a.x - b.x,
    a.z - b.z,
    floorHeight(a.x, a.z, a.basement) - floorHeight(b.x, b.z, b.basement),
  );
  if (distance <= FULL_VOLUME_DISTANCE) return 1;
  if (distance >= HALLWAY_VOICE_RANGE) return 0;
  return ((HALLWAY_VOICE_RANGE - distance) / (HALLWAY_VOICE_RANGE - FULL_VOLUME_DISTANCE)) ** 2;
}

// Seats that a guest reserves outside the meeting rooms: around the trees, and on the bench in the
// shop, whose ID takes the place of a tree's.
export function atriumSeatPosition(treeId, index, standing = false) {
  if (treeId === BACK_ROW) return speakerSeat(index, standing);
  if (treeId === SHOP_BENCH.id) {
    if (!Number.isInteger(index) || !(index in SHOP_BENCH.seats)) return null;
    return {
      x: SHOP_BENCH.x + (standing ? 0.85 : 0),
      z: SHOP_BENCH.z + SHOP_BENCH.seats[index],
      yaw: -Math.PI / 2,
    };
  }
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
