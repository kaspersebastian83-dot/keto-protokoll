// Regressions found in the bug fix sweep of 1.24.4. All data here is synthetic.
const http = require('http');
const { test, expect } = require('@playwright/test');
const { gotoApp, blankState, seed, openTab, addDays } = require('./helpers');

const START = '2026-01-05', NOW = new Date(2026, 0, 14, 9, 0), TODAY = '2026-01-14'; // day 10 of 90
const stored = (page, key = 'ketoProtokoll_v1') => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const state = (over = {}) => blankState({ ...over, settings: { start: START, lastBackup: TODAY, ...over.settings } });
async function open(page, data = state(), options) {
  await page.clock.setFixedTime(NOW);
  await gotoApp(page, options);
  await seed(page, data);
}

test.describe('Numbers', () => {
  test('a number followed by more digits is refused, not cut off', async ({ page }) => {
    await open(page);
    for (const typed of ['1.234,5', '82 5', '120/80']) {
      await page.locator('#f_c').fill(typed);
      await page.locator('#f_c').blur();
      await expect(page.locator('#status')).toContainText('Bitte eine Zahl eingeben');
      expect((await stored(page)).days[TODAY]?.c, typed).toBeUndefined();
    }
    for (const [typed, value] of [['82,5 g', 82.5], ['82.5', 82.5], [' 82 ', 82]]) {
      await page.locator('#f_c').fill(typed);
      await page.locator('#f_c').blur();
      expect((await stored(page)).days[TODAY].c).toBe(value);
    }
  });

  test('sleep as Garmin shows it, in hours and minutes, is stored in hours', async ({ page }) => {
    await open(page);
    await openTab(page, 'week');
    for (const [typed, value] of [['7:30', 7.5], ['7h 15min', 7.25], ['6 h 40', 6.67], ['7,5', 7.5]]) {
      await page.locator('#w_sleep').fill(typed);
      await page.locator('#w_sleep').blur();
      expect((await stored(page)).weeks[2].sleep, typed).toBe(value);
    }
    await page.locator('#w_sleep').fill('7:75');
    await page.locator('#w_sleep').blur();
    expect((await stored(page)).weeks[2].sleep).toBe(7.5);
  });

  test('the carb calculator shows the new day value without rounding noise', async ({ page }) => {
    await open(page, state({ days: { [TODAY]: { c: 10.1 } } }));
    await page.locator('#carbCalcOpen').click();
    await page.locator('[data-calc-field="amount"]').fill('202');
    await page.locator('[data-calc-field="per100"]').fill('10');
    await page.locator('[data-calc-transfer="add"]').click();
    await expect(page.locator('#carbCalc')).toBeHidden();
    await expect(page.locator('#f_c')).toHaveValue('30,3');
    await page.reload();
    await expect(page.locator('#f_c')).toHaveValue('30,3');
  });
});

test.describe('Lab values', () => {
  test('a value with a thousands point gives no wrong change', async ({ page }) => {
    await open(page, state({ labs: [
      { name: 'Testwert A', unit: '/µl', range: '4 - 10', base: '6.200', end: '980' },
      { name: 'Testwert B', unit: '%', range: '', base: '6,2', end: '5,8' }] }));
    await openTab(page, 'lab');
    const row = i => page.locator(`tr:has([data-li="${i}"][data-lk="name"])`);
    await expect(row(0)).not.toContainText('+973,8');
    await expect(row(1)).toContainText('−0,4');
  });

  test('ranges with a dash or a "≤" as lab reports print them are checked', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => [parseRange('70–99'), parseRange('4,2 – 9,1'), parseRange('≤ 200'), parseRange('≥60')])).toEqual([
      { min: 70, max: 99 }, { min: 4.2, max: 9.1 }, { min: null, max: 200 }, { min: 60, max: null }]);
    expect(await page.evaluate(() => [isOutOfRange(105, '70–99'), isOutOfRange(200, '≤ 200'), isOutOfRange(201, '≤ 200')])).toEqual([true, false, true]);
  });
});

