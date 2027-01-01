const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays } = require('./helpers');

// Synthetic values only.
function monthOfData() {
  const start = addDays(today(), -29), days = {};
  for (let i = 0; i < 29; i++) days[addDays(start, i)] = { w: 90 - i * 0.1, g: 100 - i * 0.2, k: 0.5 + i * 0.02, sys: 140 - i * 0.2, dia: 90 - i * 0.1 };
  return blankState({ settings: { ...blankState().settings, start, days: 90 }, days });
}
const dayValue = (page, field) => page.evaluate(([f, d]) => (S.days[d] || {})[f], [field, today()]);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ketoProtokoll_v1')));

test.describe('Trend card on Heute', () => {
  test('shows the latest value and the modeled trend delta for three values and opens Verlauf', async ({ page }) => {
    await gotoApp(page);
    await seed(page, monthOfData());
    const tiles = page.locator('#todayTrends .tt-tile');
    await expect(tiles).toHaveCount(3);
    await expect(tiles.nth(0).locator('.tt-label')).toHaveText('Gewicht');
    await expect(tiles.nth(0).locator('.tt-value')).toHaveText('87,2 kg');
    await expect(tiles.nth(0).locator('polyline')).toHaveCount(1);
    // The delta is the one Verlauf calculates, not a second calculation.
    const fromSummary = await page.evaluate(() => summaryDeltaText(experimentSummary(S, today()).rows.find(r => r.id === 'w'), false));
    await expect(tiles.nth(0).locator('.tt-delta')).toHaveText(`Δ ${fromSummary}`);
    expect(fromSummary.startsWith('−')).toBe(true);
    await expect(tiles.nth(1).locator('.tt-label')).toHaveText('Ketone');
    await expect(tiles.nth(2).locator('.tt-label')).toHaveText('Blutdruck sys');
    const top = await page.evaluate(() => ['#todayTrends', '#todayDue'].map(s => document.querySelector(s).getBoundingClientRect().top));
    expect(top[1]).toBeLessThan(top[0]); // what to do comes before what was reached
    await tiles.nth(0).click();
    await expect(page.locator('nav.bar [data-tab="trend"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#fixedCharts')).toBeVisible();
  });

  test('stays hidden without enough data and never claims a trend before one exists', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await expect(page.locator('#todayTrends')).toHaveCount(0);
    const start = addDays(today(), -3);
    await seed(page, blankState({ settings: { ...blankState().settings, start }, days: { [start]: { w: 90 }, [addDays(start, 1)]: { w: 89.8 } } }));
    const weight = page.locator('#todayTrends .tt-tile').first();
    await expect(weight.locator('.tt-value')).toHaveText('89,8 kg');
    await expect(weight.locator('.tt-delta')).toHaveText('noch kein Trend');
    await expect(page.locator('#todayTrends .tt-tile').nth(1).locator('.tt-value')).toHaveText('– mmol/l');
  });

  test('the three values are a device-only choice: at most three, at least one, remembered, never in health data', async ({ page }) => {
    await gotoApp(page);
    await seed(page, monthOfData());
    const before = await page.evaluate(() => JSON.stringify(S));
    await page.click('#todayTrendsEdit');
    await expect(page.locator('#todayTrendsEdit')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-trend-pick]')).toHaveCount(14);
    await page.click('[data-trend-pick="g"]'); // a fourth value is refused
    await expect(page.locator('[data-trend-pick="g"]')).toHaveAttribute('aria-pressed', 'false');
    await page.click('[data-trend-pick="k"]');
    await page.click('[data-trend-pick="g"]');
    await expect(page.locator('#todayTrends .tt-label')).toHaveText(['Gewicht', 'Blutdruck sys', 'Blutzucker']);
    await page.click('#todayTrendsEdit');
    await expect(page.locator('#todayTrendsPicker')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#todayTrends .tt-label')).toHaveText(['Gewicht', 'Blutdruck sys', 'Blutzucker']);
    expect(await page.evaluate(() => JSON.stringify(S))).toBe(before);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ketoProtokoll_ui')).trends)).toEqual(['w', 'sys', 'g']);
    expect(JSON.stringify(await stored(page))).not.toContain('trends');
  });

  test('choosing only values without history keeps the card and its Anpassen button', async ({ page }) => {
    await gotoApp(page);
    await seed(page, monthOfData());
    await page.click('#todayTrendsEdit');
    await page.click('[data-trend-pick="waist"]'); // refused: already three
    await page.click('[data-trend-pick="k"]');
    await page.click('[data-trend-pick="sys"]');
    await page.click('[data-trend-pick="waist"]');
    await page.click('[data-trend-pick="w"]');
    await expect(page.locator('#todayTrends .tt-label')).toHaveText(['Bauchumfang']);
    await page.click('#todayTrendsEdit');
    await page.reload();
    await expect(page.locator('#todayTrends .tt-value')).toHaveText(['– cm']);
    await page.click('#todayTrendsEdit'); // still reachable: the user can switch back
    await page.click('[data-trend-pick="w"]');
    await expect(page.locator('#todayTrends .tt-label')).toHaveText(['Bauchumfang', 'Gewicht']);
  });

  test('a weekly value counts as soon as its week has started, matching the trend delta', async ({ page }) => {
    await gotoApp(page);
    const start = addDays(today(), -21); // today is the first day of week 4
    const weeks = { 1: { waist: 104 }, 2: { waist: 103 }, 3: { waist: 102 }, 4: { waist: 100.5 } };
    await seed(page, blankState({ settings: { ...blankState().settings, start }, weeks }));
    await page.evaluate(() => { ui.trends = ['waist']; saveUi(); renderDay(); });
    const tile = page.locator('#todayTrends .tt-tile');
    await expect(tile.locator('.tt-value')).toHaveText('100,5 cm');
    expect(await page.evaluate(() => experimentSummary(S, today()).rows.find(r => r.id === 'waist').weeks)).toBe(4);
  });
});

