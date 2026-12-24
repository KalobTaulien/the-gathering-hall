import { test, expect } from '@playwright/test';
import { POSTERS } from '../../src/gallery.js';

test.use({ viewport: { width: 1360, height: 880 }, deviceScaleFactor: 0.75 });
test('descend to the speaker, sit, read three posters and return via the stairs', async ({
  page,
}) => {
  test.setTimeout(330000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // No recording needed. Simulate one arriving after the listener sits down.
  let available = false;
  await page.route('**/api/speaker', (route) =>
    route.fulfill({ json: available ? { version: 3, elapsed: 42000 } : { version: null } }),
  );
  await page.addInitScript(() => {
    window.Audio = class {
      duration = 180;
      set src(url) {
        window.speaker = this;
        this.url = url;
        queueMicrotask(() => this.onloadedmetadata?.());
      }
      play() {
        this.playing = true;
        return Promise.resolve();
      }
      pause() {
        this.playing = false;
      }
      removeAttribute() {}
      load() {}
    };
  });
  const button = (name) => page.getByRole('button', { name });
  const shot = (name) => page.screenshot({ path: 'test-results/lower-' + name + '.png' });
  const walk = async (locator, key = 'w') => {
    await page.keyboard.down('Shift');
    await page.keyboard.down(key);
    try {
      await expect(locator).toBeVisible({ timeout: 100000 });
    } finally {
      await page.keyboard.up(key);
      await page.keyboard.up('Shift');
    }
  };
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('Alex');
  await button('Enter the hall').click();
  await button(/C.A. Shop.*stairs/i).click();
  await button(/Open Shop stairs/).click();
  await walk(button(/↓ Lower stairs/));
  await button(/↓ Lower stairs/).click();
  await walk(page.getByRole('heading', { name: 'Lower level' }));
  await shot('door');
  await button(/Open Lower level/).click();
  await walk(button('Gallery'));
  await shot('junction');
  await button('Join hallway audio').click();
  await expect(button('Disconnect hallway audio')).toBeVisible();
  await button('Speaker meeting').click();
  await expect(page.getByText('Hallway audio paused')).toBeVisible();
  await expect(button('Disconnect hallway audio')).toHaveCount(0);
  await shot('room');
  await button('Sit in back row').first().click();
  await expect(button('Stand up')).toBeVisible();
  await shot('seated');
  await expect(page.getByRole('region', { name: 'Tree bench controls' })).toHaveCount(0);
  available = true;
  await expect(button('Mute speaker')).toBeVisible({ timeout: 20000 });
  expect(await page.evaluate(() => window.speaker.currentTime)).toBeCloseTo(42, 0);
  await button('Mute speaker').click();
  expect(await page.evaluate(() => window.speaker.muted)).toBe(true);
  await button('Unmute speaker').click();
  await button('Stand up').click();
  await button('Leave meeting').click();
  await expect(button('Disconnect hallway audio')).toBeVisible();
  expect(await page.evaluate(() => window.speaker.playing)).toBe(false);
  await shot('gallery');
  await walk(button('B04 · Locked'));
  await page.keyboard.press('e');
  await expect(page.getByText('This door is locked.')).toBeVisible();
  await shot('end');

  for (const poster of POSTERS) {
    await button('Gallery').click();
    await page.getByRole('dialog').getByRole('button', { name: poster.title }).click();
    await expect(button('Read ' + poster.title)).toBeVisible();
    await shot(poster.id);
    await page.keyboard.press('e');
    const reader = page.getByRole('dialog', { name: poster.title });
    await expect(reader).toBeVisible();
    for (const [name, url] of poster.links)
      await expect(reader.getByRole('link', { name })).toHaveAttribute('href', url);
    await page.waitForTimeout(520);
    await shot(poster.id + '-open');
    if (poster.id === 'finder') {
      await page.setViewportSize({ width: 390, height: 844 });
      await shot('mobile');
      await page.setViewportSize({ width: 1360, height: 880 });
    }
    await page.keyboard.press('Escape');
    await expect(reader).toHaveCount(0);
  }
  await button('Stairs to atrium').click();
  await walk(page.getByRole('heading', { name: 'Lower level' }));
  await walk(button(/↑ Shop stairs/));
  expect(errors).toEqual([]);
});
