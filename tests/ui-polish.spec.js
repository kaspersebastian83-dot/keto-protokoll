// The polish of 1.26.0: sizes, alignment and empty states. All data here is synthetic.
const { test, expect } = require('@playwright/test');
const { gotoApp, blankState, seed, openTab, today, addDays } = require('./helpers');

test.beforeEach(({ page }) => page.setViewportSize({ width: 390, height: 844 }));

const LABS = [{ name: 'Testwert A', unit: 'mg/dl', range: '3-6', base: '5', end: '4' }, { name: 'Testwert B', unit: 'mg/dl', range: '3-6', base: '7', end: '' }];

test('lab values fit on a phone, with a visible label on each field', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState({ labs: LABS }));
  await openTab(page, 'lab');
  const bad = await page.locator('.labvals input,.labvals button').evaluateAll(els => els.filter(el => {
    const r = el.getBoundingClientRect();
    return r.left < 0 || r.right > innerWidth || r.height < 44 || (el.tagName === 'INPUT' && parseFloat(getComputedStyle(el).fontSize) < 16);
  }).map(el => el.getAttribute('aria-label')));
  expect(bad).toEqual([]);
  const labels = await page.locator('.labvals tbody tr').first().locator('td').evaluateAll(cells => cells.map(c => getComputedStyle(c, '::before').content.replace(/"/g, '')).filter(t => t !== 'none'));
  expect(labels).toEqual(['Einheit', 'Normbereich', 'Ausgang', 'Abschluss', 'Änderung']);
  await expect(page.locator('.labvals sup.oor')).toHaveText('*'); // not by colour alone
});

test('lab values stay a table on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await gotoApp(page);
  await seed(page, blankState({ labs: LABS }));
  await openTab(page, 'lab');
  await expect(page.locator('.labvals thead')).toBeVisible();
  expect(await page.locator('.labvals tbody tr').first().evaluate(el => getComputedStyle(el).display)).toBe('table-row');
});

test('the shortcuts for the period share one row, are easy to hit and still work', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState());
  await openTab(page, 'set');
  const a = await page.locator('[data-extend="28"]').boundingBox(), b = await page.locator('[data-extend="84"]').boundingBox();
  expect(a.y).toBe(b.y);
  expect(Math.min(a.height, b.height)).toBeGreaterThanOrEqual(44);
  await page.locator('[data-extend="28"]').click();
  await expect(page.locator('#s_days')).toHaveValue('118');
});

test('weekly number fields are equally wide, whatever their unit', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState());
  await openTab(page, 'week');
  const widths = await page.locator('#v-week .row:not(.wide) .inp input').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().width)));
  expect(widths.length).toBeGreaterThan(3);
  expect(new Set(widths).size).toBe(1);
});

test('an entered measurement shows its arrow on the right and opens', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState({ days: { [today()]: { w: 80 } } }));
  const row = page.locator('.today-complete').first();
  const action = await row.locator('.today-action').boundingBox(), box = await row.boundingBox();
  expect(box.x + box.width - (action.x + action.width)).toBeLessThan(30);
  await row.locator('summary').click();
  await expect(row.locator('input').first()).toBeVisible();
});

test('Heute has one filled button, also while the backup reminder shows', async ({ page }) => {
  await gotoApp(page, { defaultView: true });
  await seed(page, blankState({ settings: { start: addDays(today(), -20) }, days: Object.fromEntries(Array.from({ length: 15 }, (_, i) => [addDays(today(), -i - 1), { w: 80 }])) }));
  await expect(page.locator('#backupWarnExp')).toBeVisible();
  expect(await page.locator('.btn.primary').evaluateAll(els => els.filter(el => el.checkVisibility()).length)).toBe(1);
});

test('Training without a history explains itself and leads to the first unit', async ({ page }) => {
  await page.goto('/gym/index.html');
  await page.getByRole('tab', { name: 'Fortschritt' }).click();
  await expect(page.locator('#exsel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zur ersten Einheit' }).click();
  await expect(page.getByRole('tab', { name: 'Einheit' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-act="start"]').first()).toBeVisible();
});

test('the label in the orb stays on one line', async ({ page }) => {
  await gotoApp(page);
  await seed(page, blankState());
  const label = page.locator('.orb-pill b').first();
  expect((await label.boundingBox()).height).toBeLessThan(40);
});
