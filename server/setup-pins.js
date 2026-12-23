import { randomInt } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import dotenv from 'dotenv';
import { loadConfig } from './config.js';

// Provision each role once. Keep the codes across restarts and out of source control.
const path = process.argv[2] || '.env';
dotenv.config({ path, quiet: true });
const { meetings, moderatorPin } = loadConfig();
const pins = new Map(meetings.map((meeting) => [meeting.adminPinEnv, meeting.adminPin]));
pins.set('MODERATOR_PIN', moderatorPin);
const used = new Set(pins.values());
const lines = [];
for (const [key, value] of pins) {
  if (value) continue;
  let pin;
  do {
    pin = String(randomInt(1_000_000)).padStart(6, '0');
  } while (used.has(pin));
  used.add(pin);
  lines.push(`${key}=${pin}`);
}
if (lines.length) {
  appendFileSync(path, `\n${lines.join('\n')}\n`, { mode: 0o600 });
  console.log(`Generated missing moderation PINs in ${path}.`);
}
