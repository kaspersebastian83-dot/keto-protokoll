const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays } = require('./helpers');

// Synthetic values only. Start 14 days ago: weeks 1 and 2 are complete, today is day 1 of week 3.
function twoWeeks(extra = {}) {
  const start = addDays(today(), -14), days = {};
  for (let i = 0; i < 7; i++) days[addDays(start, i)] = { w: 90, sys1: 140, dia1: 90, sys: 140, dia: 90 };
  for (let i = 7; i < 14; i++) days[addDays(start, i)] = { w: 89, sys1: 136, dia1: 88, sys: 136, dia: 88, plan: i < 12 ? 'y' : 't' };
  days[addDays(start, 8)].sym = ['Kopfschmerz'];
  days[addDays(start, 9)].sym = ['Kopfschmerz', 'Müdigkeit'];
  const fullWeek = { waist: 103, rhr: 60, sleep: 7, stress: 30, steps: 8000 };
  return blankState({ settings: { ...blankState().settings, start }, days,
    weeks: { 1: { waist: 104, rhr: 62, sleep: 7, stress: 32, steps: 7000 }, 2: fullWeek }, ...extra });
}
const recapRow = (page, id) => page.locator(`#weekRecap [data-recap="${id}"]`);

test.describe('Weekly recap on Woche', () => {
  test('shows weekly means, weekly values and the difference to the week before', async ({ page }) => {
    await gotoApp(page);
    await seed(page, twoWeeks());
    await page.click('nav button[data-tab="week"]');
    await page.selectOption('#wsel', '2');
    await expect(page.locator('#weekRecapHeading')).toHaveText('Rückblick Woche 2');
    await expect(page.locator('#weekRecap .fold > .sub')).toContainText('Δ zur Vorwoche');
    await expect(recapRow(page, 'w').locator('.recap-value')).toHaveText('89 kg');
    await expect(recapRow(page, 'w').locator('.recap-delta')).toHaveText('Δ −1');
    await expect(recapRow(page, 'sys').locator('.recap-delta')).toHaveText('Δ −4');
    await expect(recapRow(page, 'waist').locator('.recap-value')).toHaveText('103 cm');
    await expect(recapRow(page, 'waist').locator('.recap-delta')).toHaveText('Δ −1');
    await expect(recapRow(page, 'steps').locator('.recap-delta')).toHaveText('Δ +1.000');
    await expect(recapRow(page, 'g')).toHaveCount(0); // no values, no row
    await expect(page.locator('#weekRecap .recap-chips')).toContainText('Gewicht 7/7');
    await expect(page.locator('#weekRecap .recap-chips')).toContainText('Blutzucker 0/7');
    await expect(page.locator('#weekRecap')).toContainText('Ja 5 · Teils 2 · Nein 0');
    await expect(page.locator('#weekRecap')).toContainText('Kopfschmerz 2× · Müdigkeit 1×');
  });

  test('week 1 has no comparison, a running week says so, and an empty week says there is nothing yet', async ({ page }) => {
    await gotoApp(page);
    await seed(page, twoWeeks());
    await page.click('nav button[data-tab="week"]');
    await page.selectOption('#wsel', '1');
    await expect(page.locator('#weekRecap .fold > .sub')).not.toContainText('Vorwoche');
    await expect(recapRow(page, 'w').locator('.recap-delta')).toHaveText('');
    await page.selectOption('#wsel', '3');
    await expect(page.locator('#weekRecap .fold > .sub')).toContainText('Bisher, Tag 1 von 7');
    await expect(page.locator('#weekRecap')).toContainText('noch keine Einträge');
    await page.selectOption('#wsel', '4'); // future week: no recap at all
    await expect(page.locator('#weekRecap')).toHaveCount(0);
  });

  test('a complete weekly check-in folds away; an incomplete one stays open', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, twoWeeks());
    await page.click('nav button[data-tab="week"]');
    await page.selectOption('#wsel', '2');
    await expect(page.locator('#weekForm details')).not.toHaveAttribute('open', '');
    await expect(page.locator('#weekForm .fold-hint')).toHaveText('vollständig');
    await expect(page.locator('#w_waist')).toBeHidden();
    await page.selectOption('#wsel', '3');
    await expect(page.locator('#weekForm details')).toHaveAttribute('open', '');
    await expect(page.locator('#weekForm .fold-hint')).toHaveText('0 von 5');
    const order = await page.evaluate(() => ['#weekForm', '#weekRecap'].map(s => document.querySelector(s).getBoundingClientRect().top));
    expect(order[0]).toBeLessThan(order[1]);
    await page.selectOption('#wsel', '2'); // still folded: visiting an open week did not change the choice
    await expect(page.locator('#weekForm details')).not.toHaveAttribute('open', '');
    await page.click('#weekForm summary'); // the user opens it: remembered
    await expect(page.locator('#w_waist')).toBeVisible();
    await page.reload();
    await page.click('nav button[data-tab="week"]');
    await page.selectOption('#wsel', '2');
    await expect(page.locator('#w_waist')).toBeVisible();
  });
});

