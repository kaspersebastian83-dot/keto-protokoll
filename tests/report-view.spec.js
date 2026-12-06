const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays } = require('./helpers');

// Synthetic values only.
function finishedRound() {
  const start = addDays(today(), -42);
  const state = blankState({
    settings: { ...blankState().settings, name: 'Test Person', start, days: 42 },
    labs: [{ name: 'Testwert A', unit: 'mg/dl', range: '70-99', base: '104', end: '88' }, { name: 'Testwert B', unit: 'mmol/l', range: '', base: '5,1', end: '' }],
    labDates: { base: addDays(start, -3), end: today() },
  });
  for (let i = 0; i < 42; i++) state.days[addDays(start, i)] = { w: 90 - i * 0.1, g: 100 - i * 0.2, k: 1, sys: 135 - i * 0.2, dia: 85, c: 35, plan: 'y' };
  return state;
}

test.describe('Doctor report: summary first', () => {
  test('laboratory results follow the trend table directly, before the details', async ({ page }) => {
    await gotoApp(page);
    await seed(page, finishedRound());
    const order = await page.evaluate(() => {
      const doc = new DOMParser().parseFromString(reportHTML(), 'text/html');
      return [...doc.querySelectorAll('h2')].map(h => h.textContent);
    });
    const at = name => order.indexOf(name);
    expect(at('Verlauf im Überblick')).toBe(0);
    expect(at('Laborwerte')).toBe(1);
    expect(at('Umsetzung')).toBeGreaterThan(at('Laborwerte'));
    expect(at('Kurven')).toBeGreaterThan(at('Umsetzung'));
    expect(order.at(-1)).toBe('Quellen');
  });

  test('printed lab table keeps its own unit column and no inline unit', async ({ page }) => {
    await gotoApp(page);
    await seed(page, finishedRound());
    await page.evaluate(() => { document.getElementById('print').innerHTML = reportHTML(); });
    await page.emulateMedia({ media: 'print' });
    const first = page.locator('#print .lab-report-table tbody tr').first();
    await expect(first.locator('td').nth(0)).toHaveText('Testwert A');
    await expect(first.locator('td').nth(1)).toHaveText('mg/dl');
  });
});

test.describe('Report view in the app', () => {
  test('shows the full report on screen, keeps the questions, and returns focus on close', async ({ page }) => {
    await gotoApp(page);
    await seed(page, finishedRound());
    await page.click('nav button[data-tab="print"]');
    await page.fill('#pq', 'Synthetische Frage?');
    await page.click('#viewReport');
    const view = page.locator('#reportView');
    await expect(view).toBeVisible();
    await expect(view.locator('.report h1')).toHaveText('Keto-Protokoll');
    await expect(view.locator('.lab-report-table')).toContainText('Testwert A');
    await expect(view.locator('.qs')).toHaveText('Synthetische Frage?');
    expect(await page.evaluate(() => S.settings.questions)).toBe('Synthetische Frage?');
    await expect(page.locator('#reportViewClose')).toBeFocused();
    await page.click('#reportViewClose');
    await expect(view).toBeHidden();
    await expect(page.locator('#reportViewPage')).toBeEmpty();
    await expect(page.locator('#viewReport')).toBeFocused();
  });

  test('prints the report from the view', async ({ page }) => {
    await gotoApp(page);
    await seed(page, finishedRound());
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('nav button[data-tab="print"]');
    await page.click('#viewReport');
    await page.click('#reportViewPrint');
    await expect(page.locator('#reportView')).toBeHidden();
    await expect(page.locator('#print .lab-unit-inline')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__printed)).toBe(1);
    await expect(page.locator('#print .report h1')).toHaveText('Keto-Protokoll');
  });

  test('is a light page in dark mode and fits a phone without sideways scrolling of the app', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await gotoApp(page);
    await seed(page, finishedRound());
    await page.click('nav button[data-tab="print"]');
    await page.click('#viewReport');
    const report = page.locator('#reportViewPage .report');
    expect(await report.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(await report.locator('h1').evaluate(node => getComputedStyle(node).color)).toBe('rgb(29, 58, 107)');
    const box = await report.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    for (const id of ['#reportViewClose', '#reportViewPrint'])
      expect((await page.locator(id).boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    // Before, after and change are readable without sideways scrolling; the unit sits next to the name.
    const lab = page.locator('#reportViewPage .lab-report-table');
    expect(await lab.evaluate(table => table.getBoundingClientRect().right)).toBeLessThanOrEqual(await report.evaluate(node => node.getBoundingClientRect().right) + 1);
    await expect(lab.locator('tbody tr').first().locator('td').first()).toHaveText('Testwert A (mg/dl)');
    expect(await page.evaluate(() => reportHTML().includes('lab-unit-inline'))).toBe(false); // the report itself is unchanged
    await context.close();
  });
});
