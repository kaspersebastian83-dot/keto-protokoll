// Regressions found by clicking through the whole app (1.24.2). All data here is synthetic.
const { test, expect } = require('@playwright/test');
const { gotoApp, blankState, seed, openTab, addDays } = require('./helpers');

const EVENING = new Date(2026, 0, 8, 22, 0), MORNING = new Date(2026, 0, 9, 7, 0), DAY = '2026-01-08', NEXT = '2026-01-09';
const storedDays = page => page.evaluate(() => JSON.parse(localStorage.getItem('ketoProtokoll_v1')).days);
// A home-screen app is put away in the evening and brought back the next morning without a reload.
async function sleepUntil(page, time) {
  const visibility = state => page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await visibility('hidden');
  await page.clock.setFixedTime(time);
  await visibility('visible');
}

test.describe('The app stays open overnight', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(EVENING); });
  const state = (days = {}) => blankState({ settings: { start: '2026-01-05', lastBackup: DAY }, days });

  test('the morning weight goes to the new day, what was typed the evening before stays on the old one', async ({ page }) => {
    await gotoApp(page);
    await seed(page, state());
    await page.locator('#f_c').fill('20');
    await sleepUntil(page, MORNING);
    await expect(page.locator('#hsub')).toContainText('Tag 5');
    await expect(page.locator('#dpick')).toHaveValue(NEXT);
    await page.locator('#morningCheckOpen, #nextAct button').first().click();
    await page.locator('#mc_w').fill('81');
    await page.locator('#mcNext').click();
    const days = await storedDays(page);
    expect(days[NEXT].w).toBe(81);
    expect(days[DAY]).toEqual({ c: 20 });
  });

  test('an older day opened on purpose stays open', async ({ page }) => {
    await gotoApp(page);
    await seed(page, state());
    await page.locator('#strip [data-date="2026-01-06"]').click();
    await sleepUntil(page, MORNING);
    await expect(page.locator('#dpick')).toHaveValue('2026-01-06');
  });

  test('a morning check left open is closed, so its values cannot land on the day before', async ({ page }) => {
    await gotoApp(page);
    await seed(page, state());
    await page.locator('#nextAct button').click();
    await expect(page.locator('#morningCheck')).toBeVisible();
    await sleepUntil(page, MORNING);
    await expect(page.locator('#morningCheck')).toBeHidden();
    await expect(page.locator('#dpick')).toHaveValue(NEXT);
  });

  test('coming back on the same day changes nothing', async ({ page }) => {
    await gotoApp(page);
    await seed(page, state());
    await page.locator('#nextAct button').click();
    await page.locator('#mc_w').fill('8');
    await sleepUntil(page, new Date(2026, 0, 8, 22, 30));
    await expect(page.locator('#mc_w')).toHaveValue('8');
  });

  test('Mahlzeit counts the new day', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => localStorage.setItem('mahlzeit.v1', JSON.stringify({ start: '2026-01-05', relapses: [], log: [] })));
    await page.goto('/mahlzeit/index.html');
    await expect(page.locator('#greet')).toContainText('Seit 3 Tagen');
    await sleepUntil(page, MORNING);
    await expect(page.locator('#greet')).toContainText('Seit 4 Tagen');
  });
});

test.describe('Training', () => {
  const set = (w, r = 10) => ({ w, r });
  const session = (i, w) => ({ id: i + 1, date: new Date(2026, 0, 1 + i, 18).toISOString(), type: 'A', mins: 40, entries: { goblet: [set(w), set(w)] } });
  async function gym(page, sessions = []) {
    await page.clock.setFixedTime(new Date(2026, 1, 20, 9, 0));
    await page.goto('/index.html');
    await page.evaluate(s => localStorage.setItem('gymlog.v1', JSON.stringify({ sessions: s, draft: null })), sessions);
    await page.goto('/gym/index.html');
  }

  test('a tap on the text of the rest bar skips the rest', async ({ page }) => {
    await gym(page);
    await page.locator('[data-act="start"]').first().click();
    await page.locator('#set-goblet-0 .chk').click();
    await expect(page.locator('#restbar')).toHaveClass(/on/);
    await page.locator('#restbar .s').click();
    await expect(page.locator('#restbar')).not.toHaveClass(/on/);
  });

  test('after a set the next set of the same exercise is marked, also when an earlier exercise is still open', async ({ page }) => {
    await gym(page);
    await page.locator('[data-act="start"]').first().click();
    await page.locator('[data-exc="rdl"]>summary').click();
    await page.locator('#set-rdl-0 .chk').click();
    await expect(page.locator('#set-rdl-1')).toHaveClass(/next/);
    await expect(page.locator('#set-goblet-0')).not.toHaveClass(/next/);
    await page.locator('#set-rdl-1 .chk').click();
    await page.locator('#set-rdl-2 .chk').click();
    await expect(page.locator('#set-goblet-0')).toHaveClass(/next/); // exercise finished: back to the first open one
    await expect(page.locator('[data-exc="goblet"]')).toHaveAttribute('open', '');
  });

  test('the progress chart uses a decimal comma and its labels do not overlap', async ({ page }) => {
    await gym(page, Array.from({ length: 24 }, (_, i) => session(i, 20 + i * 2.5)));
    await page.locator('[data-t="history"]').click();
    const labels = page.locator('svg.chart text');
    await expect(labels.first()).toHaveText('20');
    await expect(labels.last()).toHaveText('77,5');
    expect((await labels.allTextContents()).join(' ')).not.toContain('.');
    const boxes = await labels.evaluateAll(nodes => nodes.map(n => { const b = n.getBoundingClientRect(); return [b.left, b.right]; }));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0]).toBeGreaterThanOrEqual(boxes[i - 1][1]);
    await expect(page.locator('svg.chart circle')).toHaveCount(24);
  });
});

