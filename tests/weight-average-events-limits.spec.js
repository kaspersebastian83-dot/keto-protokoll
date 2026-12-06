const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays } = require('./helpers');

// Synthetic values only.
function weights(values, extra = {}) {
  const start = addDays(today(), -(values.length - 1)), days = {};
  values.forEach((w, i) => { if (w != null) days[addDays(start, i)] = { w }; });
  return blankState({ settings: { ...blankState().settings, start, days: 90 }, days, ...extra });
}

test.describe('7-day weight mean', () => {
  test('needs three weights in seven days and averages only stored values', async ({ page }) => {
    await gotoApp(page);
    await seed(page, weights([90, null, 89, null, 88]));
    expect(await page.evaluate(() => weightAvgAt(today()))).toBe(89);
    expect(await page.evaluate(() => weightAvgAt(addDays(today(), -2)))).toBeNull(); // only two values by then
    await seed(page, weights([92, 92, 92, 92, 92, 92, 92, 90, 90, 90, 90, 90, 90, 90]));
    expect(await page.evaluate(() => weightAvgChange(today()))).toEqual({ now: 90, before: 92, delta: -2 });
  });

  test('the weight chart shows single readings as dots and the mean as a line, on screen and in print', async ({ page }) => {
    await gotoApp(page);
    await seed(page, weights([92, 91.6, 91.8, 91.2, 91, 90.8, 90.6, 90.4]));
    await page.click('nav button[data-tab="trend"]');
    const chart = page.locator('#fixedCharts figure').first();
    await expect(chart.locator('circle.raw')).toHaveCount(8);
    await expect(chart.locator('path.avg')).toHaveCount(1);
    expect((await chart.locator('path.avg').getAttribute('d')).split('L')).toHaveLength(6); // from the 3rd reading on
    await expect(chart.locator('.chart-meta')).toContainText('8 dargestellte Werte'); // the mean is not counted as data
    await expect(chart).toContainText('Linie: 7-Tage-Mittel');
    const printed = await page.evaluate(() => chartSet()[0]);
    expect(printed).toContain('class="s1 avg"');
    expect(printed).toContain('7-Tage-Mittel');
  });

  test('the weight tile and the morning check show the mean and its change to the week before', async ({ page }) => {
    await gotoApp(page);
    await seed(page, weights([92, 92, 92, 92, 92, 92, 92, 90, 90, 90, 90, 90, 90, null]));
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ketoProtokoll_v1')); localStorage.setItem('ketoProtokoll_v1', JSON.stringify(s)); });
    await page.click('#morningCheckOpen');
    await page.fill('#mc_w', '90');
    await page.click('#mcNext');
    await page.click('#mcClose');
    await expect(page.locator('#mcHint')).toBeHidden();
    await page.click('#morningCheckOpen'); // reopen: nothing left except the rest; finish screen after skipping all
    for (let i = 0; i < 6; i++) { if (await page.locator('#mcSkip').isVisible()) await page.click('#mcSkip'); }
    await expect(page.locator('#mcHint')).toContainText('Gewicht im 7-Tage-Mittel: 90 kg (−2 kg zur Vorwoche).');
    await page.click('#mcNext');
    await expect(page.locator('#todayTrends .tt-tile').first().locator('.tt-sub')).toHaveText('Ø7 90 (−2)');
  });
});

test.describe('Event markers', () => {
  test('an event entered on Heute is saved, marked in the charts, the week recap and the report', async ({ page }) => {
    await gotoApp(page);
    await seed(page, weights([92, 91.8, 91.6, 91.4]));
    await page.click('[data-ev="Urlaub"]');
    await expect(page.locator('#f_ev')).toHaveValue('Urlaub');
    await expect(page.locator('[data-ev="Urlaub"]')).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ketoProtokoll_v1'))).days[today()].ev).toBe('Urlaub');
    await page.fill('#f_ev', 'Geburtstag');
    await page.locator('#f_ev').blur();
    expect(await page.evaluate(() => S.days[today()].ev)).toBe('Geburtstag');
    await expect(page.locator('[data-ev="Urlaub"]')).toHaveAttribute('aria-pressed', 'false');

    await page.click('nav button[data-tab="trend"]');
    // Every drawn chart carries the marker (weight, and carbs with its limit line); empty charts draw nothing.
    for (const i of [0, 4]) await expect(page.locator('#fixedCharts figure').nth(i).locator('line.evm')).toHaveCount(1);
    await expect(page.locator('#fixedCharts figure').nth(1).locator('svg')).toHaveCount(0);
    expect(await page.evaluate(() => chartSet().filter(html => html.includes('class="evm"')).length)).toBe(2);
    await expect(page.locator('#fixedCharts figure').first().locator('svg text', { hasText: 'Geburtstag' })).toHaveCount(1);
    await page.click('nav button[data-tab="week"]');
    await expect(page.locator('#weekRecap')).toContainText('Geburtstag');
    expect(await page.evaluate(() => reportHTML())).toContain('<b>Ereignisse:</b>');
  });

  test('tapping the selected chip again clears the event', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.click('[data-ev="Krank"]');
    await page.click('[data-ev="Krank"]');
    await expect(page.locator('#f_ev')).toHaveValue('');
    expect(await page.evaluate(() => (S.days[today()] || {}).ev)).toBeUndefined();
  });
});

