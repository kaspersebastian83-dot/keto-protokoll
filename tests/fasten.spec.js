const { test, expect } = require('@playwright/test');
const M = require('../sync-merge.js');
const { gotoApp, seed, blankState } = require('./helpers');

// The fasting stopwatch in Essen (1.30.0). All times are made up.
const H = 36e5, MIN = 6e4;
const NOW = new Date(2027, 0, 13, 12, 0, 0).getTime(); // a Wednesday, noon
const fast = (id, startAgo, endAgo, goal = 16) => ({ id, start: NOW - startAgo * H, ...(endAgo == null ? {} : { end: NOW - endAgo * H }), goal });
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('ketoEssen_v1') || '{}'));
const turn = (page, hand) => page.locator(`.uhr .${hand}`).evaluate(el => Number(/rotate\(([-\d.]+)/.exec(el.getAttribute('transform'))[1]));

async function open(page, fasts = null, more = {}) {
  await page.clock.install({ time: NOW });
  await page.goto('/essen/index.html');
  if (fasts) await page.evaluate(s => localStorage.setItem('ketoEssen_v1', JSON.stringify(s)), { version: 1, fasts, ...more });
  await page.goto('/essen/index.html#fasten');
  await page.reload();
}

test('the button starts the stopwatch, and it is right again after the app was closed', async ({ page }) => {
  await open(page);
  await expect(page.locator('#fastTime')).toHaveText('Bereit');
  await expect(page.locator('#fastText')).toHaveText('Beginnst du jetzt, sind 16 Stunden morgen um 04:00 Uhr um.');
  await page.locator('#fastBtn').click();
  await expect(page.locator('#fastBtn')).toHaveText('Fasten beenden');
  expect((await stored(page)).fasts).toEqual([{ id: expect.any(String), start: expect.any(Number), goal: 16 }]);

  await page.goto('about:blank');
  await page.clock.fastForward(6.5 * H);
  await page.goto('/essen/index.html#fasten');
  await expect(page.locator('#fastTime')).toHaveText('6 Std. 30 Min.');
  await expect(page.locator('#fastText')).toHaveText(/^Noch 9 Std\. 30 Min\. bis 16 Stunden, morgen um 04:00 Uhr\.$/);
  // One round of the red hand is 24 hours, one round of the small one an hour.
  expect(await turn(page, 'g-hour')).toBeCloseTo(6.5 * 15, 0);
  expect(Math.abs(await turn(page, 'g-min') - 180)).toBeLessThan(3);
});

test('the hands move while the page is open, and reaching the goal shows', async ({ page }) => {
  await open(page, [fast('frun', 15.99)]);
  await expect(page.locator('.uhr')).not.toHaveClass(/reached/);
  const before = await turn(page, 'g-sec');
  await page.clock.runFor(10000);
  expect(((await turn(page, 'g-sec')) - before + 360) % 360).toBeGreaterThan(40);
  await page.clock.runFor(MIN);
  await expect(page.locator('.uhr')).toHaveClass(/reached/);
  await expect(page.locator('#fastText')).toHaveText('16 Stunden erreicht, heute um 12:00 Uhr.');
});

test('the crown of the stopwatch stops it, and the stop can be taken back', async ({ page }) => {
  await open(page, [fast('frun', 16.5)]);
  await page.locator('.g-crown').click();
  await expect(page.locator('#status')).toHaveText('Fasten beendet');
  await expect(page.locator('#fastTime')).toHaveText('16 Std. 30 Min.');
  await expect(page.locator('#fastText')).toHaveText('Beendet heute um 12:00 Uhr. Zeit zum Essen ist bis heute um 20:00 Uhr.');
  expect((await stored(page)).fasts[0].end).toBeGreaterThanOrEqual(NOW);
  await page.locator('[data-fast-resume]').click();
  await expect(page.locator('#fastBtn')).toHaveText('Fasten beenden');
  expect((await stored(page)).fasts).toEqual([{ id: 'frun', start: NOW - 16.5 * H, goal: 16 }]);
});

test('a double tap does not start and stop at once, and a fast under a minute is not kept', async ({ page }) => {
  await open(page);
  await page.locator('#fastBtn').dblclick();
  await expect(page.locator('#fastBtn')).toHaveText('Fasten beenden');
  await page.clock.runFor(20000);
  await page.locator('#fastBtn').click();
  await expect(page.locator('#status')).toHaveText('Unter einer Minute, nicht gespeichert');
  expect((await stored(page)).fasts).toEqual([]);
});

test('the start can be set back, but not into the future or into another fast', async ({ page }) => {
  await open(page, [fast('fold', 30, 14), fast('frun', 1)]);
  const start = page.locator('[data-fast="frun"][data-edge="start"]');
  await start.fill('2027-01-12T23:30');
  await expect(page.locator('#fastTime')).toHaveText('12 Std. 30 Min.');
  for (const [value, reason] of [['2027-01-13T13:00', 'Der Zeitpunkt liegt in der Zukunft'], ['2027-01-12T21:00', 'Das überschneidet sich mit einem anderen Fasten']]) {
    await start.fill(value);
    await expect(page.locator('#status')).toHaveText(reason);
    await expect(start).toHaveAttribute('aria-invalid', 'true');
  }
  await start.blur();
  await expect(start).toHaveValue('2027-01-12T23:30');
  expect((await stored(page)).fasts[1].start).toBe(new Date(2027, 0, 12, 23, 30).getTime());
});

test('earlier fasts can be corrected and deleted', async ({ page }) => {
  await open(page, [fast('fa', 62, 46), fast('fb', 38, 21)]);
  await page.locator('[data-fold="fasts"]>summary').click();
  const rows = page.locator('.fasts>li');
  await expect(rows.locator('summary b')).toHaveText(['17 Std.', '16 Std.']);
  await rows.first().locator('summary').click();
  await rows.first().locator('[data-edge="end"]').fill('2027-01-12T14:15');
  await expect(rows.first().locator('summary')).toHaveText(/Dienstag, 12\.1\..*Mo 22:00 bis 14:15.*16 Std\. 15 Min\./);
  page.once('dialog', d => d.accept());
  await rows.first().locator('[data-fast-remove]').click();
  await expect(rows).toHaveCount(1);
  expect((await stored(page)).fasts.map(f => f.id)).toEqual(['fa']);
});

test('the goal applies to the running fast and stays for the next', async ({ page }) => {
  await open(page, [fast('frun', 13)]);
  await page.getByRole('radio', { name: '12', exact: true }).check();
  await expect(page.locator('#fastText')).toHaveText('12 Stunden erreicht, heute um 11:00 Uhr.');
  const s = await stored(page);
  expect([s.fastGoal, s.fasts[0].goal]).toEqual([12, 12]);
});

test('Heute shows a running fast, and its start makes the day count', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await gotoApp(page, { defaultView: true });
  await seed(page, blankState({ settings: { start: '2027-01-10' } }));
  await expect(page.locator('#fastNow')).toBeEmpty();
  await expect(page.locator('.kept-row i.now')).not.toHaveClass(/on/);
  await page.evaluate(s => localStorage.setItem('ketoEssen_v1', JSON.stringify(s)), { version: 1, fasts: [fast('frun', 2)] });
  await page.reload();
  await expect(page.locator('#fastNow a')).toHaveText('Fasten2 Std. von 16 Std.');
  await expect(page.locator('.kept-row i.now')).toHaveClass(/on/);
  await page.locator('#fastNow a').click();
  await expect(page.locator('.uhr')).toBeVisible();
});