test.describe('Talking points of a running round', () => {
  const days = (n, day) => Object.fromEntries(Array.from({ length: n }, (_, i) => [addDays(START, i), day(i)]));
  const full = i => ({ w: 90, g: 95, k: 1, sys: 120, dia: 80, sys1: 120, dia1: 80, ...(i < 4 ? { sym: ['Kopfschmerz'] } : {}) });

  test('days that have not come yet do not count as missing or as symptom-free', async ({ page }) => {
    await open(page, state({ days: days(10, full) }));
    const sym = await page.evaluate(() => SYMS[0]);
    await seed(page, state({ days: days(10, i => ({ ...full(i), ...(i < 4 ? { sym: [sym] } : {}) })) }));
    const points = (await page.evaluate(() => generateTalkingPoints())).join('\n');
    expect(points).not.toContain('der Tage erfasst');
    expect(points).toContain(`${sym} in der ersten Hälfte an 4 Tagen genannt, in der zweiten Hälfte an 0 Tagen`);
  });

  test('real gaps in the days so far are still reported', async ({ page }) => {
    await open(page, state({ days: days(4, full) }));
    expect((await page.evaluate(() => generateTalkingPoints())).join('\n')).toContain('Gewicht an nur 40% der Tage erfasst');
  });

  test('a round archived early is judged by the days it ran', async ({ page }) => {
    const old = blankState({ settings: { start: '2025-10-01', days: 90 }, days: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [addDays('2025-10-01', i), full(9)])) });
    await open(page, state({ archive: [{ archivedAt: '2025-10-10', label: '2025-10-01 – 2025-12-29', data: old }] }));
    await openTab(page, 'set');
    await page.locator('[data-arview="0"]').click();
    await expect(page.locator('#reportViewPage')).toContainText('Gewicht');
    await expect(page.locator('#reportViewPage')).not.toContainText('der Tage erfasst');
  });
});

test.describe('Medication doses', () => {
  const med = { id: 'm1', name: 'Testmed A', dose: '10 mg', category: 'Medikament', startedAt: START, stoppedAt: null };
  async function change(page, dose, date) {
    const answers = [dose, date], reply = d => d.accept(answers.shift());
    page.on('dialog', reply);
    await page.locator('[data-mdose="0"]').click();
    page.off('dialog', reply);
  }
  test('an earlier dose change entered later keeps the current dose and the right history', async ({ page }) => {
    await open(page, state({ settings: { meds: [med] } }));
    await openTab(page, 'set');
    await change(page, '30 mg', '2026-01-12');
    await change(page, '20 mg', '2026-01-08');
    const s = await stored(page);
    expect(s.settings.meds[0].dose).toBe('30 mg');
    expect([...s.doseChanges].sort((a, b) => a.date < b.date ? -1 : 1).map(c => [c.date, c.oldDose, c.newDose])).toEqual([
      ['2026-01-08', '10 mg', '20 mg'], ['2026-01-12', '20 mg', '30 mg']]);
    expect(await page.evaluate(() => ['2026-01-06', '2026-01-09', '2026-01-13'].map(d => medDoseOnDate(S.settings.meds[0], d)))).toEqual(['10 mg', '20 mg', '30 mg']);
  });
  test('two changes on the same day: the one entered last is the current dose', async ({ page }) => {
    await open(page, state({ settings: { meds: [med] } }));
    await openTab(page, 'set');
    await change(page, '20 mg', TODAY);
    await change(page, '15 mg', TODAY);
    expect((await stored(page)).settings.meds[0].dose).toBe('15 mg');
    expect(await page.evaluate(d => medDoseOnDate(S.settings.meds[0], d), TODAY)).toBe('15 mg');
  });
});

