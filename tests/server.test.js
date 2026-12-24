import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { createHallServer } from '../server/app.js';
import { loadConfig, validateConfig } from '../server/config.js';
import { canWalk, roomAt } from '../shared/layout.js';
import { hallwayGain } from '../shared/atrium.js';
import { SHIRT_COLORS } from '../shared/avatar.js';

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
  assert.equal(canWalk(meetings, new Set(), 0, 22.15), false);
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

test('hallway audio follows visitors upstairs and accounts for elevation between flights', async (t) => {
  const { guest, server } = await testHall(t);
  const arrive = async (name, x, z) => {
    const person = await guest(name);
    person.socket.emit('position', { x, z, yaw: 0 });
    await send(person, 'voice:join', { roomId: null });
    const state = server.guests.get(person.id);
    assert.deepEqual(state.position, { x, z, yaw: 0 });
    return state;
  };
  const above = await arrive('Up', 0, 30);
  const below = await arrive('Down', -3, 30);
  assert.equal(above.nearby.has(below.id), false);
  const first = await arrive('First', 0, 40);
  const second = await arrive('Second', 1, 40);
  assert.equal(first.nearby.get(second.id).gain, 1);
});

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

const roomId = 'a-new-day';
const pin = '012345';
const chairConfig = () =>
  loadConfig({ ADMIN_PIN_A_NEW_DAY: pin, ADMIN_PIN_SERENITY_CIRCLE: '654321' });
const claim = (guest, code = pin) => send(guest, 'chair:claim', { roomId, pin: code });
const moderate = (chair, target, action) =>
  send(chair, 'chair:moderate', { roomId, targetId: target.id, action });

test('room PINs stay private, preserve zeroes and limit guesses across connections', async (t) => {
  for (const invalid of ['12345', '1234567', '12345x', 123456]) {
    assert.throws(() => loadConfig({ ADMIN_PIN_A_NEW_DAY: invalid }), /six digits/);
  }
  const { guest, url } = await testHall(t, chairConfig());
  const alice = await guest('Alice');
  const bob = await guest('Bob');
  assert.ok((await claim(alice)).error);
  const presence = once(alice.socket, 'presence');
  await send(alice, 'room:join', { roomId });
  for (const output of [
    JSON.stringify((await presence)[0]),
    await (await fetch(url + '/api/config')).text(),
  ]) {
    assert.doesNotMatch(output, /adminPin|ADMIN_PIN|012345|654321/);
  }
  for (const code of ['654321', 12345, null, '', '000000'])
    assert.match((await claim(alice, code)).error, /Incorrect/);
  alice.socket.disconnect();
  await send(bob, 'room:join', { roomId });
  assert.match((await claim(bob)).error, /Too many/);
});

