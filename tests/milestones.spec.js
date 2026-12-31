const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays, openTab } = require('./helpers');

// Synthetic values only. Weights are given per day, oldest first, ending today.
function round(values, goal) {
  const start = addDays(today(), -(values.length - 1)), days = {};
  values.forEach((w, i) => { if (w != null) days[addDays(start, i)] = { w }; });
  return blankState({ settings: { ...blankState().settings, start, days: 90, goal }, days });
}
const steady = (from, to, n) => Array.from({ length: n }, (_, i) => +(from + (to - from) * i / (n - 1)).toFixed(2));

test.describe('Milestone plan', () => {
  test('starts from the mean of the first three weights and puts steps on round numbers', async ({ page }) => {
    await gotoApp(page);
    await seed(page, round([95.4, 95.2, 95.3, 95.1], { weight: 89, step: 2 }));
    const plan = await page.evaluate(() => milestonePlan());
    expect(plan.startW).toBeCloseTo(95.3, 5);
    expect(plan.milestones.map(m => m.value)).toEqual([94, 92, 90, 89]);
    expect(plan.milestones.every(m => m.reachedOn === null)).toBe(true);
    expect(plan.next.value).toBe(94);
  });

  test('a milestone is reached by the 7-day mean, not by a single low morning, and keeps its first date', async ({ page }) => {
    await gotoApp(page);
    // One very low single reading must not tick 94 off; the mean crosses 94 later.
    await seed(page, round([95.4, 95.2, 95.3, 92.0, 95.0, 94.6, 94.2, 93.8, 93.4, 93.2, 93.6, 94.4, 94.8, 95.0], { weight: 92, step: 2 }));
    expect(await page.evaluate(() => milestonePlan().milestones[0].reachedOn)).toBe(addDays(today(), -4)); // not on the 92,0 morning
    const plan = await page.evaluate(() => milestonePlan());
    const reach94 = plan.milestones[0];
    expect(reach94.value).toBe(94);
    expect(reach94.reachedOn).not.toBeNull();
    const meanOnDay = await page.evaluate(d => weightAvgAt(d), reach94.reachedOn);
    expect(meanOnDay).toBeLessThanOrEqual(94);
    const meanDayBefore = await page.evaluate(d => weightAvgAt(addDays(d, -1)), reach94.reachedOn);
    expect(meanDayBefore).toBeGreaterThan(94);
    // The mean rises again afterwards, but the milestone stays reached.
    expect(plan.current).toBeGreaterThan(94);
    expect(plan.next.value).toBe(92);
  });

  test('works toward a higher goal too, and waits for three weights', async ({ page }) => {
    await gotoApp(page);
    await seed(page, round([60.2, 60.4, 60.3], { weight: 63, step: 1 }));
    expect((await page.evaluate(() => milestonePlan())).milestones.map(m => m.value)).toEqual([61, 62, 63]);
    await seed(page, round([60.2, 60.4], { weight: 63, step: 1 }));
    expect(await page.evaluate(() => milestonePlan())).toEqual({ goal: { weight: 63, step: 1 }, ready: false });
    await expect(page.locator('#milestones')).toContainText('Sobald drei Gewichtswerte');
  });

  test('a goal equal to the start is reached at once and Heute still renders', async ({ page }) => {
    await gotoApp(page);
    await seed(page, round([90, 90, 90, 90], { weight: 90, step: 2 }));
    const plan = await page.evaluate(() => milestonePlan());
    expect(plan.milestones).toEqual([{ value: 90, reachedOn: plan.startDay }]);
    expect(plan.next).toBeNull();
    await expect(page.locator('#todayDue')).toBeVisible();
    await expect(page.locator('#milestones .ms-next')).toContainText('Ziel erreicht am');
    expect(await page.evaluate(() => reportHTML())).toContain('1 von 1 erreicht');
  });

  test('invalid stored goals become "no goal" on load', async ({ page }) => {
    await gotoApp(page);
    for (const goal of [{ weight: 5, step: 2 }, { weight: 80, step: 3 }, 'x', [80]]) {
      await seed(page, round([90, 90, 90], goal));
      expect(await page.evaluate(() => S.settings.goal)).toBeNull();
      await expect(page.locator('#milestones')).toHaveCount(0);
    }
  });
});