test.describe('Within the agreed limits', () => {
  function withLimits() {
    const base = blankState().settings, start = addDays(today(), -4);
    const alerts = { ...base.alerts, sysMax: 140, diaMax: 90, gMax: 110 };
    const days = {
      [start]: { sys1: 130, dia1: 85, g: 100 },
      [addDays(start, 1)]: { sys1: 145, dia1: 85, g: 100 },
      [addDays(start, 2)]: { sys1: 130, dia1: 85, sys2: 128, dia2: 95 },
      [addDays(start, 3)]: { sys1: 135, dia1: 80, g: 120, p: 70 },
    };
    return blankState({ settings: { ...base, start, alerts, alertHistory: [{ date: null, value: alerts }] }, days });
  }

  test('counts days with a value whose readings all stayed within, per measurement, using the dated limits', async ({ page }) => {
    await gotoApp(page);
    await seed(page, withLimits());
    const rows = await page.evaluate(() => withinLimits(S.settings.start, today()));
    expect(rows).toEqual([
      { id: 'bp', label: 'Blutdruck', days: 4, within: 2 },
      { id: 'g', label: 'Blutzucker', days: 3, within: 2 },
    ]); // pulse has a value but no agreed limit: not counted
    await page.click('nav button[data-tab="trend"]');
    await expect(page.locator('#limitsPanel [data-limit="bp"]')).toContainText('2 von 4');
    await expect(page.locator('#limitsPanel [data-limit="bp"] .recap-delta')).toHaveText('50 %');
    await expect(page.locator('#limitsPanel')).toContainText('mit dem Arzt vereinbarten Grenzen');
    const tops = await page.evaluate(() => ['#experimentSummary', '#limitsPanel'].map(s => document.querySelector(s).getBoundingClientRect().top));
    expect(tops[0]).toBeLessThan(tops[1]);
    await page.click('nav button[data-tab="week"]');
    await expect(page.locator('#weekRecap [data-limit="g"]')).toHaveText('Blutzucker 2 von 3 Tagen (67 %)');
    expect(await page.evaluate(() => reportHTML())).toContain('Innerhalb der vereinbarten Grenzen: Blutdruck an 2 von 4 Tagen (50 %)');
  });

  test('a blood pressure day counts only when a recorded reading has an agreed limit', async ({ page }) => {
    await gotoApp(page);
    const base = blankState().settings, start = addDays(today(), -2);
    const alerts = { ...base.alerts, sysMax: 140 }; // systolic limit only
    const days = { [start]: { dia1: 85 }, [addDays(start, 1)]: { sys1: 130, dia1: 99 }, [addDays(start, 2)]: { sys2: 150 } };
    await seed(page, blankState({ settings: { ...base, start, alerts, alertHistory: [{ date: null, value: alerts }] }, days }));
    expect(await page.evaluate(() => withinLimits(S.settings.start, today()))).toEqual([
      { id: 'bp', label: 'Blutdruck', days: 2, within: 1 }, // the diastolic-only day is not counted
    ]);
  });

  test('nothing is shown without agreed limits', async ({ page }) => {
    await gotoApp(page);
    const state = withLimits();
    state.settings.alerts = blankState().settings.alerts;
    state.settings.alertHistory = [{ date: null, value: blankState().settings.alerts }];
    await seed(page, state);
    await page.click('nav button[data-tab="trend"]');
    await expect(page.locator('#limitsPanel')).toHaveCount(0);
    expect(await page.evaluate(() => reportHTML())).not.toContain('Innerhalb der vereinbarten Grenzen');
  });
});
