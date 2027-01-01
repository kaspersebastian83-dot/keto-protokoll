const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, addDays, today } = require('./helpers');

// Regression tests for the interface review of 1.27.0 (released as 1.28.0). All values are made up.
const START = addDays(today(), -30);
const yesterday = addDays(today(), -1);
const plan = (...on) => Object.fromEntries(['w', 'g', 'k', 'bp', 'p'].map(id => [id, { mode: on.includes(id) ? 'daily' : 'optional', weekdays: [] }]));
const settings = { start: START, days: 90, carbGoal: 50, questions: '', lastBackup: null, name: '', meds: [] };
const day = page => page.evaluate(() => JSON.parse(localStorage.getItem('ketoProtokoll_v1')).days[today()] || {});
async function check(page, due, last) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoApp(page);
  await seed(page, blankState({ days: { [yesterday]: last }, settings: { ...settings, measurementSchedule: plan(due) } }));
  await page.click('#morningCheckOpen');
}
const BP = { sys1: 124, dia1: 81, sys2: 122, dia2: 79, sys: 123, dia: 80 };
async function tape(page, weeks = { 4: { waist: 95 } }) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoApp(page);
  await seed(page, blankState({ weeks, settings }));
  await page.evaluate(() => { curWeek = 5; show('week'); });
  await page.click('[data-tape]');
}
const contrast = (page, selector, ground) => page.evaluate(([selector, ground]) => {
  const parse = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = c => c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const el = document.querySelector(selector), cs = getComputedStyle(el), back = parse(getComputedStyle(document.documentElement).getPropertyValue(ground));
  const front = parse(cs.color).map((v, i) => v * cs.opacity + back[i] * (1 - cs.opacity)), [a, b] = [lum(front), lum(back)].sort((x, y) => y - x);
  return (a + .05) / (b + .05);
}, [selector, ground]);