test.describe('What is being typed', () => {
  // On an iPhone a tap on a button leaves the field focused, so the page itself must save it first.
  async function typeThenTap(page, field, button) {
    await page.locator(field).focus();
    await page.keyboard.type('77');
    await page.evaluate(b => document.querySelector(b).click(), button);
    await page.evaluate(() => document.activeElement.blur());
  }

  test('is saved to its own day when another day is tapped', async ({ page }) => {
    await open(page);
    await typeThenTap(page, '#f_w', '#strip [data-date="2026-01-13"]');
    const { days } = await stored(page);
    expect(days[TODAY]).toEqual({ w: 77 });
    expect(days['2026-01-13']).toBeUndefined();
  });

  test('is saved to its own week when the next week is tapped', async ({ page }) => {
    await open(page);
    await openTab(page, 'week');
    await typeThenTap(page, '#w_waist', '[data-wnav="-1"]');
    const { weeks } = await stored(page);
    expect(weeks[2].waist).toBe(77);
    expect(weeks[1]?.waist).toBeUndefined();
  });
});

test('a finished week shows its review open without remembering that as a tap', async ({ page }) => {
  const done = { waist: 90, rhr: 60, sleep: 7, stress: 30, steps: 8000 };
  await open(page, state({ days: { [START]: { w: 90 }, [TODAY]: { w: 89 } }, weeks: { 1: done } }), { defaultView: true });
  await openTab(page, 'week');
  await page.locator('[data-wnav="-1"]').click();
  await expect(page.locator('#weekRecap details')).toHaveAttribute('open', '');
  await page.waitForTimeout(100); // "toggle" fires later
  await page.locator('[data-wnav="1"]').click();
  await expect(page.locator('#weekRecap details')).not.toHaveAttribute('open', '');
  await page.locator('#weekRecap summary').click(); // a real tap is remembered
  await page.reload();
  await openTab(page, 'week');
  await expect(page.locator('#weekRecap details')).toHaveAttribute('open', '');
});

test.describe('Past midnight with the app still on the screen', () => {
  const LATE = new Date(2026, 0, 14, 23, 59, 0);
  test('Heute moves on to the new day by itself', async ({ page }) => {
    await page.clock.install({ time: LATE });
    await gotoApp(page);
    await seed(page, state());
    await expect(page.locator('#dpick')).toHaveValue(TODAY);
    await page.clock.runFor(120000);
    await expect(page.locator('#dpick')).toHaveValue('2026-01-15');
  });
  test('it waits while something is being typed', async ({ page }) => {
    await page.clock.install({ time: LATE });
    await gotoApp(page);
    await seed(page, state());
    await page.locator('#f_c').pressSequentially('2');
    await page.clock.runFor(120000);
    await page.locator('#f_c').pressSequentially('0');
    await page.locator('#f_c').blur();
    expect((await stored(page)).days).toEqual({ [TODAY]: { c: 20 } });
    await page.clock.runFor(60000);
    await expect(page.locator('#dpick')).toHaveValue('2026-01-15');
  });
  test('Essen moves on to the new day by itself', async ({ page }) => {
    await page.clock.install({ time: LATE });
    await page.goto('/essen/index.html');
    const before = await page.evaluate(() => renderedDate);
    await page.clock.runFor(120000);
    expect([before, await page.evaluate(() => renderedDate)]).toEqual([TODAY, '2026-01-15']);
  });
});