test(
  'only the current chair can moderate other members of the same room',
  { timeout: 8000 },
  async (t) => {
    const { guest, server } = await testHall(t, chairConfig());
    const alice = await guest('Alice');
    const bob = await guest('Bob');
    const other = await guest('Bob');
    await send(alice, 'room:join', { roomId });
    await send(bob, 'room:join', { roomId });
    await send(other, 'room:join', { roomId: 'serenity-circle' });
    // Wait until Bob has received the earlier room updates.
    await send(bob, 'room:join', { roomId });
    const claimed = once(bob.socket, 'presence');
    assert.ok((await claim(alice)).ok);
    assert.equal((await claimed)[0].guests.find((g) => g.id === alice.id).chairperson, true);
    assert.ok((await claim(bob)).error);
    assert.ok((await moderate(bob, alice, 'kick')).error);
    assert.ok((await moderate(alice, other, 'kick')).error);
    assert.ok((await moderate(alice, alice, 'kick')).error);
    assert.ok((await moderate(alice, bob, 'force-mute')).error);
    await send(bob, 'voice:join', { roomId });
    await send(bob, 'seat:set', { seat: 1 });
    const target = server.guests.get(bob.id);
    bob.socket.emit('voice:mute', { muted: false });
    await send(bob, 'room:join', { roomId });
    const requested = once(bob.socket, 'voice:request');
    assert.ok((await moderate(alice, bob, 'ask-mute')).ok);
    assert.equal((await requested)[0].action, 'ask-mute');
    assert.equal(target.muted, false);
    assert.ok((await moderate(alice, bob, 'force-mute')).ok);
    assert.equal(target.muted, true);
    assert.equal(target.forceMuted, true);
    bob.socket.emit('voice:leave');
    await send(bob, 'voice:join', { roomId });
    bob.socket.emit('voice:mute', { muted: false });
    await send(bob, 'room:join', { roomId });
    assert.equal(target.muted, true);
    assert.ok((await moderate(alice, bob, 'unmute')).error);
    const unmute = once(bob.socket, 'voice:request');
    assert.ok((await moderate(alice, bob, 'ask-unmute')).ok);
    assert.deepEqual((await unmute)[0], { roomId, chairId: alice.id, action: 'ask-unmute' });
    assert.equal(target.muted, true);
    assert.equal(target.forceMuted, false);
    const kicked = once(bob.socket, 'room:kicked');
    const left = once(alice.socket, 'voice:left');
    assert.ok((await moderate(alice, bob, 'kick')).ok);
    assert.equal((await kicked)[0].roomId, roomId);
    assert.equal((await left)[0].id, bob.id);
    assert.equal(target.roomId, null);
    assert.equal(target.seat, null);
    assert.equal(target.voice, false);
    assert.ok((await moderate(alice, bob, 'kick')).error);
    await send(bob, 'room:join', { roomId });
    await send(alice, 'room:join', { roomId: 'serenity-circle' });
    assert.ok((await moderate(alice, bob, 'kick')).error);
    assert.ok((await claim(bob)).ok);
    assert.ok((await send(alice, 'chair:claim', { roomId: 'serenity-circle', pin: '654321' })).ok);
  },
);

test('leaving or disconnecting releases the role and mute lock without opening a mic', async (t) => {
  const { guest, server } = await testHall(t, chairConfig());
  const alice = await guest('Alice');
  const bob = await guest('Bob');
  await send(alice, 'room:join', { roomId });
  await send(bob, 'room:join', { roomId });
  await send(bob, 'voice:join', { roomId });
  await claim(alice);
  await moderate(alice, bob, 'force-mute');
  await send(alice, 'room:leave');
  assert.equal(server.guests.get(bob.id).forceMuted, false);
  assert.equal(server.guests.get(bob.id).muted, true);
  await send(alice, 'room:join', { roomId });
  assert.ok((await claim(alice)).ok);
  await moderate(alice, bob, 'force-mute');
  const gone = once(server.io.sockets.sockets.get(alice.id), 'disconnect');
  alice.socket.disconnect();
  await gone;
  assert.equal(server.guests.get(bob.id).forceMuted, false);
  assert.ok((await claim(bob)).ok);
});

const moderatorPin = '081724';
const moderatorConfig = () => loadConfig({ MODERATOR_PIN: moderatorPin, ADMIN_PIN_A_NEW_DAY: pin });
const claimModerator = (guest, code = moderatorPin) =>
  send(guest, 'moderator:claim', { pin: code });
const grantChair = (actor, target, previous) =>
  send(actor, 'moderator:grant', { roomId, targetId: target.id, previousChairId: previous?.id });
const removeGuest = (actor, target, space) =>
  send(actor, 'moderator:kick', { targetId: target.id, roomId: space });

