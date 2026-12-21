import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { createHallServer } from '../server/app.js';
import { loadConfig, validateConfig } from '../server/config.js';
import { canWalk, roomAt } from '../shared/layout.js';

test('configuration rejects overlapping rooms and malformed Zoom IDs', () => {
  const config = loadConfig();
  assert.equal(config.meetings.length, 6);
  const invalid = structuredClone(config);
  invalid.meetings[1].zoomId = 'not-a-meeting';
  assert.throws(() => validateConfig(invalid), /Zoom ID/);
  const overlapping = structuredClone(config);
  overlapping.meetings[2].position = 11;
  assert.throws(() => validateConfig(overlapping), /overlap/);
});

test('walking respects closed doors, walls, furniture, and open doorways', () => {
  const { meetings } = loadConfig();
  assert.equal(canWalk(meetings, new Set(), -6, 12), false);
  assert.equal(canWalk(meetings, new Set(['a-new-day']), -6, 12), true);
  assert.equal(canWalk(meetings, new Set(['a-new-day']), -6, 14), false);
  assert.equal(canWalk(meetings, new Set(), 0, 5.7), false);
  assert.equal(canWalk(meetings, new Set(), 0, 24), false);
  assert.equal(roomAt(meetings, -7.2, 12)?.id, 'a-new-day');
  assert.equal(roomAt(meetings, 0, 12), null);
});

test('live presence, reservations, room-scoped signaling, and cleanup', async (t) => {
  const config = loadConfig();
  config.meetings[0].capacity = 2;
  const server = createHallServer(config, {});
  await new Promise((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await new Promise((resolve) => server.io.close(resolve));
  });
  const guest = async (name) => {
    const socket = connect(url, { transports: ['websocket'], forceNew: true });
    clients.push(socket);
    await once(socket, 'connect');
    const session = await socket.timeout(2000).emitWithAck('hall:enter', { name });
    return { socket, ...session };
  };
  const alice = await guest('Alice'),
    bob = await guest('Bob'),
    charlie = await guest('Charlie');
  const send = (guest, event, data = {}) => guest.socket.timeout(2000).emitWithAck(event, data);
  assert.deepEqual(await send(alice, 'room:join', { roomId: 'a-new-day' }), { ok: true });
  await send(bob, 'room:join', { roomId: 'a-new-day' });
  assert.match((await send(charlie, 'room:join', { roomId: 'a-new-day' })).error, /full/);
  assert.deepEqual(await send(alice, 'seat:set', { seat: 0 }), { ok: true });
  assert.match((await send(bob, 'seat:set', { seat: 0 })).error, /already/);
  assert.deepEqual(await send(bob, 'seat:set', { seat: 1 }), { ok: true });
  assert.deepEqual((await send(alice, 'voice:join')).peers, []);
  assert.deepEqual((await send(bob, 'voice:join')).peers, [alice.id]);
  const signal = once(bob.socket, 'voice:signal');
  alice.socket.emit('voice:signal', {
    to: bob.id,
    description: { type: 'offer', sdp: 'test-offer' },
  });
  assert.equal((await signal)[0].from, alice.id);
  await send(charlie, 'room:join', { roomId: 'one-step-at-a-time' });
  await send(charlie, 'voice:join');
  let leaked = false;
  charlie.socket.on('voice:signal', () => {
    leaked = true;
  });
  alice.socket.emit('voice:signal', {
    to: charlie.id,
    description: { type: 'offer', sdp: 'must-not-leave-room' },
  });
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(leaked, false);
  const publicResponse = await fetch(`${url}/api/config`).then((response) => response.json());
  assert.equal(publicResponse.meetings[0].memberCount, 2);
  assert.equal('zoomPassword' in publicResponse.meetings[1], false);
  assert.equal('sessionToken' in publicResponse.meetings[0].members[0], false);
  assert.equal((await fetch(`${url}/api/rtc-config`)).status, 401);
  assert.equal(
    (await fetch(`${url}/api/rtc-config`, { headers: { 'X-Session-Token': alice.sessionToken } }))
      .status,
    200,
  );
  const voiceLeft = once(bob.socket, 'voice:left');
  await send(alice, 'room:leave');
  assert.equal((await voiceLeft)[0].id, alice.id);
  assert.equal(server.guests.get(alice.id).voice, false);
  assert.equal(server.guests.get(alice.id).seat, null);
  assert.deepEqual(await send(charlie, 'room:join', { roomId: 'a-new-day' }), { ok: true });
  bob.socket.disconnect();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(server.guests.has(bob.id), false);
});

test('Zoom signing is limited to configured meetings and admitted guests', async (t) => {
  const config = loadConfig();
  config.meetings[1].demo = false;
  config.meetings[1].zoomPassword = 'test-room-passcode';
  const server = createHallServer(config, {
    ZOOM_CLIENT_ID: 'test-client',
    ZOOM_CLIENT_SECRET: 'test-secret-for-functional-verification',
  });
  await new Promise((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  const socket = connect(url, { transports: ['websocket'] });
  t.after(async () => {
    socket.disconnect();
    await new Promise((resolve) => server.io.close(resolve));
  });
  await once(socket, 'connect');
  const session = await socket.timeout(2000).emitWithAck('hall:enter', { name: 'Test guest' });
  const request = (meetingId) =>
    fetch(`${url}/api/zoom/signature`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': session.sessionToken },
      body: JSON.stringify({ meetingId }),
    });
  assert.equal((await request('serenity-circle')).status, 403);
  await socket.timeout(2000).emitWithAck('room:join', { roomId: 'serenity-circle' });
  const response = await request('serenity-circle');
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.meetingNumber, config.meetings[1].zoomId);
  assert.equal(payload.password, 'test-room-passcode');
  assert.equal(typeof payload.signature, 'string');
  assert.match((await socket.timeout(2000).emitWithAck('voice:join', {})).error, /voice rooms/);
  assert.equal((await request('not-configured')).status, 403);
});