test('steps typed with a thousands point are stored as thousands', async ({ page }) => {
  await page.clock.setFixedTime(MORNING);
  await gotoApp(page);
  await seed(page, blankState({ settings: { start: '2026-01-05' } }));
  await openTab(page, 'week');
  const steps = () => page.evaluate(() => S.weeks[1]?.steps);
  for (const [typed, stored] of [['8.500', 8500], ['12.345', 12345], ['8500', 8500], ['8500,5', 8500.5]]) {
    await page.locator('#w_steps').fill(typed);
    await page.locator('#w_steps').blur();
    expect(await steps()).toBe(stored);
  }
  await page.locator('#w_waist').fill('100.5'); // elsewhere a point stays a decimal point
  await page.locator('#w_waist').blur();
  expect(await page.evaluate(() => S.weeks[1].waist)).toBe(100.5);
});

test('axis labels of three-digit values with decimals are not cut off on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 0, 20, 9, 0));
  await gotoApp(page);
  await seed(page, blankState({ settings: { start: '2026-01-05' }, days: { '2026-01-05': { w: 104.2 }, '2026-01-12': { w: 101.8 } }, weeks: { 1: { waist: 102 }, 2: { waist: 100.5 } } }));
  await openTab(page, 'trend');
  const cut = await page.locator('#fixedCharts svg').evaluateAll(svgs => svgs.flatMap(svg => [...svg.querySelectorAll('text')].filter(t => t.getBBox().x < 0).map(t => t.textContent)));
  expect(cut).toEqual([]);
});

test('"Bericht ansehen" of an earlier round shows that round in the app and prints the same report', async ({ page }) => {
  await page.clock.setFixedTime(MORNING);
  await gotoApp(page);
  const old = blankState({ settings: { start: '2025-10-01', days: 28, name: 'Alte Runde' }, days: { '2025-10-02': { w: 90 } } });
  await seed(page, blankState({ settings: { start: '2026-01-05', name: 'Neue Runde' }, archive: [{ archivedAt: '2025-10-29', label: '2025-10-01 – 2025-10-28', data: old }] }));
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await openTab(page, 'set');
  await expect(page.locator('#v-set')).toContainText('01.10.2025 – 28.10.2025');
  await page.locator('[data-arview="0"]').click();
  await expect(page.locator('#reportView')).toBeVisible();
  await expect(page.locator('#reportViewPage')).toContainText('Alte Runde');
  await expect(page.locator('#reportViewPage')).not.toContainText('Neue Runde');
  expect(await page.evaluate(() => window.__printed)).toBe(0);
  await page.locator('#reportViewPrint').click();
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(1);
  await expect(page.locator('#print')).toContainText('Alte Runde');
  expect(await page.evaluate(() => S.archive[0].label)).toBe('2025-10-01 – 2025-10-28'); // only the display changes
});

test('cooking ahead asks for one batch of the turkey pan, as the recipe and the shopping list do', async ({ page }) => {
  await page.goto('/essen/index.html#vorkochen');
  await expect(page.locator('#view')).toContainText('Puten-Zucchini-Pfanne braten');
  await expect(page.locator('#view')).not.toContainText('doppelte Menge');
});

test('the report shows a change that rounds to nothing as ±0, and lab changes with their decimals', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 28, 9, 0));
  await gotoApp(page);
  const days = Object.fromEntries([95, 95.2, 95, 94.9].map((g, i) => [addDays('2026-01-05', i * 7), { g }]));
  await seed(page, blankState({ settings: { start: '2026-01-05', days: 28 }, days,
    labs: [{ name: 'Testwert A', unit: 'mg/dl', range: '', base: '0,92', end: '0,95' }, { name: 'Testwert B', unit: '%', range: '', base: '6', end: '5,8' }] }));
  await openTab(page, 'lab');
  await expect(page.locator('#v-lab')).toContainText('+0,03');
  await expect(page.locator('#v-lab')).toContainText('−0,2');
  await openTab(page, 'print');
  await page.click('#viewReport');
  const row = name => page.locator('#reportViewPage tr', { hasText: name });
  await expect(row('Testwert A').locator('td').last()).toHaveText('+0,03');
  await expect(row('Blutzucker nüchtern').locator('td').last()).toHaveText('±0');
});