test.describe('Milestones on Heute, in the morning check and in the report', () => {
  test('the card shows progress, the next step and reached steps with dates', async ({ page }) => {
    await gotoApp(page);
    await seed(page, round(steady(95.3, 91.3, 21), { weight: 88, step: 2 }));
    const card = page.locator('#milestones');
    await expect(card.locator('.ms-goal')).toHaveText('Ziel 88 kg');
    await expect(card.locator('.ms-tick')).toHaveCount(4); // 94, 92, 90, 88
    await expect(card.locator('.ms-tick.on')).toHaveCount(2);
    await expect(card.locator('.ms-next')).toContainText('Nächste Etappe: 90 kg');
    await expect(card).toContainText('2 von 4 Etappen');
    await expect(card.locator('.ms-done')).toContainText('94 kg am');
    const tops = await page.evaluate(() => ['#todayDue', '#todayTrends', '#milestones'].map(s => document.querySelector(s).getBoundingClientRect().top));
    expect(tops[0]).toBeLessThan(tops[1]);
    expect(tops[1]).toBeLessThan(tops[2]);
    expect(await page.evaluate(() => reportHTML())).toContain('Persönliches Ziel: 88 kg, Etappen à 2 kg: 2 von 4 erreicht');
  });

  test('reaching a step today is celebrated on the card and in the morning check', async ({ page }) => {
    await gotoApp(page);
    const values = [95.0, 94.6, 94.4, 94.2, 94.1, 94.0, 93.9, null]; // today still open; the mean is 94,3
    await seed(page, round(values, { weight: 90, step: 2 }));
    await expect(page.locator('#milestones .ms-hit')).toHaveCount(0);
    await page.click('#morningCheckOpen');
    await page.fill('#mc_w', '92,5'); // pulls the 7-day mean to 93,96
    await page.click('#mcNext');
    await expect(page.locator('#mcSay b')).toHaveText('Etappe erreicht: 94 kg');
    await page.click('#mcNext');
    for (let i = 0; i < 6; i++) if (await page.locator('#mcSkip').isVisible()) await page.click('#mcSkip');
    await expect(page.locator('#mcTitle')).toHaveText('Etappe erreicht: 94 kg');
    await page.click('#mcNext');
    await expect(page.locator('#milestones .ms-hit')).toHaveText('Etappe erreicht: 94 kg');
    await expect(page.locator('#dayMore .fold-hint')).toHaveText('Etappe erreicht'); // seen while the section is closed
  });

  test('the goal is set, changed and removed in Settings; without a goal nothing is shown', async ({ page }) => {
    await gotoApp(page);
    await seed(page, round([95.4, 95.2, 95.3], null));
    await expect(page.locator('#milestones')).toHaveCount(0);
    await openTab(page, 'set');
    await expect(page.locator('#setGoal .fold-hint')).toHaveText('keins');
    await page.fill('#s_goal', '10');
    await page.locator('#s_goal').blur();
    await expect(page.locator('#status')).toHaveText('Bitte ein Gewicht zwischen 20 und 400 kg');
    expect(await page.evaluate(() => S.settings.goal)).toBeNull();
    await page.selectOption('#s_goal_step', '5');
    await page.fill('#s_goal', '85,5');
    await page.locator('#s_goal').blur();
    expect(await page.evaluate(() => S.settings.goal)).toEqual({ weight: 85.5, step: 5 });
    await expect(page.locator('#setGoal .fold-hint')).toHaveText('85,5 kg');
    await page.selectOption('#s_goal_step', '2.5');
    expect(await page.evaluate(() => S.settings.goal)).toEqual({ weight: 85.5, step: 2.5 });
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ketoProtokoll_v1'))).settings.goal).toEqual({ weight: 85.5, step: 2.5 });
    await page.click('nav.bar [data-tab="day"]');
    await expect(page.locator('#milestones .ms-tick')).toHaveCount(5); // 95 · 92,5 · 90 · 87,5 · 85,5
    await openTab(page, 'set');
    await page.click('#goalClear');
    expect(await page.evaluate(() => S.settings.goal)).toBeNull();
    await page.click('nav.bar [data-tab="day"]');
    await expect(page.locator('#milestones')).toHaveCount(0);
  });

  test('default view: the goal section starts folded', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, blankState());
    await openTab(page, 'set');
    await expect(page.locator('#setGoal details')).not.toHaveAttribute('open', '');
    await expect(page.locator('#s_goal')).toBeHidden();
  });
});