test.describe('Health values', () => {
  test('a double tap does not store the blood pressure of yesterday as today', async ({ page }) => {
    await check(page, 'bp', BP);
    await page.evaluate(() => { const b = document.querySelector('#mcNext'); b.click(); b.click(); });
    await expect(page.locator('#mcWarn')).toContainText('Noch vom letzten Mal');
    await expect(page.locator('#mcNext')).toHaveText('Trotzdem eintragen');
    expect((await day(page)).sys1).toBeUndefined();
    await page.click('#mcNext'); // waits until the button takes taps again
    expect(await day(page)).toMatchObject({ sys1: 123, dia1: 80 });
  });

  test('changing the value takes the question back', async ({ page }) => {
    await check(page, 'bp', BP);
    await page.click('#mcNext');
    await page.getByRole('button', { name: 'Systolisch 1 mehr' }).click();
    await expect(page.locator('#mcWarn')).toBeHidden();
    await expect(page.locator('#mcNext')).toHaveText('124/80 eintragen');
    await expect(page.locator('#mcNext')).not.toHaveAttribute('aria-disabled');
  });

  test('a number field asks in the same way', async ({ page }) => {
    await check(page, 'g', { g: 90 });
    await page.fill('#mc_g', '20');
    await page.evaluate(() => { const b = document.querySelector('#mcNext'); b.click(); b.click(); });
    await expect(page.locator('#mcNext')).toHaveText('Trotzdem eintragen');
    expect((await day(page)).g).toBeUndefined();
    await page.fill('#mc_g', '92');
    await expect(page.locator('#mcNext')).toHaveText('Speichern');
    await page.click('#mcNext');
    expect((await day(page)).g).toBe(92);
  });

  test('the scale and Heute refuse a weight that cannot be', async ({ page }) => {
    await check(page, 'w', { w: 82 });
    for (const value of ['0', '-80', '500']) {
      await page.fill('#mc_w', value);
      await page.click('#mcNext');
      await page.click('#mcNext');
      await expect(page.locator('#mcWarn')).toHaveText('Bitte ein Gewicht zwischen 30 und 250 kg eingeben');
    }
    expect((await day(page)).w).toBeUndefined();
    await page.keyboard.press('Escape');
    await expect(page.locator('#morningCheckOpen')).toBeFocused(); // Heute is drawn again when the dialog closes
    for (const value of ['-80', '820']) {
      await page.fill('#f_w', value);
      await page.locator('#f_w').blur();
      await expect(page.locator('#hint_w')).toContainText('Nicht gespeichert');
    }
    expect((await day(page)).w).toBeUndefined();
    await page.fill('#f_w', '82,4');
    await page.locator('#f_w').blur();
    expect((await day(page)).w).toBe(82.4);
  });

  test('the tape measure asks about a big step and stores it after a second answer', async ({ page }) => {
    await tape(page);
    const waist = () => page.evaluate(() => JSON.parse(localStorage.getItem('ketoProtokoll_v1')).weeks[5]?.waist);
    await page.fill('#band_cm', '115');
    await page.evaluate(() => { const b = document.querySelector('#wtSave'); b.click(); b.click(); });
    await expect(page.locator('#wtWarn')).toContainText('Großer Sprung');
    await expect(page.locator('#wtSave')).toHaveText('Trotzdem eintragen');
    expect(await waist()).toBeUndefined();
    await page.click('#wtSave');
    expect(await waist()).toBe(115);
  });

  test('a usual step on the tape measure is stored at once', async ({ page }) => {
    await tape(page);
    await page.fill('#band_cm', '94');
    await page.click('#wtSave');
    await expect(page.locator('#wtSave')).toHaveText('Fertig');
  });

  test('changes of lab values carry no judgement in their colour', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings, labs: [{ name: 'HDL', unit: 'mg/dl', range: '> 40', base: '60', end: '48' }, { name: 'eGFR', unit: 'ml/min', range: '> 60', base: '80', end: '95' }] }));
    await page.evaluate(() => show('lab'));
    const cells = page.locator('.labvals td[data-label="Änderung"] span');
    await expect(cells).toHaveText(['−12', '+15']);
    expect(new Set(await cells.evaluateAll(all => all.map(x => getComputedStyle(x).color))).size).toBe(1);
    expect(await page.evaluate(() => delta('60', '48'))).toBe('−12');
  });
});

