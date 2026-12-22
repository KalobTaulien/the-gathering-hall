import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_LINKS } from '../shared/app-links.js';

test('the phone links to the C.A. Meeting Finder in both app stores', () => {
  assert.equal(APP_LINKS.ios, 'https://apps.apple.com/us/app/c-a-meeting-finder/id6504262893');
  assert.equal(
    APP_LINKS.android,
    'https://play.google.com/store/apps/details?id=com.caitcommittee.camobileappdemo',
  );
  for (const url of Object.values(APP_LINKS)) assert.equal(new URL(url).protocol, 'https:');
});