test.describe('Recap updates', () => {
  test('changing a weekly value updates the recap and the progress hint without leaving the form', async ({ page }) => {
    await gotoApp(page);
    const state = twoWeeks();
    state.weeks[2] = { waist: 103 };
    await seed(page, state);
    await page.click('nav button[data-tab="week"]');
    await page.selectOption('#wsel', '2');
    await expect(page.locator('#weekForm .fold-hint')).toHaveText('1 von 5');
    await page.fill('#w_waist', '102,5');
    await page.locator('#w_rhr').focus(); // leaving the field saves it
    await expect(recapRow(page, 'waist').locator('.recap-value')).toHaveText('102,5 cm');
    await expect(recapRow(page, 'waist').locator('.recap-delta')).toHaveText('Δ −1,5');
    await expect(page.locator('#w_rhr')).toBeFocused();
    await page.fill('#w_rhr', '60');
    await page.locator('#w_sleep').focus();
    await expect(page.locator('#weekForm .fold-hint')).toHaveText('2 von 5');
    await expect(recapRow(page, 'rhr').locator('.recap-delta')).toHaveText('Δ −2');
    await page.fill('#w_waist', ''); // deleting removes the row
    await page.locator('#w_sleep').focus();
    await expect(recapRow(page, 'waist')).toHaveCount(0);
  });
});

test.describe('Recap card on Heute', () => {
  test('appears at the start of a new week after a complete check-in and opens the recap once', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, twoWeeks());
    const card = page.locator('#recapCard');
    await expect(page.locator('#dayMore .fold-hint')).toHaveText('Woche 2 ist fertig');
    await expect(card).toBeHidden();
    await page.click('#dayMore summary');
    await expect(card).toContainText('Woche 2 ist abgeschlossen');
    await expect(card.locator('.recap-row').nth(0)).toHaveText(/Gewicht\s*Ø\s*Δ −1 kg/);
    await expect(card.locator('.recap-row').nth(1)).toHaveText(/Blutdruck sys\s*Ø\s*Δ −4 mmHg/);
    await card.locator('[data-open-recap]').click();
    await expect(page.locator('nav button[data-tab="week"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#wsel')).toHaveValue('2');
    await expect(page.locator('#weekRecap')).toBeInViewport();
    await expect(page.locator('#weekRecap .recap-list')).toBeVisible();
    await page.click('nav button[data-tab="day"]');
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(card).toHaveCount(0);
  });

  test('can be dismissed, and is not shown without a complete check-in or later in the week', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, twoWeeks());
    await page.click('#dayMore summary');
    await page.click('[data-dismiss-recap]');
    await expect(page.locator('#dayMore .fold-hint')).toHaveText('');
    await expect(page.locator('#recapCard')).toHaveCount(0);

    const incomplete = twoWeeks();
    incomplete.weeks[2] = { waist: 103 };
    await page.evaluate(() => localStorage.removeItem('ketoProtokoll_ui'));
    await seed(page, incomplete);
    await expect(page.locator('#recapCard')).toHaveCount(0);
    await expect(page.locator('.weekly-checkin-card')).toContainText('Woche 2');

    const nextRound = twoWeeks(); // a new round starts again at week 1: an earlier "seen" does not carry over
    nextRound.settings.start = addDays(today(), -7);
    nextRound.days = Object.fromEntries(Object.entries(twoWeeks().days).map(([d, v]) => [addDays(d, 7), v]).filter(([d]) => d < today()));
    nextRound.weeks = { 1: twoWeeks().weeks[2] };
    await page.evaluate(() => localStorage.setItem('ketoProtokoll_ui', JSON.stringify({ recapSeen: { start: '2020-01-01', week: 12 } })));
    await seed(page, nextRound);
    await expect(page.locator('#recapCard')).toContainText('Woche 1 ist abgeschlossen');
    await page.evaluate(() => localStorage.setItem('ketoProtokoll_ui', JSON.stringify({ recapSeen: 12 }))); // old format
    await page.reload();
    await expect(page.locator('#recapCard')).toContainText('Woche 1 ist abgeschlossen');

    const later = twoWeeks();
    later.settings.start = addDays(today(), -18); // day 5 of week 3
    await seed(page, later);
    await expect(page.locator('#recapCard')).toHaveCount(0);
  });
});
