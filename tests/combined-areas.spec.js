const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { gotoApp, blankState, seed, today, addDays, openTab } = require('./helpers');

const THURSDAY = new Date(2026, 0, 8, 9, 0);
const SUNDAY = new Date(2026, 0, 11, 9, 0);
const GYM = { sessions: [{ id: 1, date: '2026-01-06T10:00:00.000Z', type: 'A', mins: 40, entries: { goblet: [{ w: 10, r: 10 }] } }], draft: null };
const MAHLZEIT = { start: '2026-01-01', relapses: ['2026-01-03'], log: [], msDone: [], saves: 2, kcalAvoided: 900, euroSaved: 10.5, record: 0, why: '', letter: '', reward: '' };
const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const put = (page, key, value) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, value]);
const dayCarbs = async page => (await stored(page, 'ketoProtokoll_v1'))?.days?.['2026-01-08']?.c;

test.describe('Plan data', () => {
  test('meals add up, every prepped portion is eaten once, and frozen food is thawed the evening before', async ({ page }) => {
    await page.goto('/essen/index.html');
    const r = await page.evaluate(() => {
      const K = window.KetoPlan, count = {};
      for (const d of K.WEEK) for (const id of Object.values(d.meals || {})) count[id] = (count[id] || 0) + 1;
      return { count, totals: K.WEEK.map(d => d.meals ? Object.values(d.meals).reduce((n, id) => n + K.RECIPE[id].kh, 0) : null), evening: K.WEEK.map(d => d.evening.join(' ')) };
    });
    expect(r.totals).toEqual([null, 24, 28, 23, 29, 23, 30]);
    expect(r.count).toMatchObject({ muffins: 3, haehnchen: 3, rind: 3, lachs: 2, pute: 2, thunfisch: 2, chia: 2 });
    expect(r.evening[3]).toMatch(/Rind.*Lachs/);
    expect(r.evening[4]).toMatch(/Hähnchen.*2 Eimuffins/);
    expect(r.evening[5]).toMatch(/Rind.*Pute/);
  });

  test('damaged stored data falls back to a safe state', async ({ page }) => {
    await page.goto('/essen/index.html');
    await page.evaluate(() => localStorage.setItem('ketoEssen_v1', JSON.stringify({ eaten: { x: ['f'], '2026-01-08': ['f', 'zz'] }, prep: [0, 99], shop: { done: ['eier', 'nope'], prices: { eier: -1, feta: 199, nope: 5 }, own: [{ id: '"><b>', name: 'x' }], budget: 'viel' } })));
    expect(await page.evaluate(() => window.KetoPlan.load())).toEqual({ version: 1, eaten: { '2026-01-08': ['f'] }, prep: [0], shop: { done: ['eier'], prices: { feta: 199 }, own: [], budget: null }, fasts: [], fastGoal: 16 });
    await page.evaluate(() => localStorage.setItem('ketoEssen_v1', '{kaputt'));
    await page.reload();
    await expect(page.locator('#today')).toBeVisible();
  });
});