test('a separate, private moderator PIN grants a single hallway claim until disconnect', async (t) => {
  assert.throws(() => loadConfig({ MODERATOR_PIN: '1234' }), /six digits/);
  assert.throws(() => loadConfig({ MODERATOR_PIN: pin, ADMIN_PIN_A_NEW_DAY: pin }), /different/);
  const { guest, server, url } = await testHall(t, moderatorConfig());
  const first = await guest('Alex');
  const second = await guest('Taylor');
  await send(first, 'room:join', { roomId });
  assert.match((await claimModerator(first)).error, /hallway/);
  await send(first, 'room:leave');
  assert.match((await claimModerator(first, pin)).error, /Incorrect/);
  const presence = once(first.socket, 'presence');
  assert.ok((await claimModerator(first)).ok);
  const update = (await presence)[0];
  const config = await fetch(url + '/api/config').then((res) => res.json());
  assert.doesNotMatch(JSON.stringify([config, update]), /081724|moderatorPin|MODERATOR_PIN/);
  assert.equal(update.guests.filter((g) => g.moderator).length, 1);
  await send(first, 'room:join', { roomId });
  assert.ok((await claim(first)).error);
  assert.match((await claimModerator(second)).error, /already/);
  const disconnected = once(server.io.sockets.sockets.get(first.id), 'disconnect');
  first.socket.disconnect();
  await disconnected;
  assert.ok((await claimModerator(second)).ok);
});

test('moderator lockout is shared across guests and separate from room claims', async (t) => {
  const { guest } = await testHall(t, moderatorConfig());
  const first = await guest('One'),
    second = await guest('Two');
  for (let i = 0; i < 5; i++)
    assert.match((await claimModerator(first, '111111')).error, /Incorrect/);
  assert.match((await claimModerator(second)).error, /Too many/);
  await send(second, 'room:join', { roomId });
  assert.ok((await claim(second)).ok);
});

test(
  'moderator can enter full rooms, grant or transfer a chair locally, and retain rights across spaces',
  { timeout: 8000 },
  async (t) => {
    const config = moderatorConfig();
    config.meetings[0].capacity = 2;
    const { guest, server } = await testHall(t, config);
    const mod = await guest('Mod'),
      alice = await guest('Alice'),
      bob = await guest('Bob'),
      outsider = await guest('Other');
    const state = (user) => server.guests.get(user.id);
    assert.ok((await claimModerator(mod)).ok);
    await send(alice, 'room:join', { roomId });
    await send(bob, 'room:join', { roomId });
    assert.ok((await send(outsider, 'room:join', { roomId })).error);
    assert.ok((await grantChair(mod, alice)).error);
    assert.ok((await moderate(mod, bob, 'kick')).error);
    assert.ok((await send(mod, 'room:join', { roomId })).ok);
    assert.ok((await grantChair(mod, mod)).error);
    assert.ok((await grantChair(mod, outsider)).error);
    assert.ok((await grantChair(mod, alice)).ok);
    assert.ok(state(alice).chairperson);
    assert.ok(!state(mod).chairperson && state(mod).moderator);
    assert.ok((await grantChair(alice, bob, alice)).error);
    assert.ok((await moderate(alice, mod, 'kick')).error);
    assert.ok((await removeGuest(alice, mod, roomId)).error);
    assert.ok((await removeGuest(mod, mod, roomId)).error);
    await send(alice, 'voice:join', { roomId });
    await send(bob, 'voice:join', { roomId });
    assert.ok((await moderate(mod, alice, 'force-mute')).ok);
    assert.ok((await moderate(alice, bob, 'force-mute')).ok);
    assert.ok((await grantChair(mod, bob)).error);
    assert.ok((await grantChair(mod, bob, alice)).ok);
    assert.equal(state(alice).chairperson, false);
    assert.equal(state(bob).chairperson, true);
    assert.equal(state(bob).forceMuted, false);
    assert.equal(state(alice).forceMuted, true);
    assert.ok((await moderate(alice, bob, 'kick')).error);
    assert.ok((await moderate(bob, alice, 'ask-unmute')).error);
    await send(mod, 'room:join', { roomId: 'the-coffee-room' });
    assert.equal(state(alice).forceMuted, false);
    assert.equal(state(alice).muted, true);
    assert.equal(state(bob).chairperson, true);
    assert.ok((await grantChair(mod, alice, bob)).error);
    assert.ok((await moderate(mod, bob, 'kick')).error);
    await send(mod, 'room:join', { roomId });
    assert.equal(state(bob).chairperson, true);
    assert.ok((await moderate(mod, alice, 'kick')).ok);
    assert.equal(state(alice).roomId, null);
    await send(mod, 'room:leave');
    assert.equal(state(mod).moderator, true);
    assert.ok((await removeGuest(mod, bob, null)).error);
    const kicked = once(bob.socket, 'hall:kicked');
    assert.ok((await removeGuest(mod, bob, roomId)).ok);
    await kicked;
    assert.equal(state(bob), undefined);
    await send(alice, 'room:join', { roomId });
    assert.ok((await claim(alice)).ok);
  },
);

