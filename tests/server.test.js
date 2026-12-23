import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { createHallServer } from '../server/app.js';
import { loadConfig, validateConfig } from '../server/config.js';
import { canWalk, roomAt } from '../shared/layout.js';
import { hallwayGain } from '../shared/atrium.js';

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

async function testHall(t, config = loadConfig(), env = {}) {
  const server = createHallServer(config, env);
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
  return { guest, server, url };
}

const send = (guest, event, data = {}) => guest.socket.timeout(2000).emitWithAck(event, data);

test('hallway volume falls with distance in every direction and stops at five metres', () => {
  const origin = { x: 0, z: 0 };
  const gain = (x, z) => hallwayGain(origin, { x, z });
  assert.equal(gain(0, 0), 1);
  assert.equal(gain(-1.5, 0), 1);
  assert.ok(1 > gain(0, 2) && gain(0, 2) > gain(3, 0) && gain(3, 0) > gain(0, -4));
  assert.ok(gain(4.99, 0) > 0);
  assert.equal(gain(3, -4), 0);
  assert.equal(gain(0, 35), 0);
});

test(
  'hallway links follow each pair across movement, seats and room boundaries',
  { timeout: 8000 },
  async (t) => {
    const { guest, server } = await testHall(t);
    const alice = await guest('Alice'),
      bob = await guest('Bob'),
      carol = await guest('Carol');
    const nearby = (user) => server.guests.get(user.id).nearby;
    const join = (user) => send(user, 'voice:join', { roomId: null });
    const offers = [];
    bob.socket.on('voice:signal', (signal) => offers.push(signal.description.sdp));
    const offer = (sdp, linkId) =>
      alice.socket.emit('voice:signal', {
        to: bob.id,
        linkId,
        description: { type: 'offer', sdp },
      });
    await join(alice);
    bob.socket.emit('position', { x: 0, z: 13, yaw: 0 });
    await join(bob);
    assert.equal(nearby(alice).size, 0);
    offer('out of range');
    // Carol is within earshot of both, but they cannot hear one another.
    carol.socket.emit('position', { x: 0, z: 16, yaw: 0 });
    await join(carol);
    assert.deepEqual([...nearby(alice).keys()], [carol.id]);
    assert.deepEqual([...nearby(bob).keys()], [carol.id]);
    const connected = once(bob.socket, 'voice:nearby');
    alice.socket.emit('position', { x: 0, z: 14, yaw: 0 });
    const [{ id, gain, linkId }] = await connected;
    assert.equal(id, alice.id);
    assert.equal(gain, 1);
    assert.ok(nearby(alice).get(carol.id).gain < gain);
    offer('nearby', linkId);
    const left = once(bob.socket, 'voice:left');
    await send(alice, 'atrium:seat', { treeId: 'quiet-tree', index: 0 });
    assert.deepEqual((await left)[0], { id: alice.id, linkId });
    assert.deepEqual(offers, ['nearby']);
    assert.equal(nearby(alice).size, 0);
    offer('stale', linkId);
    await send(bob, 'atrium:seat', { treeId: 'quiet-tree', index: 1 });
    const next = nearby(alice).get(bob.id).linkId;
    assert.notEqual(next, linkId);
    offer('previous connection', linkId);
    offer('reconnected', next);
    const entering = once(bob.socket, 'voice:left');
    await send(alice, 'room:join', { roomId: 'a-new-day' });
    await entering;
    assert.equal(nearby(bob).size, 0);
    assert.ok((await join(alice)).error);
    await send(alice, 'voice:join');
    offer('room to hallway');
    await send(bob, 'room:join', { roomId: 'a-new-day' });
    await send(alice, 'seat:set', { seat: 0 });
    await send(bob, 'seat:set', { seat: 6 });
    assert.equal(
      hallwayGain(server.guests.get(alice.id).position, server.guests.get(bob.id).position),
      0,
    );
    assert.deepEqual((await send(bob, 'voice:join')).peers, [alice.id]);
    const roomOffer = once(bob.socket, 'voice:signal');
    offer('across room');
    await roomOffer;
    assert.deepEqual(offers, ['nearby', 'reconnected', 'across room']);
  },
);

test(
  'leaving hallway audio or disconnecting removes both ends of each link',
  { timeout: 5000 },
  async (t) => {
    const { guest, server } = await testHall(t);
    const alice = await guest('Alice'),
      bob = await guest('Bob');
    await send(alice, 'voice:join');
    await send(bob, 'voice:join');
    const left = once(alice.socket, 'voice:left');
    bob.socket.emit('voice:leave');
    assert.equal((await left)[0].id, bob.id);
    assert.equal(server.guests.get(alice.id).nearby.size, 0);
    assert.equal(server.guests.get(bob.id).nearby.size, 0);
    await send(bob, 'voice:join');
    const disconnected = once(alice.socket, 'voice:left');
    bob.socket.disconnect();
    assert.equal((await disconnected)[0].id, bob.id);
    assert.equal(server.guests.get(alice.id).nearby.size, 0);
  },
);

test('live presence, reservations, room-scoped signaling, and cleanup', async (t) => {
  const config = loadConfig();
  config.meetings[0].capacity = 2;
  const { guest, server, url } = await testHall(t, config);
  const alice = await guest('Alice'),
    bob = await guest('Bob'),
    charlie = await guest('Charlie');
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

test('Zoom passcodes come from the environment and stay out of the public config', async (t) => {
  const config = loadConfig({ ZOOM_PASSWORD_SERENITY_CIRCLE: 'private-passcode' });
  const room = config.meetings.find((meeting) => meeting.id === 'serenity-circle');
  assert.equal(room.zoomPassword, 'private-passcode');
  const { url } = await testHall(t, config);
  const published = await (await fetch(`${url}/api/config`)).text();
  assert.ok(!published.includes('private-passcode') && !published.includes('zoomPassword'));
});

test('several public origins may connect and TURN credentials expire', async (t) => {
  const { guest, url } = await testHall(t, loadConfig(), {
    APP_ORIGIN: 'https://192.0.2.1, https://hall.example.org',
    TURN_URL: 'turn:192.0.2.1:3478',
    TURN_SECRET: 'shared-secret',
  });
  const poll = (origin) =>
    fetch(`${url}/socket.io/?EIO=4&transport=polling`, { headers: { Origin: origin } });
  assert.equal((await poll('https://192.0.2.1')).status, 200);
  assert.equal((await poll('https://hall.example.org')).status, 200);
  assert.equal((await poll('https://elsewhere.example')).status, 403);

  const { sessionToken } = await guest('Alice');
  const response = await fetch(`${url}/api/rtc-config`, {
    headers: { 'X-Session-Token': sessionToken },
  });
  const turn = (await response.json()).iceServers.at(-1);
  const now = Date.now() / 1000;
  assert.ok(Number(turn.username) > now && Number(turn.username) <= now + 12 * 60 * 60);
  assert.equal(
    turn.credential,
    createHmac('sha1', 'shared-secret').update(turn.username).digest('base64'),
  );
});