test.describe('Heute auf dem Plan', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(THURSDAY); });

  test('ticking meals changes no day value until the button is used, then offers to replace', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { start: '2026-01-01' } }));
    const card = page.locator('#dayPlan');
    await expect(card).toContainText('29 g');
    await expect(card.locator('#planCarbs')).toHaveCount(0);
    await card.getByLabel(/Skyr-Bowl/).check();
    await card.getByLabel(/Rind-Blumenkohlreis-Bowl/).check();
    expect(await dayCarbs(page)).toBeUndefined();
    await card.getByRole('button', { name: '20 g als Kohlenhydrate eintragen' }).click();
    expect(await dayCarbs(page)).toBe(20);
    await expect(page.locator('#f_c')).toHaveValue('20');
    await expect(card.locator('#planCarbs')).toHaveText('20 g sind als Tageswert eingetragen.');
    await page.locator('#f_c').fill('35');
    await page.locator('#f_c').blur();
    await expect(card.getByRole('button', { name: 'Tageswert 35 g durch 20 g ersetzen' })).toBeVisible();
    expect(await dayCarbs(page)).toBe(35);
  });

  test('shows gym, Mahlzeit and shopping state, and only on today', async ({ page }) => {
    await gotoApp(page);
    await put(page, 'gymlog.v1', GYM);
    await put(page, 'mahlzeit.v1', MAHLZEIT);
    await seed(page, blankState({ settings: { start: '2026-01-01' } }));
    const card = page.locator('#dayPlan');
    await expect(page.getByRole('link', { name: 'Training: 1 von 2 diese Woche, weiter mit B', exact: true })).toContainText('1 von 2');
    await expect(page.getByRole('link', { name: 'Ohne Fast Food: 5 Tage ohne', exact: true })).toContainText('5 Tage');
    await expect(card).toContainText('0 von 27 im Wagen');
    await expect(card).toContainText('Hähnchen und 2 Eimuffins vom Gefrierfach');
    await page.locator('[data-nav="-1"]').click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('#overview')).toBeHidden();
  });

  test('a damaged gym date does not break the diary', async ({ page }) => {
    await gotoApp(page);
    await put(page, 'gymlog.v1', { sessions: [{ date: { toString: null } }, ...GYM.sessions] });
    await page.reload();
    await expect(page.locator('[data-row="gym"]')).toContainText('1 von 2');
    await expect(page.locator('#f_c')).toBeVisible();
  });

  test('unreadable data of another area does not break the diary', async ({ page }) => {
    await gotoApp(page);
    await page.evaluate(() => { localStorage.setItem('gymlog.v1', '{'); localStorage.setItem('mahlzeit.v1', '[]'); localStorage.setItem('ketoEssen_v1', '7'); });
    await page.reload();
    await expect(page.locator('[data-row="gym"]')).toContainText('0 von 2');
    await expect(page.locator('#f_c')).toBeVisible();
  });
});

test('the overview counts measurements and meals and follows every change', async ({ page }) => {
  await page.clock.setFixedTime(THURSDAY);
  await gotoApp(page);
  await seed(page, blankState({ settings: { start: '2026-01-01' } }));
  const orb = page.locator('#overview .orb'), lit = orb.locator('path.on');
  const total = Number((await page.locator('[data-hint="due"]').textContent()).split(' von ')[1]) + 4;
  await expect(orb).toHaveAttribute('aria-label', new RegExp(`^Heute 0 von ${total} erledigt`));
  await expect(lit).toHaveCount(0);
  await page.locator('#dayPlan input').first().check();
  await expect(page.locator('[data-hint="plan"]')).toHaveText('1 von 4');
  await page.locator('#f_w').fill('88');
  await page.locator('#f_w').blur();
  await expect(page.locator('[data-hint="due"]')).toContainText('1 von');
  await expect(orb).toHaveAttribute('aria-label', new RegExp(`^Heute 2 von ${total} erledigt`));
  expect(await lit.count()).toBeGreaterThan(0);
  await expect(page.locator('[data-hint="diary"]')).toHaveText('0 von 4');
  await page.locator('[data-plan="y"]').click();
  await expect(page.locator('[data-hint="diary"]')).toHaveText('1 von 4');
});

test('the orb in the other areas follows meals and gym sets', async ({ page }) => {
  await page.clock.setFixedTime(THURSDAY);
  const orb = page.locator('.orb');
  await page.goto('/essen/index.html');
  await page.locator('[data-meal]').first().check();
  await expect(orb).toHaveAttribute('aria-label', '1 von 4 Mahlzeiten gegessen');
  for (const tab of ['vorkochen', 'rezepte', 'einkauf']) {
    await page.goto('/essen/index.html#' + tab);
    await expect(orb).toBeHidden();
  }
  await page.goto('/gym/index.html');
  await expect(orb).toHaveAttribute('aria-label', 'Diese Woche: 0 von 2');
  await page.getByRole('button', { name: 'Einheit A starten', exact: true }).click();
  await page.locator('[data-act="tick"]').first().click();
  await expect(orb).toHaveAttribute('aria-label', 'Sätze: 1 von 17');
  await page.goto('/mahlzeit/index.html');
  await expect(orb).toHaveAttribute('aria-label', '0 Tage ohne Fast Food');
});

test('the diary works without the orb script', async ({ page }) => {
  await page.context().route('**/orb.js', r => r.abort());
  await gotoApp(page);
  await expect(page.locator('[data-row="gym"]')).toBeVisible();
  await expect(page.locator('#f_c')).toBeVisible();
});

