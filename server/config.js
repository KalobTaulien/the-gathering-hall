import { readFileSync } from 'node:fs';

export function validateConfig(config) {
  if (
    !config ||
    typeof config.hallName !== 'string' ||
    !config.hallName.trim() ||
    config.hallName.length > 80 ||
    !Array.isArray(config.meetings) ||
    !config.meetings.length
  )
    throw new Error('Provide hallName and at least one meeting.');
  const ids = new Set();
  const pinKeys = new Set();
  for (const meeting of config.meetings) {
    if (
      !meeting ||
      typeof meeting.id !== 'string' ||
      !/^[a-z0-9-]{1,64}$/.test(meeting.id) ||
      ids.has(meeting.id)
    )
      throw new Error('Meeting IDs must be unique lowercase slugs.');
    ids.add(meeting.id);
    if (
      typeof meeting.adminPinEnv !== 'string' ||
      !/^ADMIN_PIN_[A-Z0-9_]+$/.test(meeting.adminPinEnv) ||
      pinKeys.has(meeting.adminPinEnv)
    )
      throw new Error(`Provide a unique ADMIN_PIN_ environment key for ${meeting.id}.`);
    pinKeys.add(meeting.adminPinEnv);
    if (typeof meeting.name !== 'string' || !meeting.name.trim() || meeting.name.length > 80)
      throw new Error(`Invalid name for ${meeting.id}.`);
    if (
      !['left', 'right'].includes(meeting.side) ||
      !Number.isFinite(meeting.position) ||
      Math.abs(meeting.position) > 14
    )
      throw new Error(`Invalid room placement for ${meeting.id}.`);
    if (!Number.isInteger(meeting.capacity) || meeting.capacity < 2 || meeting.capacity > 16)
      throw new Error(`Capacity for ${meeting.id} must be 2–16.`);
    if (
      meeting.zoomId != null &&
      (typeof meeting.zoomId !== 'string' || !/^\d{9,11}$/.test(meeting.zoomId))
    )
      throw new Error(`Zoom ID for ${meeting.id} must be a 9–11 digit string or null.`);
    for (const field of ['subtitle', 'description', 'format', 'schedule', 'zoomPassword'])
      if (meeting[field] != null && typeof meeting[field] !== 'string')
        throw new Error(`${field} for ${meeting.id} must be text.`);
    if (!/^#[0-9a-f]{6}$/i.test(meeting.color)) throw new Error(`Invalid color for ${meeting.id}.`);
    if (!Array.isArray(meeting.members))
      throw new Error(`members for ${meeting.id} must be an array.`);
    if (!Array.isArray(meeting.tags) || meeting.tags.some((tag) => typeof tag !== 'string'))
      throw new Error(`tags for ${meeting.id} must be strings.`);
    for (const other of config.meetings) {
      if (
        other !== meeting &&
        other.side === meeting.side &&
        Math.abs(other.position - meeting.position) < 11
      )
        throw new Error(`Rooms ${meeting.id} and ${other.id} overlap.`);
    }
  }
  return config;
}

function readPin(env, key) {
  const pin = env[key] ?? '';
  if (typeof pin !== 'string' || (pin && !/^\d{6}$/.test(pin)))
    throw new Error(`${key} must be exactly six digits.`);
  return pin;
}

// PINs and Zoom passcodes belong in the environment because the meetings file is public.
export function loadConfig(env = process.env) {
  const config = validateConfig(
    JSON.parse(readFileSync(new URL('../config/meetings.json', import.meta.url), 'utf8')),
  );
  config.moderatorPin = readPin(env, 'MODERATOR_PIN');
  for (const meeting of config.meetings) {
    meeting.adminPin = readPin(env, meeting.adminPinEnv);
    if (config.moderatorPin && config.moderatorPin === meeting.adminPin)
      throw new Error('MODERATOR_PIN must be different from the room PINs.');
    const key = `ZOOM_PASSWORD_${meeting.id.toUpperCase().replaceAll('-', '_')}`;
    if (env[key]) meeting.zoomPassword = env[key];
  }
  return config;
}
export function publicMeeting(meeting, members = []) {
  const {
    adminPin,
    adminPinEnv,
    zoomPassword,
    members: configuredMembers,
    ...publicFields
  } = meeting;
  return { ...publicFields, members, memberCount: members.length };
}
