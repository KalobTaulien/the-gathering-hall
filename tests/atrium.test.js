import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { createHallServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { ATRIUM_TREES, TREE_SEAT_COUNT, atriumSeatPosition } from '../shared/atrium.js';
import { canWalk } from '../shared/layout.js';

test('the reading catalog contains all 31 official PDF links with unique IDs', () => {
  const library = JSON.parse(
    readFileSync(new URL('../config/reading-library.json', import.meta.url)),
  );
  assert.equal(library.documents.length, 31);
  assert.equal(new Set(library.documents.map((document) => document.id)).size, 31);
  assert.equal(new Set(library.documents.map((document) => document.url)).size, 31);
  assert.equal(library.sourceUrl, 'https://www.aa.org/the-big-book');
  for (const document of library.documents) {
    const url = new URL(document.url);
    assert.equal(url.origin, 'https://www.aa.org');
    assert.match(url.pathname, /^\/sites\/default\/files\/\d{4}-\d{2}\/en_bigbook_.+\.pdf$/);
    assert.ok(document.title && document.section && document.pages);
  }
});

test('tree seats surround both trees and standing always clears the bench collision', () => {
  const { meetings } = loadConfig();
  for (const tree of ATRIUM_TREES) {
    for (let index = 0; index < TREE_SEAT_COUNT; index++) {
      const seated = atriumSeatPosition(tree.id, index);
      const standing = atriumSeatPosition(tree.id, index, true);
      assert.equal(canWalk(meetings, new Set(), seated.x, seated.z), false);
      assert.equal(canWalk(meetings, new Set(), standing.x, standing.z), true);
      assert.ok(Number.isFinite(seated.yaw));
    }
  }
  assert.equal(atriumSeatPosition('missing-tree', 0), null);
  for (const index of [-1, 4, 1.5, '1', null])
    assert.equal(atriumSeatPosition('sunlit-tree', index), null);
});

test('tree seats are exclusive, visible to guests, and released on standing, room entry, or disconnect', async (t) => {
  const server = createHallServer(loadConfig(), {});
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
    const result = await socket.timeout(2000).emitWithAck('hall:enter', { name });
    return { socket, id: result.id };
  };
  const alice = await guest('Alice'),
    bob = await guest('Bob');
  const send = (guest, event, data = {}) => guest.socket.timeout(2000).emitWithAck(event, data);
  const place = { treeId: 'sunlit-tree', index: 0 };
  assert.match(
    (await send(alice, 'atrium:seat', { treeId: 'no-tree', index: 0 })).error,
    /not exist/,
  );
  assert.match((await send(alice, 'atrium:seat', { ...place, index: 4 })).error, /not exist/);
  assert.match((await send(alice, 'atrium:seat', {})).error, /not exist/);
  const presence = once(bob.socket, 'presence');
  assert.deepEqual(await send(alice, 'atrium:seat', { ...place, readingId: 'not-broadcast' }), {
    ok: true,
  });
  const seen = (await presence)[0].guests.find((guest) => guest.id === alice.id);
  assert.deepEqual(seen.atriumSeat, place);
  assert.equal('readingId' in seen, false);
  assert.equal('sessionToken' in seen, false);
  assert.deepEqual(seen.position, atriumSeatPosition(place.treeId, place.index));
  assert.match((await send(bob, 'atrium:seat', place)).error, /Someone is sitting/);
  assert.deepEqual(await send(alice, 'atrium:seat', place), { ok: true });
  alice.socket.emit('position', { x: 4, z: 19, yaw: 0 });
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.deepEqual(server.guests.get(alice.id).position, seen.position);
  await send(alice, 'atrium:seat', { treeId: null });
  assert.deepEqual(
    server.guests.get(alice.id).position,
    atriumSeatPosition(place.treeId, place.index, true),
  );
  assert.deepEqual(await send(bob, 'atrium:seat', place), { ok: true });
  assert.deepEqual(await send(alice, 'atrium:seat', { treeId: 'quiet-tree', index: 0 }), {
    ok: true,
  });
  await send(bob, 'room:join', { roomId: 'a-new-day' });
  assert.equal(server.guests.get(bob.id).atriumSeat, null);
  assert.match((await send(bob, 'atrium:seat', place)).error, /Return to the atrium/);
  assert.deepEqual(await send(alice, 'atrium:seat', place), { ok: true });
  alice.socket.disconnect();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await send(bob, 'room:leave');
  assert.deepEqual(await send(bob, 'atrium:seat', place), { ok: true });
});
