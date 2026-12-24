import { canWalkBasement, BASEMENT_DOOR, BASEMENT_Y, inSpeakerRoom } from './basement.js';
// The flights run side by side. Beyond the landing the shop and basement
// share horizontal coordinates, so each position also identifies its floor.
export const STAIR_DOOR = '@stairs';
export const SHOP_DOOR = '@shop';
export const UPPER_FLOOR = 3.6;
export const SHOP_ENTRY = 33.6;
export const SHOP_END = 53.6;
export const FLIGHT_START = 25;
export const FLIGHT_LENGTH = 6;
export const SHELF_ROWS = [1.55, 1.1, 0.65];
export const SHELF_COLUMNS = 10;
export const DEPARTMENTS = [
  { id: 'keytags', name: 'Keytags', side: 1, z: 38, color: '#26635b' },
  { id: 'medallions', name: 'Medallions', side: -1, z: 38, color: '#915233' },
  { id: 'pamphlets', name: 'Pamphlets', side: 1, z: 43.3, color: '#496583' },
  { id: 'books', name: 'Books', side: -1, z: 43.3, color: '#854657' },
  { id: 'misc', name: 'Misc items', side: 1, z: 48.6, color: '#63703e' },
];

// The seating nook opposite Misc items. The middle of its bench is at x, z; visitors face +x.
export const SHOP_BENCH = {
  id: 'shop-bench',
  name: 'A seat in the shop',
  x: -5.6,
  z: 48.48,
  seats: [-0.72, 0, 0.72],
};

export function floorHeight(x, z, basement = false) {
  if (basement) return BASEMENT_Y;
  if (z >= SHOP_ENTRY) return UPPER_FLOOR;
  const progress = Math.min(1, Math.max(0, (z - FLIGHT_START) / FLIGHT_LENGTH));
  return progress * UPPER_FLOOR * (x < -1.5 ? -1 : 1);
}

export function areaAt(position) {
  if (position.basement) return inSpeakerRoom(position) ? 'speaker' : 'gallery';
  const { x, z } = position;
  if (z <= 22.15) return 'atrium';
  if (z >= SHOP_ENTRY) return 'shop';
  if (z < 31) return 'stairs';
  return x < -1.5 ? 'lower' : 'upper';
}

// Wall cases are 4.47 m wide. Keep the islands separate from the cases
// so there is a continuous browsing aisle down both sides.
const fixtures = [
  ...DEPARTMENTS.flatMap(({ side, z }) => [
    [side * 5.89, z, 0.43, 2.24],
    [side * 2.78, z, 0.605, 1.11],
  ]),
  [-5.79, SHOP_BENCH.z, 0.52, 1.77],
  [-5.885, SHOP_BENCH.z, 0.42, 2.35],
  [-2.78, 48.6, 0.74, 0.74],
  [0, 51.6, 2.25, 0.6],
  [0.48, 52.65, 0.32, 0.32],
  [4.72, 52.35, 0.77, 0.77],
  [-4.72, 52.35, 0.77, 0.77],
];

// Door swings are local. The server validates the same floor plan without
// requiring the client to send its door animations.
export function canWalkExtension(x, z, radius, openDoors = null, lower = false) {
  const open = (id) => openDoors === null || openDoors.has(id);
  if (lower && (z >= SHOP_ENTRY || x < -5))
    return canWalkBasement(x, z, radius, open(BASEMENT_DOOR));
  if (z < 22.3 + radius) return open(STAIR_DOOR) && Math.abs(x) < 1.025 - radius;
  if (z < SHOP_ENTRY - 0.16 - radius) {
    if (x < -4.5 + radius || x > 1.5 - radius) return false;
    return z < FLIGHT_START - radius || Math.abs(x + 1.5) > radius + 0.15;
  }
  if (z < SHOP_ENTRY + 0.16 + radius) {
    if (z < SHOP_ENTRY && x < -1.5) return open(BASEMENT_DOOR) && Math.abs(x + 3) < 1.025 - radius;
    return open(SHOP_DOOR) && Math.abs(x) < 1.025 - radius;
  }
  if (Math.abs(x) > 6.3 - radius || z > SHOP_END - radius) return false;
  return !fixtures.some(
    ([cx, cz, halfWidth, halfDepth]) =>
      Math.abs(x - cx) < halfWidth + radius && Math.abs(z - cz) < halfDepth + radius,
  );
}
