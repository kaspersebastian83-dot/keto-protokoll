const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, openTab } = require('./helpers');

test.describe('Nav bar fixed height (Part A)', () => {
  test('the tab bar has the same height on wide and narrow screens and never overflows', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const nav = () => page.locator('nav').evaluate(el => ({ height: el.getBoundingClientRect().height, overflow: el.scrollWidth > el.clientWidth }));
    await page.setViewportSize({ width: 1200, height: 800 });
    const wide = await nav();
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await nav()).toEqual({ height: wide.height, overflow: false });
  });

  test('"Mehr" holds Labor, Drucken and Einstellungen, marks them as current and closes again', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.setViewportSize({ width: 320, height: 800 });
    const more = page.locator('#moreBtn'), menu = page.locator('#moreMenu');
    await expect(menu).toBeHidden();
    for (const [name, view] of [['Labor', '#v-lab'], ['Drucken', '#v-print'], ['Einstellungen', '#v-set']]) {
      await more.click();
      await expect(more).toHaveAttribute('aria-expanded', 'true');
      await expect(menu.getByRole('tab', { name })).toBeInViewport({ ratio: 1 });
      await menu.getByRole('tab', { name }).click();
      await expect(page.locator(view)).toBeVisible();
      await expect(menu).toBeHidden();
      await expect(more).toHaveClass(/\bon\b/);
    }
    await more.click();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    await more.click();
    await page.locator('h1').click();
    await expect(menu).toBeHidden();
    await openTab(page, 'day');
    await expect(more).not.toHaveClass(/\bon\b/);
  });
});

test.describe('Removed Literatur tab', () => {
  test('there is no Literatur tab or view, stored reading state survives, and the report keeps its references', async ({ page }) => {
    await gotoApp(page);
    await seed(page, { ...blankState(), refRead: { example: true } });

    await expect(page.locator('nav button[role="tab"]')).toHaveCount(6);
    await expect(page.locator('nav button[data-tab="lit"]')).toHaveCount(0);
    await expect(page.locator('#v-lit')).toHaveCount(0);
    expect(await page.evaluate(() => S.refRead)).toEqual({ example: true });
    expect(await page.evaluate(() => REFERENCES.length)).toBe(13);
  });
});

test.describe('iOS standalone print notice (Part B)', () => {
  test('appears when display-mode: standalone is simulated', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia?.bind(window);
      window.matchMedia = (query) => {
        if (query === '(display-mode: standalone)') {
          return { matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
        }
        return original ? original(query) : { matches: false, media: query, addListener() {}, removeListener() {} };
      };
    });
    await gotoApp(page);
    await seed(page, blankState());
    await openTab(page, 'print');

    await expect(page.locator('#standaloneNote')).toBeVisible();
    await expect(page.locator('#standaloneNote')).toContainText('eigenen Datenspeicher');
    await expect(page.locator('#standaloneNote')).toContainText('Backup laden');
    await expect(page.locator('#standaloneNote')).toContainText('Bericht ansehen');
    const download = page.waitForEvent('download');
    await page.click('#printBackup');
    expect((await download).suggestedFilename()).toMatch(/^keto-protokoll-backup-.*\.json$/);
    // Advisory only — the print buttons must still be present and enabled.
    await expect(page.locator('#doSheet')).toBeEnabled();
    await expect(page.locator('#doReport')).toBeEnabled();
  });

  test('is absent in a normal browser tab', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await openTab(page, 'print');

    await expect(page.locator('#standaloneNote')).toHaveCount(0);
  });
});