test.describe('Training', () => {
  const session = { id: 1, date: new Date(2026, 0, 12, 18).toISOString(), type: 'A', mins: 40, entries: { goblet: [{ w: 20, r: 10 }, { w: 20, r: 10 }] } };
  async function gym(page, sessions) {
    await page.clock.setFixedTime(NOW);
    await page.goto('/index.html');
    await page.evaluate(s => localStorage.setItem('gymlog.v1', JSON.stringify({ sessions: s, draft: null })), sessions);
    await page.goto('/gym/index.html');
  }
  const load = (page, data) => page.locator('#file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });

  test('a damaged file is refused and the training data stays', async ({ page }) => {
    page.on('dialog', d => d.accept());
    await gym(page, [session]);
    await page.locator('[data-t="data"]').click();
    for (const bad of [{ sessions: [{}] }, { sessions: [{ ...session, entries: { goblet: [null] } }] }, { sessions: [{ ...session, type: 'X' }] }, { sessions: [{ ...session, date: 'gestern' }] }, { sessions: [{ ...session, entries: { goblet: 5 } }] }]) {
      await load(page, bad);
      await expect(page.locator('.toast')).toHaveText('Keine gültige Trainingsdatei');
      expect((await stored(page, 'gymlog.v1')).sessions).toEqual([session]);
      await page.evaluate(() => document.querySelector('.toast').remove());
    }
    await load(page, { sessions: [{ ...session, id: 2 }] });
    await expect(page.locator('.toast')).toHaveText('Datei geladen');
    expect((await stored(page, 'gymlog.v1')).sessions.map(s => s.id)).toEqual([2]);
  });

  test('an exercise logged without a weight gets no advice about 0 kg', async ({ page }) => {
    const none = [{ w: 0, r: 10 }, { w: 0, r: 10 }, { w: 0, r: 10 }];
    await gym(page, [{ ...session, entries: { goblet: none, rdl: [{ w: 0, r: 5 }] } }]);
    await page.locator('[data-act="start"][data-type="A"]').click();
    for (const id of ['goblet', 'rdl']) {
      const card = page.locator(`[data-exc="${id}"]`);
      await expect(card).not.toContainText('Bei 0 kg');
      await expect(card).not.toContainText('Tippen für');
      await expect(card.locator('.hint')).toHaveText('Letztes Mal ohne Gewicht gespeichert. Trag heute dein Gewicht ein.');
    }
  });

  test('the export carries the local date', async ({ browser }) => {
    const context = await browser.newContext({ timezoneId: 'Europe/Berlin' }), page = await context.newPage();
    await gym(page, [session]);
    await page.clock.setFixedTime(new Date('2026-01-14T00:30:00+01:00'));
    await page.locator('[data-t="data"]').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="export"]').click()]);
    expect(file.suggestedFilename()).toBe('gym-log-2026-01-14.json');
    await context.close();
  });
});

test('a tap beside the Mahlzeit settings keeps what was typed', async ({ page }) => {
  await page.goto('/mahlzeit/index.html');
  await page.locator('#navstats').click();
  await page.locator('#opensettings').click();
  await page.locator('#wKg').fill('91');
  await page.locator('#setsheet').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('#setsheet')).not.toHaveClass(/on/);
  expect((await stored(page, 'mahlzeit.v1')).weight).toBe(91);
});

// GitHub Pages lets browsers keep a file for ten minutes. An update inside that time must still fetch the new files.
test.describe('Update', () => {
  let server, version, address;
  const worker = require('fs').readFileSync(require('path').join(__dirname, '../sw.js'), 'utf8');
  test.beforeEach(async () => {
    version = 1;
    server = http.createServer((req, res) => {
      const path = req.url.split('?')[0], html = path.endsWith('/') || path.endsWith('.html');
      res.writeHead(200, { 'Content-Type': html ? 'text/html' : 'application/javascript', 'Cache-Control': path === '/sw.js' ? 'no-cache' : 'max-age=600' });
      res.end(path === '/sw.js' ? worker.replace(/(CACHE_NAME = ')[^']+/, `$1test-v${version}`) : html ? `<p>version ${version}</p>` : `/* ${version} */`);
    });
    await new Promise(done => server.listen(0, done));
    address = `http://localhost:${server.address().port}`;
  });
  test.afterEach(() => new Promise(done => { server.closeAllConnections(); server.close(done); }));

  test('shortly after the last visit loads the new files, also at the address without index.html', async ({ page }) => {
    await page.goto(address + '/');
    await page.goto(address + '/index.html');
    version = 2;
    await page.evaluate(async () => {
      const ready = new Promise(done => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
      await navigator.serviceWorker.register('/sw.js'); await ready;
    });
    // Opened again, as after closing the app: WebKit may show a page it still holds in memory once more.
    const context = page.context();
    await page.close();
    const again = await context.newPage();
    for (const path of ['/index.html', '/']) {
      await again.goto(address + path);
      await expect(again.locator('p'), path).toHaveText('version 2');
    }
  });
});
