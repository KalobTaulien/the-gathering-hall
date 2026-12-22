import { test, expect } from '@playwright/test';

async function enter(page, name) {
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill(name);
  await page.getByRole('button', { name: 'Enter the hall' }).click();
  await expect(
    page.getByRole('heading', { name: `Make yourself at home, ${name}.` }),
  ).toBeVisible();
}
async function visit(page, name, action = 'Enter room') {
  await page.getByRole('button', { name: 'Meetings', exact: true }).click();
  await page
    .locator('.meeting-card')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .getByRole('button', { name: action, exact: true })
    .click();
}

test('welcome, doors, walking, seating, directory, and Zoom example', async ({ page }) => {
  test.setTimeout(150_000); // software-rendered 3D scene: keep generous headroom
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'A place to pause. A place to belong.' }),
  ).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: 'test-results/welcome.png', animations: 'disabled' });
  await enter(page, 'Alex');
  await visit(page, 'A New Day', 'Go to door');
  await expect(page.getByRole('button', { name: 'E Open A New Day' })).toBeVisible();
  // Verify walking cannot cross a closed door.
  await page.keyboard.down('w');
  await page.waitForTimeout(1400);
  await page.keyboard.up('w');
  await expect(page.getByRole('region', { name: 'Meeting controls' })).toHaveCount(0);
  await page.keyboard.press('e');
  await page.keyboard.down('w');
  try {
    await expect(page.getByRole('region', { name: 'Meeting controls' })).toBeVisible({
      timeout: 15000,
    });
  } finally {
    await page.keyboard.up('w');
  }
  await expect(page.getByRole('heading', { name: 'A New Day', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Take a seat', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stand up' })).toBeVisible();
  await page.screenshot({ path: 'test-results/meeting-room.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Stand up' }).click();
  await page.getByRole('button', { name: 'Back to atrium' }).click();
  await visit(page, 'Serenity Circle');
  await page.getByRole('button', { name: 'View example Zoom screen' }).click();
  await expect(page.getByText('Example room · no live meeting attached')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Back to atrium' }).click();
  await page.getByRole('button', { name: 'Meetings', exact: true }).click();
  await page.getByRole('textbox', { name: 'Find a meeting' }).fill('no-such-room');
  await expect(page.getByText('No meetings match that search.', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: 'Find a meeting' }).fill('');
  await expect(page.getByRole('heading', { name: 'A door for everyone.' })).toBeVisible();
  await page.screenshot({ path: 'test-results/directory.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Close meeting directory' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await page.getByRole('button', { name: 'Leave the hall', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter the hall' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('two participants exchange WebRTC audio and release media on leaving', async ({ browser }) => {
  // Two software-rendered (SwiftShader) pages of the full 3D hall: allow generous headroom.
  test.setTimeout(150_000);
  const context = await browser.newContext({
    permissions: ['microphone'],
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript(() => {
    const OriginalPeer = window.RTCPeerConnection;
    window.__testPeers = [];
    window.RTCPeerConnection = class extends OriginalPeer {
      constructor(config) {
        super(config);
        window.__testPeers.push(this);
      }
    };
    window.__testStreams = [];
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (...args) => {
      const stream = await getUserMedia(...args);
      window.__testStreams.push(stream);
      return stream;
    };
  });
  const first = await context.newPage(),
    second = await context.newPage();
  await first.bringToFront();
  await enter(first, 'Audio Test A');
  await visit(first, 'A New Day');
  await first.getByRole('button', { name: 'Join room audio' }).click();
  await expect(first.getByRole('button', { name: 'Unmute microphone' })).toBeVisible({
    timeout: 15000,
  });
  await enter(second, 'Audio Test B');
  await visit(second, 'A New Day');
  await second.bringToFront();
  await second.getByRole('button', { name: 'I’d just like to listen' }).click();
  await expect(second.getByRole('button', { name: 'Unmute microphone' })).toBeVisible();
  await expect
    .poll(() => first.evaluate(() => window.__testPeers[0]?.connectionState))
    .toBe('connected');
  await expect
    .poll(() => second.evaluate(() => window.__testPeers[0]?.connectionState))
    .toBe('connected');
  expect(await first.evaluate(() => window.__testStreams[0].getAudioTracks()[0].enabled)).toBe(
    false,
  );
  await first.getByRole('button', { name: 'Unmute microphone' }).click();
  await expect(first.getByRole('button', { name: 'Microphone on' })).toBeVisible();
  expect(await first.evaluate(() => window.__testStreams[0].getAudioTracks()[0].enabled)).toBe(
    true,
  );
  await expect
    .poll(() =>
      second.evaluate(async () => {
        const stats = await window.__testPeers[0].getStats();
        return [...stats.values()]
          .filter((s) => s.type === 'inbound-rtp' && s.kind === 'audio')
          .reduce((sum, s) => sum + (s.bytesReceived || 0), 0);
      }),
    )
    .toBeGreaterThan(0);
  // A listen-only participant can start speaking without leaving or renegotiating.
  await second.bringToFront();
  await second.getByRole('button', { name: 'Unmute microphone' }).click();
  await expect(second.getByRole('button', { name: 'Microphone on' })).toBeVisible({
    timeout: 15000,
  });
  await expect
    .poll(() =>
      first.evaluate(async () => {
        const stats = await window.__testPeers[0].getStats();
        return [...stats.values()]
          .filter((s) => s.type === 'inbound-rtp' && s.kind === 'audio')
          .reduce((sum, s) => sum + (s.bytesReceived || 0), 0);
      }),
    )
    .toBeGreaterThan(0);
  await first.getByRole('button', { name: 'Back to atrium' }).click();
  await expect
    .poll(() => first.evaluate(() => window.__testStreams[0].getAudioTracks()[0].readyState))
    .toBe('ended');
  await expect
    .poll(() => second.evaluate(() => window.__testPeers[0]?.connectionState))
    .toBe('closed');
  await expect(second.locator('.member-list')).not.toContainText('Audio Test A');
  await context.close();
});

test('the Steps and Traditions posters can be read up close from inside a room', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await enter(page, 'Poster');
  await visit(page, 'A New Day', 'Enter room');
  // The posters hang on the wall to the side of the entrance; turn until one is in the crosshair.
  const hint = page.locator('.interaction-hint');
  await expect
    .poll(
      async () => {
        // Hold long enough to span a few frames: software-rendered test browsers draw only a
        // couple of frames a second in a room.
        await page.keyboard.down('ArrowLeft');
        await page.waitForTimeout(1200);
        await page.keyboard.up('ArrowLeft');
        await page.waitForTimeout(400);
        return (await hint.count()) ? await hint.innerText() : '';
      },
      { timeout: 120_000, intervals: [0] },
    )
    .toMatch(/Read the Twelve (Steps|Traditions)/);
  await page.screenshot({ path: 'test-results/room-posters.png', animations: 'disabled' });
  await page.keyboard.press('e');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(12);
  const first = await dialog.getByRole('heading').innerText();
  expect(first).toMatch(/^The Twelve (Steps|Traditions) of Cocaine Anonymous$/);
  // The other poster is one click away.
  await dialog.getByRole('button', { name: /^Read the Twelve/ }).click();
  const second = await dialog.getByRole('heading').innerText();
  expect(second).not.toBe(first);
  await expect(dialog.getByRole('listitem')).toHaveCount(12);
  await page.screenshot({ path: 'test-results/poster-text.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('mobile entry and accessible room navigation', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.screenshot({ path: 'test-results/mobile-welcome.png' });
  await enter(page, 'Mobile guest');
  await visit(page, 'The Coffee Room');
  await expect(page.getByRole('heading', { name: 'The Coffee Room', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join room audio' })).toBeVisible();
  await page.screenshot({ path: 'test-results/mobile-room.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await context.close();
});
