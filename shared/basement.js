// Local +Z runs along the gallery, local -Z points towards the lectern.
// The stair door faces world +Z. The shop sits directly above this junction.
export const BASEMENT_DOOR = '@basement';
export const BACK_ROW = 'speaker-back-row';
export const BASEMENT_Y = -3.6;
export const JUNCTION = { x: -3, z: 36 };
export const GALLERY_START = 2;
export const GALLERY_END = GALLERY_START + 25;
export const ROOM_ENTRY = -2.1;
export const ROWS = [-5, -6.65, -8.3, -9.95];
export const SEATS = [-3.35, -2.28, -1.21, 1.21, 2.28, 3.35];
// Stagger the back row towards the centre aisle for a clear view between listeners.
export const seatXs = ROWS.map((_, row) =>
  SEATS.map((x) => (row === 0 ? x - Math.sign(x) * 0.32 : x)),
);
export const LOCKED_DOORS = [
  { side: -1, z: 6, name: 'B01' },
  { side: 1, z: 13.5, name: 'B02' },
  { side: -1, z: 20, name: 'B03' },
  { side: 0, z: GALLERY_END, name: 'B04' },
];

export function basementPosition(x, z, yaw = 0) {
  return { x: JUNCTION.x + z, z: JUNCTION.z - x, yaw: Math.PI / 2 + yaw, basement: true };
}
export function inSpeakerRoom(position) {
  return position?.basement === true && position.x < JUNCTION.x + ROOM_ENTRY;
}
export function speakerSeat(index, standing = false) {
  if (!Number.isInteger(index) || index < 0 || index >= SEATS.length) return null;
  const x = seatXs[0][index],
    z = ROWS[0] + (standing ? 0.86 : 0);
  return basementPosition(x, z, Math.atan2(x, 13.35 + z));
}
export function canWalkBasement(worldX, worldZ, radius, doorOpen) {
  const x = JUNCTION.z - worldZ,
    z = worldX - JUNCTION.x;
  if (z < ROOM_ENTRY - radius - 0.1) {
    if (Math.abs(x) > 5.6 - radius || z < -11.85 + radius) return false;
    return !ROWS.some(
      (row, i) =>
        Math.abs(z - row) < 0.45 + radius &&
        seatXs[i].some((seat) => Math.abs(x - seat) < 0.39 + radius),
    );
  }
  if (z < ROOM_ENTRY + radius + 0.1) return Math.abs(x) < 1.86 - radius;
  if (
    LOCKED_DOORS.some(
      (d) => d.side && d.side * x > 2.25 - 0.35 - radius && Math.abs(z - d.z) < 1 + radius,
    )
  )
    return false;
  if (z > GALLERY_END - radius - 0.35 || x < -2.25 + radius) return false;
  if (x > 2.25 - radius) return doorOpen && Math.abs(z) < 1.025 - radius && x <= 2.4;
  return true;
}