test('Sunday links to the prep steps and has no carbohydrate button', async ({ page }) => {
  await page.clock.setFixedTime(SUNDAY);
  await gotoApp(page);
  await page.locator('#dayPlan input').first().check();
  await expect(page.locator('#planCarbs')).toHaveCount(0);
  await page.getByRole('link', { name: 'Vorkochen für die Woche' }).click();
  await expect(page.locator('.tabs [aria-selected="true"]')).toHaveText('Vorkochen');
  await expect(page.locator('#view h2').first()).toHaveText('Vorkochen am Sonntag');
  await page.locator('[data-prep="0"]').check();
  await expect(page.locator('#prepCount')).toHaveText('1 von 10');
  await page.reload();
  await expect(page.locator('[data-prep="0"]')).toBeChecked();
});

test('a meal in the week plan opens its recipe and back returns', async ({ page }) => {
  await page.clock.setFixedTime(THURSDAY);
  await page.goto('/essen/index.html');
  await page.getByRole('button', { name: /Lachs mit grünen Bohnen/ }).click();
  await expect(page.locator('#r-lachs')).toHaveAttribute('open', '');
  await page.goBack();
  await expect(page.locator('#today')).toBeVisible();
});

test.describe('Einkauf', () => {
  test('adds up prices in the cart, names missing prices and shows the budget', async ({ page }) => {
    await page.goto('/essen/index.html#einkauf');
    const sum = page.locator('#summary');
    await expect(sum).toContainText('0 von 27 im Wagen');
    await expect(sum.locator('.big')).toBeHidden();
    await expect(page.locator('[data-price="eier"]')).toBeHidden(); // a plain checklist until prices are wanted
    await page.getByRole('button', { name: 'Preise eintragen' }).click();
    await expect(sum).toContainText('Noch keine Preise eingetragen');
    const price = async (id, v) => { await page.locator(`[data-price="${id}"]`).fill(v); await page.locator(`[data-price="${id}"]`).blur(); };
    await price('eier', '2,49'); await price('feta', '0.1'); await price('skyr', '0,2');
    for (const id of ['eier', 'feta', 'skyr', 'gurke']) await page.locator(`[data-item="${id}"]`).check();
    await expect(sum.locator('.big')).toHaveText('2,79 €');
    await expect(sum).toContainText('ohne 1 Artikel ohne Preis');
    await expect(sum).toContainText('24 Preise fehlen');
    await page.locator('[data-fold="budget"] summary').click();
    await page.locator('#budget').fill('2,50'); await page.locator('#budget').blur();
    await expect(sum).toContainText('0,29 € über dem Budget');
    await price('eier', 'abc');
    await expect(page.locator('[data-price="eier"]')).toHaveAttribute('aria-invalid', 'true');
    expect((await stored(page, 'ketoEssen_v1')).shop.prices.eier).toBe(249);
    await page.getByRole('button', { name: 'Preise ausblenden' }).click();
    await expect(page.locator('[data-price="eier"]')).toBeHidden();
    await expect(sum.locator('.big')).toHaveText('2,79 €'); // the running total stays
    await expect(page.locator('#budget')).toBeVisible();
  });

  test('own items are escaped and removable; a new trip keeps prices and own items', async ({ page }) => {
    await page.goto('/essen/index.html#einkauf');
    await page.locator('#addItem input').fill('<img src=x onerror=alert(1)>');
    await page.locator('#addItem button').click();
    await page.getByRole('button', { name: 'Preise eintragen' }).click();
    const own = page.locator('li:has([data-remove])');
    await expect(own).toContainText('<img src=x');
    await own.locator('[data-price]').fill('1,50'); await own.locator('[data-price]').blur();
    await own.locator('[data-item]').check();
    page.once('dialog', d => d.accept());
    await page.locator('[data-fold="budget"] summary').click();
    await page.locator('#shopReset').click();
    await expect(page.locator('#summary .big')).toHaveText('0,00 €');
    await expect(own.locator('[data-price]')).toHaveValue('1,50');
    await own.locator('[data-remove]').click();
    await expect(own).toHaveCount(0);
  });
});

