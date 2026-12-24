import { test, expect } from '@playwright/test';
import { recordSounds, TILE_STEP, WOOD_STEP } from './sounds.js';

test.use({ viewport: { width: 1280, height: 850 }, deviceScaleFactor: 0.8 });

test('walk both flights, browse the shop, inspect the pieces and return to the atrium', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await recordSounds(page);
  // Give the browser a voice, and note what is said instead of saying it.
  await page.addInitScript(() => {
    window.__spoken = [];
    speechSynthesis.getVoices = () => [{ name: 'Test', lang: 'en-US' }];
    speechSynthesis.speak = (line) => window.__spoken.push(line.text);
  });
  const button = (name) => page.getByRole('button', { name });
  const shot = (name) => page.screenshot({ path: 'test-results/shop-' + name + '.png' });
  const walkUntil = async (locator, key = 'w') => {
    await page.keyboard.down('Shift');
    await page.keyboard.down(key);
    try {
      await expect(locator).toBeVisible({ timeout: 80000 });
    } finally {
      await page.keyboard.up(key);
      await page.keyboard.up('Shift');
    }
  };
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('Taylor');
  await button('Enter the hall').click();
  await button(/C.A. Shop.*stairs/).click();
  await expect(button(/Open Shop stairs/)).toBeVisible();
  await shot('door');
  await page.keyboard.press('e');
  await walkUntil(page.getByRole('heading', { name: 'Shop stairs' }));
  await shot('stairs');
  await button(/↓ Lower stairs/).click();
  await walkUntil(page.getByRole('heading', { name: 'Lower level' }));
  await expect(button(/Lower level · Locked/)).toBeVisible();
  await page.keyboard.press('e');
  await expect(page.getByText('The lower level is locked.')).toBeVisible();
  await shot('locked');
  await walkUntil(button(/↑ Shop stairs/), 's');
  await button(/↑ Shop stairs/).click();
  await walkUntil(button(/Open C.A. Shop/));
  await shot('landing');
  await page.keyboard.press('e');
  await walkUntil(button('Shop guide'));
  await page.waitForTimeout(850);
  await shot('overview');
  // Steps sound on the atrium's tile, then on wood all the way up to the shop.
  const steps = (await page.evaluate(() => window.__sounds)).filter((sound) =>
    [TILE_STEP, WOOD_STEP].includes(sound),
  );
  expect(steps.filter((step, i) => step !== steps[i - 1])).toEqual([TILE_STEP, WOOD_STEP]);
  const go = async (name) => {
    await button('Shop guide').click();
    await page.getByRole('dialog').getByRole('button', { name }).click();
  };
  await go(/Keytags/);
  await expect(button(/Pickup · \d+ Year Keytag/)).toBeVisible();
  await shot('shelves');
  await page.keyboard.press('e');
  const pickup = page.getByRole('dialog', { name: /Pickup/ });
  await expect(pickup).toBeVisible();
  await expect(pickup.getByRole('link', { name: 'View on Shopify' })).toHaveAttribute(
    'href',
    /^https:\/\/shop\.ca\.org\/products\//,
  );
  await button('Pause spin').click();
  await page.waitForTimeout(1550);
  await shot('pickup');
  await button('Spin').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.mouse.move(196, 290);
  await page.mouse.down();
  await page.mouse.move(118, 290);
  await page.mouse.up();
  await expect(pickup.getByRole('button', { name: 'Spin', exact: true })).toBeVisible();
  await shot('portrait');
  await page.keyboard.press('Escape');
  await expect(pickup).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 850 });
  await go('Medallions');
  await expect(button(/Pickup · .+ Recovery Medallion/)).toBeVisible();
  await go('Pamphlets');
  await expect(button(/Pickup · /)).toBeVisible();
  await go('Books');
  // The guide faces the middle shelf, which has no books yet and no samples in their place.
  await expect(button(/Pickup · /)).toHaveCount(0);
  await shot('books');
  // Step sideways from the bookcase to the seating nook, sit, and get up again.
  await walkUntil(button('E Sit'), 'a');
  const bench = page.getByRole('region', { name: 'Shop bench controls' });
  await page.keyboard.press('e');
  await expect(bench).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A seat in the shop' })).toBeVisible();
  await shot('bench');
  // Reading works here just as it does under the trees.
  await page.keyboard.press('e');
  const reading = page.getByRole('dialog', { name: 'A quiet moment, a good book.' });
  await expect(reading).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reading).toHaveCount(0);
  await expect(bench).toBeVisible();
  await bench.getByRole('button', { name: 'Stand up' }).click();
  await expect(bench).toHaveCount(0);
  await expect(button('E Sit')).toHaveCount(0);
  await go('Misc items');
  await expect(button('Pickup · Gift box preview')).toBeVisible();
  // Samples are not for sale, so they have no link.
  await page.keyboard.press('e');
  await expect(pickup).toBeVisible();
  await expect(pickup.getByRole('link')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(pickup).toHaveCount(0);
  await go('Shopkeeper');
  await shot('counter');
  await walkUntil(button('E Say hello'));
  await page.keyboard.press('e');
  expect(await page.evaluate(() => window.__spoken)).toEqual(['Hello there.']);
  await go('Stairs to atrium');
  await walkUntil(button('Back to atrium'));
  await walkUntil(page.getByRole('heading', { name: 'Make yourself at home, Taylor.' }));
  expect(errors).toEqual([]);
});