test.describe('Morning check', () => {
  test('walks through the due measurements one per screen and stores the same fields as the form', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await expect(page.locator('#morningCheckOpen')).toBeVisible();
    await page.click('#morningCheckOpen');
    const dialog = page.locator('#morningCheck');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#mcStep')).toHaveText('Schritt 1 von 5');
    await expect(page.locator('#mcTitle')).toHaveText('Gewicht');
    await expect(page.locator('.g-dial')).toBeFocused(); // no field, so no keyboard covers the scale
    await page.keyboard.type('82,4');
    await page.keyboard.press('Enter');
    expect(await dayValue(page, 'w')).toBe(82.4);
    expect((await stored(page)).days[today()].w).toBe(82.4);
    await expect(page.locator('#mcSay')).toContainText('82,4 kg eingetragen');
    await page.click('#mcNext');

    await expect(page.locator('#mcTitle')).toHaveText('Blutzucker');
    await page.click('#mcSkip');
    await expect(page.locator('#mcTitle')).toHaveText('Ketone');
    await page.fill('#mc_k', '1,2');
    await page.click('#mcNext');

    await expect(page.locator('#mcTitle')).toHaveText('Blutdruck · 1. Messung');
    await page.fill('#mc_sys1', '128');
    await page.click('#mcNext'); // one of two values is not enough
    await expect(page.locator('#mcWarn')).toHaveText('Bitte beide Werte eintragen');
    expect(await dayValue(page, 'sys1')).toBeUndefined();
    await page.fill('#mc_dia1', '82');
    await page.click('#mcNext');
    await expect(page.locator('#mcNext')).toHaveText('2. Messung jetzt');
    await page.click('#mcNext');
    await expect(page.locator('#mcTitle')).toHaveText('Blutdruck · 2. Messung');
    await page.fill('#mc_sys2', '126');
    await page.fill('#mc_dia2', '80');
    await page.fill('#mc_p', '64');
    await expect(page.locator('#mcNext')).toHaveText('126/80, Puls 64 eintragen');
    await page.click('#mcNext');
    await expect(page.locator('#mcSay')).toContainText('127/81 mmHg, Puls 64');
    await page.click('#mcNext');

    await expect(page.locator('#mcTitle')).toHaveText('Der Tag zählt');
    await expect(page.locator('#mcHint')).toHaveText('4 von 5 vorgesehenen Messungen erfasst.');
    await page.click('#mcNext');
    await expect(dialog).toBeHidden();
    const day = (await stored(page)).days[today()];
    expect(day).toEqual({ w: 82.4, k: 1.2, sys1: 128, dia1: 82, sys2: 126, dia2: 80, sys: 127, dia: 81, p: 64 });
    await expect(page.locator('#todayProgress')).toHaveText('Vorgesehene Messungen: 4 von 5 erfasst');
    await expect(page.locator('#status')).toHaveText('4 Messungen gespeichert');

    // Only what is still open is asked again.
    await page.click('#morningCheckOpen');
    await expect(page.locator('#mcStep')).toHaveText('Schritt 1 von 1');
    await expect(page.locator('#mcTitle')).toHaveText('Blutzucker');
    await page.fill('#mc_g', '95');
    await page.click('#mcNext');
    await expect(page.locator('#mcTitle')).toHaveText('Alles erfasst');
    await page.click('#mcNext');
    await expect(page.locator('#morningCheckOpen')).toBeHidden();
    await expect(page.locator('#todayProgress')).toContainText('vollständig erfasst');
  });

  test('refuses non-numbers and asks once before keeping an implausible value', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.click('#morningCheckOpen');
    await page.fill('#mc_w', 'abc');
    await page.click('#mcNext');
    await expect(page.locator('#mcWarn')).toHaveText('Bitte eine Zahl eingeben');
    await expect(page.locator('#mcTitle')).toHaveText('Gewicht');
    await page.fill('#mc_w', '824');
    await page.click('#mcNext');
    await expect(page.locator('#mcWarn')).toHaveText('Bitte ein Gewicht zwischen 30 und 250 kg eingeben');
    await expect(page.locator('#mcTitle')).toHaveText('Gewicht');
    await page.click('#mcNext'); // no second confirmation for a weight that cannot be
    expect(await dayValue(page, 'w')).toBeUndefined();
    await page.fill('#mc_w', '82,4'); // corrected: saved without a second confirmation
    await page.click('#mcNext');
    expect(await dayValue(page, 'w')).toBe(82.4);
    await page.click('#mcNext');
    await page.fill('#mc_g', '20');
    await page.click('#mcNext');
    await expect(page.locator('#mcWarn')).toBeVisible();
    await page.click('#mcNext'); // confirmed as entered
    expect(await dayValue(page, 'g')).toBe(20);
    await page.keyboard.press('Escape');
    await expect(page.locator('#morningCheck')).toBeHidden();
    await expect(page.locator('#hint_g')).toHaveText('Ungewöhnlicher Wert — Tippfehler?'); // same hint as on the form
  });

  test('a failed save keeps the step open and is never reported as saved', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.click('#morningCheckOpen');
    await page.evaluate(() => {
      window.__realSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
    });
    await page.fill('#mc_w', '82,4');
    await page.click('#mcNext');
    await expect(page.locator('#mcTitle')).toHaveText('Gewicht');
    await expect(page.locator('#mcWarn')).toContainText('Speichern fehlgeschlagen');
    await page.click('#mcClose');
    await expect(page.locator('#status')).toHaveText('Speichern fehlgeschlagen – bitte Backup exportieren');
    await page.evaluate(() => { Storage.prototype.setItem = window.__realSetItem; });
    expect((await stored(page)).days[today()]).toBeUndefined();
    // The value is still on screen (in memory), as with the form. The next successful save stores it.
    await page.click('#morningCheckOpen');
    await expect(page.locator('#mcTitle')).toHaveText('Blutzucker');
    await page.fill('#mc_g', '95');
    await page.click('#mcNext');
    await expect(page.locator('#mcTitle')).toHaveText('Ketone');
    expect((await stored(page)).days[today()]).toEqual({ w: 82.4, g: 95 });
  });

  test('follows the measurement plan, respects doctor-agreed limits, and is offered only for today', async ({ page }) => {
    await gotoApp(page);
    const base = blankState().settings;
    const alerts = { ...base.alerts, gMax: 100, action: 'Synthetic action' };
    const schedule = { ...base.measurementSchedule, w: { mode: 'weekdays', weekdays: [] }, k: { mode: 'weekdays', weekdays: [] },
      bp: { mode: 'weekdays', weekdays: [] }, p: { mode: 'weekdays', weekdays: [] } };
    await seed(page, blankState({ settings: { ...base, start: addDays(today(), -5), alerts, alertHistory: [{ date: null, value: alerts }], measurementSchedule: schedule } }));
    const due = await page.evaluate(() => dueMeasurementIds(today()));
    await page.click('#morningCheckOpen');
    await expect(page.locator('#mcStep')).toHaveText(`Schritt 1 von ${due.length + (due.includes('bp') && !due.includes('p') ? 1 : 0)}`);
    if (due.length === 1) {
      await page.fill('#mc_g', '150');
      await page.click('#mcNext');
      await expect(page.locator('#mcInputs .mc-alert')).toContainText('außerhalb der mit dem Arzt vereinbarten Grenzen');
      await page.click('#mcNext');
      await expect(page.locator('#alertWarn')).toContainText('Synthetic action');
    } else await page.keyboard.press('Escape');
    await page.click('[data-nav="-1"]');
    await expect(page.locator('#morningCheckOpen')).toHaveCount(0);
  });
});