test.describe('Backup with all areas', () => {
  const importFile = async (page, data) => {
    let message = '';
    page.once('dialog', d => { message = d.message(); d.accept(); });
    await page.locator('#importFile').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
    await expect.poll(() => message).not.toBe('');
    return message;
  };
  const ESSEN = { version: 1, eaten: {}, prep: [], shop: { done: ['eier'], prices: { eier: 249 }, own: [], budget: null } };

  test('round trip restores Essen, Gym and Mahlzeit, keeps a running gym session, and can be undone', async ({ page }) => {
    await gotoApp(page);
    await put(page, 'gymlog.v1', GYM); await put(page, 'mahlzeit.v1', MAHLZEIT); await put(page, 'ketoEssen_v1', ESSEN);
    await openTab(page, 'set');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#exp').click()]);
    const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    expect(backup.bereiche).toEqual({ essen: ESSEN, gym: GYM, mahlzeit: MAHLZEIT });

    const draft = { type: 'B', start: 5, entries: {} };
    await put(page, 'gymlog.v1', { sessions: [], draft }); await put(page, 'ketoEssen_v1', { ...ESSEN, shop: { ...ESSEN.shop, prices: {} } });
    expect(await importFile(page, backup)).toContain('Weitere Bereiche: Essen, Training, Mahlzeit');
    await expect.poll(async () => (await stored(page, 'gymlog.v1')).sessions.length).toBe(1);
    expect(await stored(page, 'gymlog.v1')).toEqual({ ...GYM, draft });
    expect((await stored(page, 'ketoEssen_v1')).shop.prices).toEqual({ eier: 249 });
    expect(await stored(page, 'ketoProtokoll_v1')).not.toHaveProperty('bereiche');

    page.once('dialog', d => d.accept());
    await page.locator('#restoreRecovery').click();
    await expect.poll(async () => (await stored(page, 'gymlog.v1')).sessions.length).toBe(0);
    expect((await stored(page, 'ketoEssen_v1')).shop.prices).toEqual({});
  });

  test('an old backup leaves the other areas alone; a damaged area is named and skipped', async ({ page }) => {
    await gotoApp(page);
    await put(page, 'gymlog.v1', GYM);
    const state = blankState({ settings: { name: 'Testperson' } });
    await importFile(page, state);
    await expect.poll(async () => (await stored(page, 'ketoProtokoll_v1')).settings.name).toBe('Testperson');
    expect(await stored(page, 'gymlog.v1')).toEqual(GYM);
    const message = await importFile(page, { ...state, settings: { ...state.settings, name: 'Zweite' }, bereiche: { gym: { sessions: [{ id: '"><b>' }] }, mahlzeit: MAHLZEIT } });
    expect(message).toContain('Nicht lesbar, wird ausgelassen: Training');
    await expect.poll(async () => (await stored(page, 'ketoProtokoll_v1')).settings.name).toBe('Zweite');
    expect(await stored(page, 'gymlog.v1')).toEqual(GYM);
    expect((await stored(page, 'mahlzeit.v1')).saves).toBe(2);
  });

  test('undoing an import removes areas that were empty before and leaves areas the backup did not contain', async ({ page }) => {
    await gotoApp(page);
    const damaged = { sessions: [{ id: 'x' }] };
    await put(page, 'gymlog.v1', damaged);
    await importFile(page, { ...blankState(), bereiche: { gym: GYM, mahlzeit: MAHLZEIT } });
    await expect.poll(async () => (await stored(page, 'mahlzeit.v1'))?.saves).toBe(2);
    await put(page, 'ketoEssen_v1', ESSEN);
    await openTab(page, 'set');
    page.once('dialog', d => d.accept());
    await page.locator('#restoreRecovery').click();
    await expect.poll(() => stored(page, 'mahlzeit.v1')).toBeNull();
    expect(await stored(page, 'gymlog.v1')).toEqual(damaged);
    expect(await stored(page, 'ketoEssen_v1')).toEqual(ESSEN);
  });

  test('deleting all protocol data keeps the other areas', async ({ page }) => {
    await gotoApp(page);
    await put(page, 'gymlog.v1', GYM);
    await openTab(page, 'set');
    page.once('dialog', d => d.accept());
    await page.locator('#reset').click();
    expect(await stored(page, 'gymlog.v1')).toEqual(GYM);
  });
});