test('damaged fasts are left out and the rest of Essen stays', async ({ page }) => {
  await open(page, [null, { id: 'x' }, { id: 'fbad', start: 'a' }, { id: 'fend', start: 5, end: 3 }, fast('fa', 40, 24, 99), fast('fopen', 30)], { eaten: { '2027-01-13': ['lunch'] } });
  const s = await page.evaluate(() => KetoPlan.load());
  expect(s.fasts).toEqual([fast('fa', 40, 24, 16), fast('fopen', 30)]);
  await expect(page.locator('#fastTime')).toHaveText('30 Std.');
  await expect(page.locator('#fastText')).toContainText('Falls du das Beenden vergessen hast');
});

test('fasts of two devices are combined, and a fast started here can be ended there', () => {
  const merge = (base, local, remote) => M.mergeArea('essen', { base, local, remote }).fasts;
  const state = (...fasts) => ({ version: 1, fasts });
  const a = fast('fa', 40, 24), running = fast('fb', 10), ended = fast('fb', 10, 1), c = fast('fc', 90, 75);
  expect(merge(state(a, running), state(a, running), state(a, ended))).toEqual([a, ended]);
  expect(merge(state(a), state(a, running), state(c, a))).toEqual([c, a, running]);
  expect(merge(state(a, c), state(a, c), state(a))).toEqual([a]);
  expect(merge(null, state(a), state(running))).toEqual([a, running]);
  expect(M.valid('essen', { version: 1, fasts: 'x' })).toBe(false);
});