test(
  'hallway microphone requests and locks require a present moderator, with no remote unmute',
  { timeout: 8000 },
  async (t) => {
    const { guest, server } = await testHall(t, moderatorConfig());
    const mod = await guest('Taylor'),
      listener = await guest('Sam');
    const hallway = (action) =>
      send(mod, 'chair:moderate', { roomId: null, targetId: listener.id, action });
    const target = server.guests.get(listener.id);
    await send(listener, 'voice:join', { roomId: null });
    assert.ok((await hallway('force-mute')).error);
    await claimModerator(mod);
    assert.ok((await hallway('ask-unmute')).ok);
    assert.equal(target.muted, true);
    listener.socket.emit('voice:mute', { muted: false });
    await send(listener, 'room:leave');
    assert.equal(target.muted, false);
    const request = once(listener.socket, 'voice:request');
    assert.ok((await hallway('ask-mute')).ok);
    assert.equal((await request)[0].chairId, mod.id);
    assert.ok((await hallway('force-mute')).ok);
    await send(listener, 'room:leave');
    listener.socket.emit('voice:mute', { muted: false });
    await send(listener, 'room:leave');
    assert.equal(target.muted, true);
    assert.equal(target.forceMuted, true);
    await send(mod, 'room:join', { roomId });
    assert.equal(target.forceMuted, false);
    assert.equal(target.muted, true);
    assert.ok((await hallway('ask-unmute')).error);
  },
);

test('each sign-in gets a t-shirt colour that everyone sees', async (t) => {
  const { guest, server } = await testHall(t);
  const alice = await guest('Alice');
  const shirt = server.guests.get(alice.id).shirt;
  assert.ok(SHIRT_COLORS.includes(shirt));
  const seen = once(alice.socket, 'presence');
  await guest('Bob');
  assert.equal((await seen)[0].guests.find((g) => g.id === alice.id).shirt, shirt);
});

test('basement seating is exclusive and the speaker room excludes hallway voice', async (t) => {
  const { guest, server } = await testHall(t);
  const a = await guest('Listener'),
    b = await guest('Next listener');
  const place = { treeId: 'speaker-back-row', index: 2 };
  const move = (person, x, z) => person.socket.emit('position', { x, z, yaw: 0, basement: true });
  move(a, -4.8, 36);
  move(b, -4.7, 36);
  await send(a, 'voice:join');
  await send(b, 'voice:join');
  assert.ok(server.guests.get(a.id).nearby.has(b.id));
  assert.ok((await send(a, 'atrium:seat', place)).ok);
  assert.equal(server.guests.get(a.id).nearby.size, 0);
  assert.equal(server.guests.get(b.id).nearby.size, 0);
  assert.match((await send(a, 'voice:join')).error, /speaker meeting/);
  assert.match((await send(b, 'atrium:seat', place)).error, /sitting/);
  await send(a, 'atrium:seat', { treeId: null });
  assert.ok((await send(b, 'atrium:seat', place)).ok);
  assert.equal(server.guests.get(b.id).position.basement, true);
});