test('the bar at the bottom reaches every part, without errors, third-party requests or sideways scrolling', async ({ page, context, baseURL }) => {
  const errors = [], foreign = [];
  page.on('pageerror', e => errors.push(e.message));
  context.on('request', r => { const u = new URL(r.url()); if (/^http/.test(u.protocol) && u.origin !== new URL(baseURL).origin) foreign.push(r.url()); });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await gotoApp(page);
    for (const [name, path, title] of [['Essen', 'essen/', 'Essen'], ['Training', 'gym/', 'Training'], ['Mahlzeit', 'mahlzeit/', 'Mahlzeit'], ['Verlauf', '', 'Verlauf'], ['Essen', 'essen/', 'Essen'], ['Heute', '', 'Heute']]) {
      const bar = page.locator('nav.bar');
      await expect(bar.locator('>a')).toHaveText(['Heute', 'Essen', 'Training', 'Verlauf']); // the same on every page
      if (name === 'Mahlzeit') await bar.locator('#moreBtn').click();
      await bar.getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/${path}index\\.html$`));
      await expect(page.locator('h1').first()).toHaveText(title);
      await expect(page.locator('nav.bar [aria-current="page"]')).toHaveText(name);
      await expect(page.locator('nav.bar #moreMenu')).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const box = await page.locator('nav.bar').boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await page.goto('/essen/index.html#einkauf');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
  expect(foreign).toEqual([]);
});

test('all areas open offline after one visit to the protocol', async ({ page, context, browserName }) => {
  await gotoApp(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const pages = [['/essen/index.html#einkauf', 'Essen'], ['/gym/index.html', 'Training'], ['/mahlzeit/index.html', /Mahlzeit/]];
  if (browserName === 'webkit') { // see pwa.spec.js: no offline navigation in Playwright WebKit
    for (const [url] of pages) expect(await page.evaluate(async u => !!(await caches.match(u)), url)).toBe(true);
    return;
  }
  await context.setOffline(true);
  for (const [url, heading] of pages) {
    await page.goto(url);
    await expect(page.locator('h1').first()).toHaveText(heading);
  }
  expect(await page.evaluate(async () => (await document.fonts.load('16px Inter')).length)).toBe(1);
  expect(await page.evaluate(async () => (await fetch('assets/redroom/redroom-liver.jpeg')).ok)).toBe(true);
  await context.setOffline(false);
});

test('a gym session and a Mahlzeit decision logged in the combined app show up on Heute', async ({ page }) => {
  await page.goto('/gym/index.html');
  await page.getByRole('button', { name: 'Einheit A starten', exact: true }).click();
  await page.locator('[data-act="tick"]').first().click();
  await page.goto('/index.html');
  const training = page.locator('#v-day [data-step="gym"]');
  await expect(page.getByRole('link', { name: 'Training: Einheit läuft', exact: true })).toBeVisible();
  await expect(training).toHaveAttribute('data-state', '');
  await page.goto('/gym/index.html');
  await page.getByRole('button', { name: 'Einheit beenden' }).click();
  await expect(page.locator('.tabs [aria-selected="true"]')).toHaveText('Fortschritt');
  await page.goto('/index.html');
  await expect(page.getByRole('link', { name: 'Training: 1 von 2 diese Woche, weiter mit B', exact: true })).toBeVisible();
  await expect(training).toHaveAttribute('data-state', 'done'); // trained today
  await put(page, 'mahlzeit.v1', { ...MAHLZEIT, start: addDays(today(), -3), relapses: [today()] });
  await page.reload();
  await page.locator('#dayMore summary').first().click();
  await expect(page.getByRole('link', { name: 'Ohne Fast Food: 0 Tage ohne', exact: true })).toBeVisible();
});

test.describe('Calm default view', () => {
  test('Heute starts with closed sections and opens one at a time', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page, { defaultView: true });
    await seed(page, blankState({ settings: { ...blankState().settings, start: addDays(today(), -3), lastBackup: today(), meds: [{ id: 'm1', name: 'Testmed A', dose: '10 mg', category: 'Medikament' }] } }));
    const sections = page.locator('#v-day details[data-day]'), open = page.locator('#v-day details[data-day][open]');
    await expect(sections.locator('h2')).toHaveText(['Messungen', 'Medikamente', 'Mahlzeiten', 'Über den Tag', 'Fortschritt']); // in the order of the day
    await expect(open).toHaveCount(0);
    await expect(page.locator('#morningCheckOpen')).toBeInViewport();
    await expect(page.locator('#f_c')).toBeHidden();
    await expect(page.locator('#dpick')).toBeHidden();
    await expect(page.locator('[data-hint="meds"]')).toHaveText('0 von 1');

    await page.locator('#todayDue summary').first().click();
    await expect(page.locator('#f_w')).toBeVisible();
    const diary = page.locator('details[data-day="diary"]>summary');
    await diary.click();
    await expect(open).toHaveCount(1);
    await expect(page.locator('#f_c')).toBeVisible();
    await expect(diary).toBeInViewport(); // the long section above closed at the same moment
    await page.locator('[data-plan="y"]').click(); // redrawing keeps the section open
    await expect(page.locator('#f_c')).toBeVisible();
    await expect(page.locator('[data-hint="diary"]')).toHaveText('1 von 4');

    await page.locator('#dayAll').click();
    await expect(open).toHaveCount(5);
    await page.reload();
    await expect(open).toHaveCount(5); // the choice is kept on this device
    await page.locator('#dayAll').click();
    await expect(open).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify(S).includes('dayAll'))).toBe(false);
  });

  test('alerts and the missing backup stay visible while everything else is closed', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    const settings = { ...blankState().settings, start: addDays(today(), -10) };
    settings.alerts = { ...settings.alerts, gMax: 150, action: 'Praxis anrufen' };
    settings.alertHistory = [{ date: null, value: settings.alerts }];
    const days = Object.fromEntries([...Array(10)].map((_, i) => [addDays(today(), -i), { w: 80, g: i ? 90 : 190 }]));
    await seed(page, blankState({ settings, days }));
    await expect(page.locator('#v-day .warnpanel').first()).toContainText('Praxis anrufen');
    await expect(page.locator('#backupWarn')).toBeVisible();
    await expect(page.locator('#v-day details[data-day][open]')).toHaveCount(0);
    await page.locator('#backupWarnDismiss').click();
    await expect(page.locator('#backupWarn')).toHaveCount(0);
    await expect(page.locator('[data-hint="plan"]')).toHaveText(/^0 von \d$/); // redrawing keeps the status of each section
  });

  test('Verlauf opens with the weight chart, Einstellungen with closed sections; the choice is kept', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, blankState());
    await openTab(page, 'trend');
    await expect(page.locator('#v-trend details.fold[open]')).toHaveCount(1);
    await expect(page.locator('[data-fold="chart-w"]')).toHaveAttribute('open', '');
    await page.locator('[data-fold="chart-k"]>summary').click();
    await openTab(page, 'set');
    await expect(page.locator('#v-set details.fold[open]')).toHaveCount(0);
    await page.reload();
    await openTab(page, 'trend');
    await expect(page.locator('[data-fold="chart-k"] figure')).toBeVisible();
  });

  test('the header reminder opens the backup section', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, blankState({ settings: { ...blankState().settings, start: addDays(today(), -20), lastBackup: addDays(today(), -8) }, days: Object.fromEntries([1, 2, 3, 4, 5].map(n => [addDays(today(), -n), { w: 80 }])) }));
    await page.locator('#nudge button').click();
    await expect(page.locator('#exp')).toBeInViewport();
  });

  test('a gym session shows one exercise at a time and moves on when it is done', async ({ page }) => {
    await page.goto('/gym/index.html');
    await page.getByRole('button', { name: 'Lieber Einheit B starten' }).click();
    const open = page.locator('details[data-exc][open]');
    await expect(open).toHaveAttribute('data-exc', 'legpress');
    for (let i = 0; i < 3; i++) await page.locator(`#set-legpress-${i} .chk`).click();
    await expect(open).toHaveCount(1);
    await expect(open).toHaveAttribute('data-exc', 'ohp');
    await expect(page.locator('[data-exc="legpress"] summary')).toContainText('3 von 3');
    await page.locator('[data-exc="lat"] summary').click(); // any other machine can come first
    await expect(open).toHaveAttribute('data-exc', 'lat');
    await page.locator('#set-lat-0 .chk').click();
    await expect(open).toHaveAttribute('data-exc', 'lat');
  });
});
