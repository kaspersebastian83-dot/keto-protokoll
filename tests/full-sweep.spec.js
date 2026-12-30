// Regressions found in the full sweep of 1.25.1. All data here is synthetic.
const { test, expect } = require('@playwright/test');
const { gotoApp, blankState, seed, openTab, today } = require('./helpers');

const fetaPrice = page => page.evaluate(() => JSON.parse(localStorage.getItem('ketoEssen_v1') || '{}').shop?.prices?.feta);

test.describe('A price typed in Essen', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/essen/index.html#einkauf');
    await page.locator('#pricesBtn').click();
    await page.locator('[data-price="feta"]').click();
    await page.locator('[data-price="feta"]').pressSequentially('3,31');
    expect(await fetaPrice(page)).toBeUndefined(); // the field is still focused, as on an iPhone after a tap on a button
  });
  // element.click() leaves the focus where it is, like a tap on an iPhone.
  const tap = (page, selector) => page.evaluate(s => { document.querySelector(s).click(); }, selector);

  test('is kept when the prices are hidden again', async ({ page }) => {
    await tap(page, '#pricesBtn');
    expect(await fetaPrice(page)).toBe(331);
  });

  test('is kept when another tab is opened', async ({ page }) => {
    await tap(page, '[data-tab="woche"]');
    await expect(page.locator('[data-tab="woche"]')).toHaveAttribute('aria-selected', 'true');
    expect(await fetaPrice(page)).toBe(331);
  });

  test('is kept when the bar leads to another part', async ({ page }) => {
    await tap(page, 'nav.bar a[href*="gym"]');
    await page.waitForURL('**/gym/**');
    expect(await fetaPrice(page)).toBe(331);
  });

  test('is kept when the app goes to the background', async ({ page }) => {
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await fetaPrice(page)).toBe(331);
  });
});

test('glass is not blurred on paper, so the shopping list prints without a veil', async ({ page }) => {
  await page.goto('/essen/index.html#einkauf');
  const blur = () => page.locator('.sumbar').evaluate(el => {
    const s = getComputedStyle(el, '::before');
    return s.backdropFilter || s.webkitBackdropFilter;
  });
  expect(await blur()).toContain('blur');
  await page.emulateMedia({ media: 'print' });
  expect(await blur()).toBe('none');
});

test('a button that cannot be used yet looks disabled', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState());
  await openTab(page, 'lab');
  await page.getByRole('button', { name: 'Laborbefund einfügen' }).click();
  await expect(page.locator('#labImportApply')).toBeDisabled();
  await expect(page.locator('#labImportApply')).toHaveCSS('opacity', '0.45');
  await expect(page.locator('#labImportCheck')).toHaveCSS('opacity', '1');
});

test('the week to print shows its date on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await gotoApp(page);
  await seed(page, blankState());
  await openTab(page, 'print');
  expect((await page.locator('#pw').boundingBox()).width).toBeGreaterThan(280);
});

test('a section opened from a link lands near the top on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await gotoApp(page);
  await seed(page, blankState());
  await openTab(page, 'set');
  await page.evaluate(() => document.querySelector('#setMeds').scrollIntoView({ block: 'start' }));
  expect(await page.locator('#setMeds').evaluate(el => el.getBoundingClientRect().top)).toBeLessThan(90);
});

test('the Morgen-Check hint is two sentences', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState({ days: { [today()]: { w: 80, g: 90, k: 1, p: 60, sys1: 140, dia1: 85, sys: 140, dia: 85 } } }));
  await page.locator('#morningCheckOpen, #nextAct button').first().click();
  const fields = page.locator('#mcInputs input');
  await fields.nth(0).fill('110');
  await fields.nth(1).fill('80');
  await page.locator('#mcNext').click();
  await expect(page.locator('#mcWarn')).toHaveText('Messungen weichen stark ab — evtl. eine dritte Messung. Nochmal bestätigen übernimmt den Wert.');
});

test('one lab value is counted in the singular', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState({ labs: [{ name: 'Testwert A', unit: 'mg/dl', range: '', base: '5', end: '4' }] }));
  await openTab(page, 'trend');
  await expect(page.locator('#experimentOverview')).toContainText('1 Basiswert · 1 Abschlusswert');
  await expect(page.locator('#experimentOverview')).not.toContainText('Basiswerte');
});

test('set fields and ticks in Training have names', async ({ page }) => {
  await page.goto('/gym/index.html');
  await page.locator('[data-act="start"]').first().click();
  await expect(page.locator('#set-goblet-0 [data-k="w"]')).toHaveAccessibleName('Satz 1, Gewicht in kg');
  await expect(page.locator('#set-goblet-0 [data-k="r"]')).toHaveAccessibleName('Satz 1, Wiederholungen');
  const tick = page.locator('#set-goblet-0 .chk');
  await expect(tick).toHaveAccessibleName('Satz 1 erledigt');
  await expect(tick).toHaveAttribute('aria-pressed', 'false');
  await tick.click();
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
});