test.describe('Layout', () => {
  for (const [name, start] of [['scale', page => check(page, 'w', { w: 82 })], ['monitor', page => check(page, 'bp', BP)], ['tape measure', page => tape(page)]])
    test(`a phone held sideways shows the save button of the ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 844, height: 340 });
      await start(page);
      const button = await page.locator('dialog[open] .btn.primary').boundingBox(), dialog = await page.locator('dialog[open]').boundingBox();
      const device = await page.locator('dialog[open] .geraet').boundingBox();
      expect(button.y + button.height).toBeLessThanOrEqual(dialog.y + dialog.height);
      expect(dialog.y + dialog.height).toBeLessThanOrEqual(340);
      expect(button.x).toBeGreaterThan(device.x + device.width);
    });

  test('the answers on Heute fit into their buttons at every width', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...settings, meds: [{ id: 'm1', name: 'Testpräparat mit einem langen Namen', dose: '10 mg', time: 'morgens', kind: 'med' }] } }));
    for (const width of [360, 450, 451, 500, 540, 541, 700, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const bad = await page.evaluate(() => [document.documentElement.scrollWidth > innerWidth && 'page', ...[...document.querySelectorAll('#v-day .seg button, #carbCalcOpen')].map(b => {
        const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), box = b.getBoundingClientRect();
        return (t.left < box.left || t.right > box.right || r.getClientRects().length > 1) && b.textContent;
      })].filter(Boolean));
      expect(bad, `width ${width}`).toEqual([]);
    }
  });

  for (const scheme of ['light', 'dark'])
    test(`the number on the tape measure is readable (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await tape(page);
      expect(await contrast(page, '#band_cm', '--g-a')).toBeGreaterThanOrEqual(3); // the old value, paler
      await page.fill('#band_cm', '95');
      expect(await contrast(page, '#band_cm', '--g-a')).toBeGreaterThanOrEqual(3);
    });

  test('the tabs at the top have a dense background in every area', async ({ page }) => {
    for (const url of ['/index.html', '/essen/index.html', '/gym/index.html']) {
      await page.goto(url);
      const [tabs, strong] = await page.evaluate(() => [document.querySelector('.tabs'), document.documentElement].map((el, i) => getComputedStyle(el).getPropertyValue(i ? '--lg-strong' : '--lg').trim()));
      expect(tabs, url).toBe(strong);
    }
  });

  test('the comparison chart is drawn for the phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page);
    const days = {}; for (let i = 0; i < 10; i++) days[addDays(START, i)] = { c: 30 + i, k: 1 + i / 10 };
    await seed(page, blankState({ days, settings }));
    await page.evaluate(() => show('trend'));
    await expect(page.locator('#cmpChart svg')).toHaveAttribute('viewBox', '0 0 360 230');
    const text = await page.locator('#cmpChart svg text').first().boundingBox();
    expect(text.height).toBeGreaterThan(11);
    expect(await page.locator('#cmpA').evaluate(s => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(s).font; return c.measureText('Blutdruck diastolisch').width < s.clientWidth - 34; })).toBe(true);
    await page.setViewportSize({ width: 900, height: 844 });
    await expect(page.locator('#cmpChart svg')).toHaveAttribute('viewBox', '0 0 600 170');
  });

  test('chart axes have round marks that hold all values', async ({ page }) => {
    await gotoApp(page);
    const marks = await page.evaluate(() => [[101, 98.9], [82, 89], [0.4, 1.4, 0.5, 3], [72, 138], [6100, 11250], [95], [0.52, 0.58], [0]].map(v => ({ v, ...axisMarks(v) })));
    expect(marks[0].marks).toEqual([98, 99, 100, 101, 102]);
    expect(marks[1].marks).toEqual([80, 82.5, 85, 87.5, 90]);
    expect(marks[2].marks).toEqual([0, 1, 2, 3, 4]);
    for (const m of marks) {
      expect(m.marks).toHaveLength(5);
      expect(m.lo).toBeLessThanOrEqual(Math.min(...m.v));
      expect(m.hi).toBeGreaterThanOrEqual(Math.max(...m.v));
      for (const x of m.marks) expect(Number(x.toFixed(m.dec))).toBeCloseTo(x, 8);
    }
  });

  test('a number beyond all limits is refused and cannot stop the charts', async ({ page }) => {
    await gotoApp(page);
    expect(await page.evaluate(() => [num('1e309'), num('82,4')])).toEqual([null, 82.4]);
    expect(await page.evaluate(() => [[Infinity], [NaN, 5], [], [1e-320], ['82', 'abc']].map(v => axisMarks(v).marks.length))).toEqual([5, 5, 5, 5, 5]);
    await page.evaluate(start => { S.settings.start = start; S.weeks[1] = { rhr: Infinity }; show('trend'); }, START);
    await expect(page.locator('#fixedCharts')).toBeVisible();
  });

  test('long medicine and lab names are not cut off on wider screens', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...settings, meds: [{ id: 'm1', name: 'Testpräparat mit einem langen Namen B', dose: '400 mg', category: 'Medikament', startedAt: START, stoppedAt: null }] }, labs: [{ name: 'LDL-Cholesterin', unit: 'mg/dl', range: '', base: '', end: '' }] }));
    for (const width of [601, 640, 681, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => show('set'));
      expect(await page.locator('.medtbl [data-mk="name"]').evaluate(x => x.scrollWidth - x.clientWidth), `medicine ${width}`).toBeLessThanOrEqual(0);
      expect(await page.locator('[data-mdose]').evaluate(x => { const r = document.createRange(); r.selectNodeContents(x); return r.getClientRects().length; })).toBe(1);
      await page.evaluate(() => show('lab'));
      expect(await page.locator('.labvals [data-lk="name"]').evaluate(x => x.scrollWidth - x.clientWidth), `lab ${width}`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('Keyboard and screen reader', () => {
  test('a sheet in Mahlzeit keeps the page behind it out of reach and gives the focus back', async ({ page }) => {
    await page.goto('/mahlzeit/index.html');
    const behind = () => page.evaluate(() => [...document.querySelectorAll('.screen,.toolbar,.bar')].map(x => x.inert));
    for (const [open, sheet, close] of [['#navstats', '#statssheet', '#statsclose'], ['.quickadd', null], ['#cartbtn', '#cartsheet', '#cartclose']]) {
      await page.locator(open).first().focus();
      await page.keyboard.press('Enter');
      if (!sheet) continue;
      await expect(page.locator(sheet)).toHaveAttribute('role', 'dialog');
      await expect(page.locator(close)).toBeFocused();
      expect(await behind()).toEqual([true, true, true]);
      expect(await page.locator(close).evaluate(b => b.offsetHeight)).toBeGreaterThanOrEqual(44); // boundingBox is a fraction off while the sheet slides in
      await page.keyboard.press('Enter');
      await expect(page.locator(sheet)).not.toHaveClass(/on/);
      expect(await behind()).toEqual([false, false, false]);
      await expect(page.locator(open)).toBeFocused();
    }
  });

  test('the page stays out of reach through the question and the lab, and is back afterwards', async ({ page }) => {
    await page.goto('/mahlzeit/index.html');
    const behind = () => page.evaluate(() => document.querySelector('.screen').inert);
    await page.locator('.quickadd').first().click();
    await page.click('#cartbtn');
    await page.click('#tobefund');
    await expect(page.locator('#confirmcontinue')).toBeFocused();
    expect(await behind()).toBe(true);
    await page.click('#confirmback');
    expect(await behind()).toBe(true);
    await page.click('#cartclose');
    expect(await behind()).toBe(false);
  });

  test('the rest in Training can be skipped with the keyboard', async ({ page }) => {
    await page.goto('/gym/index.html');
    await page.locator('[data-act="start"]').first().click();
    await page.locator('.chk').first().click();
    const rest = page.getByRole('button', { name: /Pause\. Tippen zum Überspringen/ });
    await rest.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#restbar')).toBeHidden();
    await expect(page.locator('.set.next .chk')).toBeFocused();
  });

  test('Vorkochen asks before it clears the ticks', async ({ page }) => {
    await page.goto('/essen/index.html');
    await page.evaluate(() => { document.querySelectorAll('details').forEach(d => { d.open = true; }); });
    const prep = () => page.evaluate(() => JSON.parse(localStorage.getItem('ketoEssen_v1') || '{}').prep?.length || 0);
    await page.locator('[role="tab"]', { hasText: 'Vorkochen' }).click();
    await page.locator('#prepReset').scrollIntoViewIfNeeded();
    await page.evaluate(() => change(s => { s.prep = [0]; }));
    page.once('dialog', d => d.dismiss());
    await page.click('#prepReset');
    expect(await prep()).toBe(1);
    page.once('dialog', d => d.accept());
    await page.click('#prepReset');
    expect(await prep()).toBe(0);
  });
});

test('wording: a scale is not a unit, and the settings speak German', async ({ page }) => {
  await gotoApp(page);
  expect(await page.evaluate(() => [unitText('0–100'), unitText('kg'), summaryDeltaText({ delta: -5, digits: 0, unit: '0–100' }), summaryDeltaText({ delta: -5, digits: 0, unit: 'kg' })])).toEqual(['(Skala 0–100)', 'kg', '−5', '−5 kg']);
  await seed(page, blankState({ settings: { ...settings, commitment: { enabled: true, statement: '', reason: '', agreedRule: '' } } }));
  await expect(page.locator('#commitmentToday')).toHaveAttribute('aria-label', '90-Tage-Vorsatz');
  await page.evaluate(() => show('set'));
  await expect(page.locator('#commitmentSettings')).toContainText('90-Tage-Vorsatz aktivieren');
  await expect(page.locator('#v-set')).not.toContainText('Commitment');
});
