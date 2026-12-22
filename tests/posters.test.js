import test from 'node:test';
import assert from 'node:assert/strict';
import { POSTERS } from '../shared/posters.js';

test('the Steps poster is first (left) and the Traditions poster second (right)', () => {
  assert.deepEqual(
    POSTERS.map((poster) => poster.id),
    ['steps', 'traditions'],
  );
  assert.equal(POSTERS[0].title, 'The Twelve Steps of Cocaine Anonymous');
  assert.equal(POSTERS[1].title, 'The Twelve Traditions of Cocaine Anonymous');
});

test('each poster carries all twelve numbered statements', () => {
  for (const poster of POSTERS) {
    assert.equal(poster.items.length, 12, poster.id);
    for (const item of poster.items) assert.ok(item.trim().length > 20, item);
  }
  assert.match(POSTERS[0].items[0], /^We admitted we were powerless over cocaine/);
  assert.match(POSTERS[0].items[11], /in all our affairs\.$/);
  assert.match(POSTERS[1].items[0], /^Our common welfare should come first/);
  assert.match(POSTERS[1].items[11], /principles before personalities\.$/);
});
