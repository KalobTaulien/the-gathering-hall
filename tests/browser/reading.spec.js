import { test, expect } from '@playwright/test';

async function enter(page, name = 'Reader') {
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill(name);
  await page.getByRole('button', { name: 'Enter the hall' }).click();
  await expect(
    page.getByRole('heading', { name: `Make yourself at home, ${name}.` }),
  ).toBeVisible();
}

// Exercise navigation without relying on an external server in the regression suite.
// Live official PDF rendering is checked separately, without this interception.
async function interceptPDFs(page) {
  await page.route('https://www.aa.org/sites/default/files/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Official PDF request test</title><p>PDF transport fixture</p>',
    }),
  );
}

test('tree reading library, keyboard interactions, and opt-in atrium-only music', async ({
  page,
}) => {
  test.setTimeout(150_000); // software-rendered 3D scene: keep generous headroom
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const OriginalAudio = window.AudioContext;
    window.__musicContexts = [];
    window.AudioContext = class extends OriginalAudio {
      constructor(...args) {
        super(...args);
        window.__musicContexts.push(this);
      }
      createGain() {
        const gain = super.createGain();
        if (!this.testAnalyser) {
          this.testAnalyser = this.createAnalyser();
          gain.connect(this.testAnalyser);
        }
        return gain;
      }
    };
  });
  await interceptPDFs(page);
  await enter(page);
  const musicOn = page.getByRole('button', { name: 'Turn atrium music on' });
  await expect(musicOn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__musicContexts.length)).toBe(0);
  await musicOn.click();
  await expect(page.getByRole('button', { name: 'Turn atrium music off' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => page.evaluate(() => window.__musicContexts[0]?.state)).toBe('running');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const analyser = window.__musicContexts[0].testAnalyser;
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        return Math.max(...data.map(Math.abs));
      }),
    )
    .toBeGreaterThan(0.0001);
  await page.getByRole('button', { name: 'Read under the trees', exact: false }).click();
  await expect(page.getByRole('region', { name: 'Tree bench controls' })).toBeVisible();
  await page.screenshot({ path: 'test-results/tree-bench.png' });
  await page.keyboard.press('e');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn atrium music off' }).click();
  await expect.poll(() => page.evaluate(() => window.__musicContexts[0]?.state)).toBe('suspended');
  await page.getByRole('dialog').getByRole('button', { name: 'Turn atrium music on' }).click();
  await expect(page.getByRole('button', { name: /Pages/ })).toHaveCount(31);
  await page.screenshot({ path: 'test-results/reading-library.png' });
  const search = page.getByRole('textbox', { name: 'Search Big Book PDFs' });
  await search.fill('not-a-chapter');
  await expect(page.getByText('No PDFs match that search.', { exact: false })).toBeVisible();
  await search.fill('How It Works');
  await page.getByRole('button', { name: /How It Works Pages/ }).click();
  await expect(page.locator('iframe.pdf-reader')).toHaveAttribute(
    'src',
    'https://www.aa.org/sites/default/files/2021-11/en_bigbook_chapt5.pdf#toolbar=1&navpanes=0&view=FitH',
  );
  await expect(page.getByRole('link', { name: 'Open official PDF in a new tab' })).toHaveAttribute(
    'href',
    'https://www.aa.org/sites/default/files/2021-11/en_bigbook_chapt5.pdf',
  );
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('button', { name: 'Stand up', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sit & read', exact: true }).click();
  await expect(page.locator('iframe.pdf-reader')).toHaveAttribute(
    'title',
    'How It Works — official A.A. PDF',
  );
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.keyboard.press('w');
  await expect(page.getByRole('region', { name: 'Tree bench controls' })).toHaveCount(0);
  // Standing beside the bench exposes its physical E interaction again.
  await expect(page.getByRole('button', { name: 'E Sit under the tree' })).toBeVisible();
  await page.keyboard.press('e');
  await expect(page.getByRole('region', { name: 'Tree bench controls' })).toBeVisible();
  await page.getByRole('button', { name: 'Meetings', exact: true }).click();
  await page
    .locator('.meeting-card')
    .filter({ has: page.getByRole('heading', { name: 'A New Day', exact: true }) })
    .getByRole('button', { name: 'Enter room', exact: true })
    .click();
  await expect(page.getByRole('region', { name: 'Meeting controls' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tree bench controls' })).toHaveCount(0);
  await expect(page.getByText('Music paused', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__musicContexts[0]?.state)).toBe('suspended');
  await page.getByRole('button', { name: 'Back to atrium' }).click();
  await expect.poll(() => page.evaluate(() => window.__musicContexts[0]?.state)).toBe('running');
  await page.getByRole('button', { name: 'Turn atrium music off' }).click();
  await expect.poll(() => page.evaluate(() => window.__musicContexts[0]?.state)).toBe('suspended');
  await page.getByRole('button', { name: 'Turn atrium music on' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await page.getByRole('button', { name: 'Leave the hall', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__musicContexts[0]?.state)).toBe('closed');
  expect(errors).toEqual([]);
});

test('mobile reading switches between the shelf and PDF, and touch movement stands up', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await interceptPDFs(page);
  await enter(page, 'Mobile reader');
  await page.getByRole('button', { name: 'Read under the trees', exact: false }).click();
  await page.getByRole('button', { name: 'Sit & read', exact: true }).click();
  await page.getByRole('combobox', { name: 'Filter PDF sections' }).selectOption('Appendices');
  await expect(page.getByRole('button', { name: /Pages/ })).toHaveCount(7);
  await page.screenshot({ path: 'test-results/mobile-reading-library.png' });
  await page.getByRole('button', { name: /Spiritual Experience Pages/ }).click();
  await expect(page.locator('iframe.pdf-reader')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Search Big Book PDFs' })).toBeHidden();
  await page.screenshot({ path: 'test-results/mobile-pdf-reader.png' });
  const dialog = page.getByRole('dialog');
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Filter PDF sections' })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Move ↑', exact: true }).tap();
  await expect(page.getByRole('region', { name: 'Tree bench controls' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await context.close();
});
