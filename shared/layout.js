import { ATRIUM_TREES, TREE_BENCH_RADIUS } from './atrium.js';
import { canWalkExtension, SHOP_DOOR, STAIR_DOOR } from './shop.js';

export const HALL = { minX: -5.8, maxX: 5.8, minZ: -20, maxZ: 22 };
export const PLAYER_RADIUS = 0.28;
// The figure who stands behind the reception desk, facing the atrium.
export const GREETER = { x: -0.75, z: -19.3 };
export const roomSign = (meeting) => (meeting.side === 'left' ? -1 : 1);
export const roomCenter = (meeting) => ({ x: roomSign(meeting) * 11.4, z: meeting.position });
export const doorPosition = (meeting) => ({ x: roomSign(meeting) * 6, z: meeting.position });
export const roomAt = (meetings, x, z) =>
  meetings.find(
    (m) =>
      Math.abs(x) > 6.1 &&
      Math.abs(x) < 17 &&
      Math.sign(x) === roomSign(m) &&
      Math.abs(z - m.position) < 5.1,
  ) || null;
export function chairPosition(meeting, index) {
  const center = roomCenter(meeting);
  // Leave the entrance-facing portion of the circle open.
  const gap = 0.8;
  const angle =
    (roomSign(meeting) < 0 ? 0 : Math.PI) +
    gap / 2 +
    (index / (meeting.capacity - 1)) * (Math.PI * 2 - gap);
  return {
    x: center.x + Math.cos(angle) * 3.1,
    z: center.z + Math.sin(angle) * 3.1,
    angle: Math.PI / 2 - angle,
  };
}
export function canWalk(meetings, openDoors, x, z) {
  const radius = PLAYER_RADIUS;
  if (z >= HALL.maxZ - radius)
    return canWalkExtension(x, z, radius, openDoors.has(STAIR_DOOR), openDoors.has(SHOP_DOOR));
  let allowed =
    x > HALL.minX + radius &&
    x < HALL.maxX - radius &&
    z > HALL.minZ + radius &&
    z < HALL.maxZ - radius;
  for (const meeting of meetings) {
    const s = roomSign(meeting),
      ax = x * s,
      dz = Math.abs(z - meeting.position);
    if (ax > 6.2 + radius && ax < 16.8 - radius && dz < 5 - radius) allowed = true;
    if (openDoors.has(meeting.id) && ax > 5.3 && ax < 6.8 && dz < 1.05 - radius) allowed = true;
  }
  if (!allowed) return false;
  // Central planters and welcome desk.
  if (ATRIUM_TREES.some((tree) => Math.hypot(x - tree.x, z - tree.z) < TREE_BENCH_RADIUS + radius))
    return false;
  if (Math.abs(x) < 2.5 + radius && z > -18.9 && z < -17.1) return false;
  if (Math.hypot(x - GREETER.x, z - GREETER.z) < 0.3 + radius) return false;
  for (const meeting of meetings) {
    if (
      Math.abs(z - meeting.position) > 5 ||
      Math.sign(x) !== roomSign(meeting) ||
      Math.abs(x) < 6.3
    )
      continue;
    for (let i = 0; i < meeting.capacity; i++) {
      const chair = chairPosition(meeting, i);
      if (Math.hypot(x - chair.x, z - chair.z) < 0.48) return false;
    }
    const c = roomCenter(meeting);
    if (Math.hypot(x - c.x, z - c.z) < 0.95) return false;
  }
  return true;
}
