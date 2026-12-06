const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays } = require('./helpers');

test.describe('iPhone-sized WebKit smoke checks', () => {
  test('Today loads without a page error and daily entries survive reload', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await gotoApp(page);
    await seed(page, blankState());
    await expect(page.locator('#v-day')).toBeVisible();
    await expect(page.locator('nav button[data-tab="day"]')).toHaveAttribute('aria-selected', 'true');

    await page.locator('#f_w').tap();
    await page.locator('#f_w').fill('82');
    await page.locator('#f_note').tap();
    await page.locator('#f_note').fill('Synthetic mobile note');
    await page.locator('[data-today-measurement="w"] summary').tap();
    await page.locator('#f_w').tap();
    expect(await page.evaluate(() => S.days[today()])).toMatchObject({ w: 82, note: 'Synthetic mobile note' });

    await page.reload();
    await expect(page.locator('#f_w')).toHaveValue('82');
    await expect(page.locator('#f_note')).toHaveValue('Synthetic mobile note');
    expect(errors).toEqual([]);
  });

  test('touch navigation reaches primary views without document overflow', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    for (const [tab, section, control] of [
      ['day', '#v-day', '#f_w'],
      ['week', '#v-week', '#wsel'],
      ['lab', '#v-lab', '#lb_base'],
      ['trend', '#v-trend', '#cmpA'],
      ['set', '#v-set', '#s_name'],
    ]) {
      await page.locator(`nav button[data-tab="${tab}"]`).tap();
      await expect(page.locator(section)).toBeVisible();
      await expect(page.locator(control)).toBeVisible();
      await expect(page.locator(control)).toBeEnabled();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${tab} should not make the document scroll sideways`).toBeLessThanOrEqual(2);
    }
  });

  test('backup controls are touch reachable while the import input stays hidden', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.locator('nav button[data-tab="set"]').tap();
    await expect(page.locator('#importFile')).toBeHidden();
    await expect(page.locator('#exp')).toBeEnabled();
    await expect(page.locator('#imp')).toBeEnabled();

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#exp').tap()]);
    expect(download.suggestedFilename()).toMatch(/^keto-protokoll-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#imp').tap()]);
    expect(chooser.isMultiple()).toBe(false);
    await expect(page.locator('#importFile')).toBeHidden();
  });

  test('lab importer dialog and preview stay usable on a short phone viewport', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.setViewportSize({ width: 390, height: 500 });
    await page.locator('nav button[data-tab="lab"]').tap();
    await page.locator('#labImportOpen').tap();
    await expect(page.locator('#labImportDate')).toBeFocused();
    await page.locator('#labImportDate').fill('2026-09-01');
    await page.locator('#labImportText').fill('Long synthetic laboratory parameter name\t12,3\tU/l\t< 20');
    await page.locator('#labImportCheck').tap();
    await expect(page.locator('#labImportPreview tbody tr')).toHaveCount(1);
    const box = await page.locator('#labImport').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    expect(box.height).toBeLessThanOrEqual(500);
    // Layout height: a just-tapped button is briefly scaled to 97 % by the press effect.
    for (const selector of ['#labImportDate', '#labImportText', '#labImportCheck', '#labImportApply', '#labImportClose'])
      expect(await page.locator(selector).evaluate(node => node.offsetHeight), selector).toBeGreaterThanOrEqual(44);
    const preview = page.locator('.lab-import-preview-scroll');
    expect(await preview.evaluate(el => el.scrollWidth)).toBeGreaterThan(await preview.evaluate(el => el.clientWidth));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await page.locator('#labImportApply').tap();
    await expect(page.locator('#labImport')).toBeHidden();
    expect(await page.evaluate(() => S.labs[0].base)).toBe('12,3');
  });

  test('a synthetic backup imports and its previous live state restores through touch UI', async ({ page }) => {
    await gotoApp(page);
    const live = blankState({
      settings: { ...blankState().settings, name: 'Synthetic live profile' },
      days: { [today()]: { w: 80 } },
    });
    const imported = blankState({
      settings: { ...blankState().settings, name: 'Synthetic imported profile' },
      days: { [today()]: { g: 95 } },
    });
    await seed(page, live);
    await page.locator('nav button[data-tab="set"]').tap();
    page.once('dialog', dialog => dialog.accept());
    await page.setInputFiles('#importFile', {
      name: 'synthetic-mobile-backup.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(imported)),
    });
    await expect.poll(() => page.evaluate(() => S.settings.name)).toBe('Synthetic imported profile');
    expect(await page.evaluate(() => ({
      live: S.days[today()].g,
      recovery: JSON.parse(localStorage.getItem(RECOVERY_KEY)).data.settings.name,
    }))).toEqual({ live: 95, recovery: 'Synthetic live profile' });

    page.once('dialog', dialog => dialog.accept());
    await page.locator('#restoreRecovery').tap();
    await expect.poll(() => page.evaluate(() => S.settings.name)).toBe('Synthetic live profile');
    expect(await page.evaluate(() => ({
      weight: S.days[today()].w, recovery: localStorage.getItem(RECOVERY_KEY),
    }))).toEqual({ weight: 80, recovery: null });
  });

  test('touch Settings schedule changes persist after reload', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.locator('nav button[data-tab="set"]').tap();
    await page.locator('#ms_k').selectOption('weekdays');
    const first = await page.evaluate(() => isoWeekday(today()));
    const other = first === 7 ? 1 : first + 1;
    await page.locator(`[data-ms-id="k"][data-ms-day="${other}"]`).tap();
    const expected = [first, other].sort((a, b) => a - b);
    await page.reload();
    await page.locator('nav button[data-tab="set"]').tap();
    await expect(page.locator('#ms_k')).toHaveValue('weekdays');
    expect(await page.evaluate(() => S.settings.measurementSchedule.k.weekdays)).toEqual(expected);
    await expect(page.locator(`[data-ms-id="k"][data-ms-day="${other}"]`)).toHaveAttribute('aria-pressed', 'true');
  });

  test('quick Today exposes non-due values through touch without overflow', async ({ page }) => {
    const state = blankState();
    state.settings.measurementSchedule.g = { mode: 'optional', weekdays: [] };
    await gotoApp(page);
    await seed(page, state);
    await expect(page.locator('#todayDue #f_w')).toBeVisible();
    await expect(page.locator('#todayDue #f_g')).toHaveCount(0);
    await page.locator('#todayExtraSummary').tap();
    await expect(page.locator('#todayExtra #f_g')).toBeVisible();
    await page.locator('#f_g').tap();
    await page.locator('#f_g').fill('94');
    await page.locator('#f_g').blur();
    await expect(page.locator('#todayExtraSummary')).toContainText('1 eingetragen');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await page.reload();
    await expect(page.locator('#todayExtraSummary')).toContainText('1 eingetragen');
    await page.locator('#todayExtraSummary').tap();
    await expect(page.locator('#f_g')).toHaveValue('94');
  });

  test('weekly check-in card opens the existing Week form and a value survives reload', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { start: addDays(today(), -6), days: 14 } }));
    await expect(page.locator('.weekly-checkin-card')).toContainText('Woche 1');
    await page.getByRole('button', { name: 'Wochen-Check-in öffnen' }).tap();
    await expect(page.locator('#v-week')).toBeVisible();
    await expect(page.locator('#wsel')).toHaveValue('1');
    await page.locator('#w_waist').tap();
    await page.locator('#w_waist').fill('84');
    await page.locator('#w_note').tap();
    await page.reload();
    await page.getByRole('button', { name: 'Wochen-Check-in öffnen' }).tap();
    await expect(page.locator('#wsel')).toHaveValue('1');
    await expect(page.locator('#w_waist')).toHaveValue('84');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('Today number rows sit beside their label, wide controls stack, and controls meet phone touch targets', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const row = page.locator('#v-day #todayDue .row').first();
    const label = await row.locator('label').boundingBox();
    const control = await row.locator('.inp').boundingBox();
    expect(control.x).toBeGreaterThanOrEqual(label.x + label.width - 1);
    expect(control.x + control.width).toBeLessThanOrEqual(page.viewportSize().width);
    expect((await page.locator('#f_w').boundingBox()).width).toBeGreaterThanOrEqual(80);
    for (const stacked of ['.row:has(> .feel-wrap)', '.row:has(> .carb-entry)']) {
      const wide = page.locator(`#v-day ${stacked}`).first();
      const lbl = await wide.locator('.lbl, label').first().boundingBox();
      const ctl = await wide.locator('.feel-wrap, .carb-entry').first().boundingBox();
      expect(ctl.y, stacked).toBeGreaterThanOrEqual(lbl.y + lbl.height - 1);
    }
    for (const selector of ['#f_w', '#dpick', '[data-feel="en"] .feel-track',
      '[data-plan="y"]', '[data-sym]', '[data-nav="-1"]']) {
      const box = await page.locator(`#v-day ${selector}`).first().boundingBox();
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('Settings hides the day strip and medication rows fit the phone as cards', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...blankState().settings, meds: [
      { id: 'syntheticMed', name: 'Testmed A', dose: '10 mg', category: 'Medikament', startedAt: today(), stoppedAt: null }] } }));
    await page.locator('nav button[data-tab="set"]').tap();
    await expect(page.locator('#strip')).toBeHidden();
    const width = page.viewportSize().width;
    for (const selector of ['[data-mk="name"]', '[data-mk="dose"]', '[data-mk="category"]', '[data-mdose]', '[data-mdel]']) {
      const box = await page.locator(`#setMeds ${selector}`).boundingBox();
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
    }
    expect((await page.locator('#setMeds [data-mk="name"]').boundingBox()).width).toBeGreaterThan(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await page.locator('nav button[data-tab="day"]').tap();
    await expect(page.locator('#strip')).toBeVisible();
  });

  test('default view: rarely used Settings sections start folded, open on tap, and stay open', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, blankState());
    await page.locator('nav button[data-tab="set"]').tap();
    for (const id of ['setPeriod', 'setBackup', 'setMeds'])
      await expect(page.locator(`#${id} details.fold`)).toHaveCount(0);
    await expect(page.locator('#s_name')).toBeVisible();
    await expect(page.locator('#exp')).toBeVisible();
    for (const id of ['setSchedule', 'setAlerts', 'commitmentSettings', 'setRound', 'setReset']) {
      await expect(page.locator(`#${id} details.fold`)).not.toHaveAttribute('open', '');
      expect((await page.locator(`#${id} summary`).boundingBox()).height, id).toBeGreaterThanOrEqual(44);
    }
    await expect(page.locator('[data-al="gMax"]')).toBeHidden();
    await expect(page.locator('#reset')).toBeHidden();
    await expect(page.locator('#setAlerts .fold-hint')).toHaveText('keine');
    await page.locator('#setAlerts summary').tap();
    await page.fill('[data-al="gMax"]', '160');
    await page.locator('[data-al="gMax"]').blur();
    // Saving re-renders Settings: the section the user is working in must stay open.
    await expect(page.locator('[data-al="gMax"]')).toBeVisible();
    await expect(page.locator('#setAlerts .fold-hint')).toHaveText('1 gesetzt');
    await page.reload();
    await page.locator('nav button[data-tab="set"]').tap();
    await expect(page.locator('[data-al="gMax"]')).toHaveValue('160');
    await expect(page.locator('[data-al="gMax"]')).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(S).includes('setAlerts'))).toBe(false); // view state is not health data
  });

  test('default view: phone shows a progress bar and reveals the day grid on tap', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    const start = addDays(today(), -9);
    await seed(page, blankState({ settings: { ...blankState().settings, start, days: 20 } }));
    const toggle = page.locator('#stripToggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#strip')).toBeHidden();
    expect(await page.locator('#progressFill').evaluate(node => node.style.width)).toBe('50%');
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await toggle.tap();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#strip button')).toHaveCount(20);
    const target = addDays(start, 2);
    await page.locator(`#strip button[data-date="${target}"]`).tap();
    await expect(page.locator('#dpick')).toHaveValue(target);
    await page.locator('nav button[data-tab="trend"]').tap();
    await expect(toggle).toBeHidden();
    await expect(page.locator('#strip')).toBeHidden();
    await page.reload();
    await expect(page.locator('#strip')).toBeVisible(); // the choice is remembered on this device
  });

  test('trend card and morning check fit the phone with touchable controls', async ({ page }) => {
    await gotoApp(page);
    const start = addDays(today(), -29), days = {};
    for (let i = 0; i < 29; i++) days[addDays(start, i)] = { w: 90 - i * 0.1, k: 0.5 + i * 0.02, sys1: 140, dia1: 90 };
    await seed(page, blankState({ settings: { ...blankState().settings, start }, days }));
    const width = page.viewportSize().width;
    const tiles = await page.locator('#todayTrends .tt-tile').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, overflow: node.scrollWidth - node.clientWidth };
    }));
    expect(tiles).toHaveLength(3);
    expect(new Set(tiles.map(tile => Math.round(tile.top))).size).toBe(1); // one row
    for (const tile of tiles) {
      expect(tile.left).toBeGreaterThanOrEqual(0);
      expect(tile.right).toBeLessThanOrEqual(width);
      expect(tile.overflow).toBeLessThanOrEqual(1);
    }
    expect((await page.locator('#todayTrendsEdit').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.locator('#morningCheckOpen').tap();
    await expect(page.locator('#mc_w')).toBeFocused();
    for (const selector of ['#mc_w', '#mcNext', '#mcSkip', '#mcClose']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
    }
    expect(await page.locator('#mc_w').evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
    await page.locator('#mcSkip').tap();
    await page.locator('#mcSkip').tap();
    await page.locator('#mcSkip').tap();
    await expect(page.locator('#mcTitle')).toHaveText('Blutdruck · 1. Messung');
    const bp = await page.locator('#mcInputs input').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().right));
    expect(Math.max(...bp)).toBeLessThanOrEqual(width);
    await page.locator('#mcClose').tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('the glass lens sits behind the selected tab and follows it', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const lens = page.locator('#navLens');
    const matches = async (tab) => {
      const a = await lens.boundingBox(), b = await page.locator(`nav button[data-tab="${tab}"]`).boundingBox();
      return Math.abs(a.x - b.x) <= 1.5 && Math.abs(a.width - b.width) <= 1.5;
    };
    await expect(lens).toHaveClass(/\bon\b/);
    await expect.poll(() => matches('day')).toBe(true);
    await page.locator('nav button[data-tab="trend"]').tap();
    await expect.poll(() => matches('trend')).toBe(true);
    await page.locator('nav button[data-tab="set"]').tap();
    await expect.poll(() => matches('set')).toBe(true);
    // Decoration only: not announced, never in the way of taps, tabs unchanged.
    await expect(lens).toHaveAttribute('aria-hidden', 'true');
    expect(await lens.evaluate(node => getComputedStyle(node).pointerEvents)).toBe('none');
    await expect(page.locator('nav [role="tab"]')).toHaveCount(6);
    await page.setViewportSize({ width: 360, height: 780 });
    await expect.poll(() => matches('set')).toBe(true);
  });

  test('goal settings and the milestone card fit the phone', async ({ page }) => {
    await gotoApp(page);
    const start = addDays(today(), -10), days = {};
    for (let i = 0; i <= 10; i++) days[addDays(start, i)] = { w: 95 - i * 0.3 };
    await seed(page, blankState({ settings: { ...blankState().settings, start, goal: { weight: 86, step: 2 } }, days }));
    const width = page.viewportSize().width;
    for (const selector of ['#milestones .ms-track', '#milestones .ms-next']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.x + box.width, selector).toBeLessThanOrEqual(width);
    }
    await page.locator('nav button[data-tab="set"]').tap();
    const panel = await page.locator('#setGoal').boundingBox();
    for (const selector of ['#s_goal', '#s_goal_step', '#goalClear']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, selector).toBeLessThanOrEqual(panel.x + panel.width);
    }
  });

  test('carb dialog stacks ingredients, scrolls on a short phone viewport, and keeps actions reachable', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ days: { [today()]: { c: 18 } } }));
    await page.setViewportSize({ width: 390, height: 500 });
    await page.locator('#carbCalcOpen').tap();
    await expect(page.locator('#carbCalc')).toBeVisible();
    const amount = page.locator('[data-calc-field="amount"]');
    await expect(amount).toBeFocused();
    await amount.fill('100');
    await page.locator('[data-calc-field="per100"]').fill('8');
    await page.locator('#carbCalcAdd').tap();
    await page.locator('[data-calc-row]').nth(1).locator('[data-calc-field="amount"]').fill('50');
    await page.locator('[data-calc-row]').nth(1).locator('[data-calc-field="per100"]').fill('4');
    const box = await page.locator('#carbCalc').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    expect(box.height).toBeLessThanOrEqual(500);
    for (const selector of ['#carbCalcAdd', '#carbCalcClose', '[data-calc-remove]', '[data-calc-transfer="add"]', '[data-calc-transfer="replace"]']) {
      const button = page.locator(selector).first();
      expect((await button.boundingBox()).height, selector).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await page.locator('[data-calc-transfer="add"]').tap();
    expect(await page.evaluate(() => S.days[today()].c)).toBe(28);
  });

  test('GI guide uses readable cards with touchable controls and no page overflow', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.locator('#carbCalcOpen').tap();
    await page.locator('#giGuideOpen').tap();
    const guide = page.locator('#v-gi');
    await expect(guide).toBeVisible();
    await expect(guide.locator('.gi-head')).toBeHidden();
    await expect(guide.locator('.gi-item')).toHaveCount(33);
    for (const selector of ['#giSearch', '#giCategory', '#giSort', '[data-gi-level="Niedrig"]', '#giToCalc', '.gi-item summary']) {
      const box = await guide.locator(selector).first().boundingBox();
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
      expect(box.x, selector).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, selector).toBeLessThanOrEqual(page.viewportSize().width + 1);
    }
    const card = guide.locator('.gi-item').first();
    await expect(card.locator('.gi-value')).toBeVisible();
    await expect(card.locator('.gi-class')).toBeVisible();
    await card.locator('summary').tap();
    await expect(card.locator('details')).toHaveAttribute('open', '');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await guide.locator('#giSearch').fill('Hafer');
    await expect(guide.locator('.gi-item')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('commitment progress and long local text fit the phone without crowding measurements', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...blankState().settings, commitment: {
      enabled: true, statement: 'Synthetic statement',
      reason: 'Langer synthetischer Grund '.repeat(5),
      agreedRule: 'Synthetische Vereinbarung '.repeat(7),
    } } }));
    const card = page.locator('#commitmentToday');
    await expect(card).toContainText('Tag 1 von 90');
    const box = await card.boundingBox();
    expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
    expect(box.height).toBeLessThan(280);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await card.locator('summary').tap();
    await expect(card).toContainText('Synthetische Vereinbarung');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await expect(page.locator('#todayDue #f_w')).toBeVisible();
    for (const value of ['y', 't', 'n'])
      expect((await page.locator(`[data-plan="${value}"]`).boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.locator('nav button[data-tab="set"]').tap();
    await expect(page.locator('#s_commit_reason')).toHaveValue('Langer synthetischer Grund '.repeat(5));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await seed(page, blankState({ settings: { ...blankState().settings, start: addDays(today(), -90), commitment: {
      enabled: true, statement: 'Synthetic statement', reason: 'Synthetic reason', agreedRule: 'Synthetic rule',
    } } }));
    await expect(page.locator('#commitmentToday')).toContainText('Der geplante Zeitraum ist abgeschlossen.');
    const finishedCard = await page.locator('#commitmentToday').boundingBox();
    expect(finishedCard.x + finishedCard.width).toBeLessThanOrEqual(page.viewportSize().width);
    for (const button of await page.locator('#commitmentToday .btns button').all())
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await expect(page.locator('#f_w')).toBeVisible();
  });

  test('completed summary wraps safely and its original input stays usable', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ days: { [today()]: { w: 820 } } }));
    const summary = page.locator('[data-today-measurement="w"] summary');
    const summaryBox = await summary.boundingBox();
    expect(summaryBox.height).toBeGreaterThanOrEqual(44);
    for (const selector of ['.today-summary-main > span:first-child', '.today-value', '.today-action', '.today-warning'])
      await expect(summary.locator(selector)).toBeVisible();
    expect(await summary.evaluate(el => [...el.querySelectorAll('.today-summary-main > span')]
      .every(child => child.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1))).toBe(true);
    await summary.tap();
    await expect(page.locator('#f_w')).toBeVisible();
    expect((await page.locator('#f_w').boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('BP labels and pairs fit while four-reading entry still derives the average', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const line = page.locator('#v-day .bp-line').first();
    const label = await line.locator('b').boundingBox();
    const pair = await line.locator('.inp').boundingBox();
    expect(pair.y).toBeGreaterThanOrEqual(label.y + label.height - 1);
    for (const selector of ['#f_sys1', 'input[data-f="dia1"]', '#f_sys2', 'input[data-f="dia2"]']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.height, selector).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
    }
    for (const [selector, value] of [['#f_sys1', '128'], ['input[data-f="dia1"]', '82'],
      ['#f_sys2', '126'], ['input[data-f="dia2"]', '78']]) {
      await page.locator(selector).fill(value);
      await page.locator(selector).blur();
    }
    await expect(page.locator('[data-today-measurement="bp"] summary')).toContainText('127/80 mmHg');
    expect(await page.evaluate(() => ({ sys: S.days[today()].sys, dia: S.days[today()].dia })))
      .toEqual({ sys: 127, dia: 80 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('Week number rows sit beside their label and fields and navigation stay touchable', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await page.locator('nav button[data-tab="week"]').tap();
    const row = page.locator('#v-week .row').first();
    const label = await row.locator('label').boundingBox();
    const control = await row.locator('.inp').boundingBox();
    expect(control.x).toBeGreaterThanOrEqual(label.x + label.width - 1);
    expect(control.x + control.width).toBeLessThanOrEqual(page.viewportSize().width);
    for (const selector of ['#w_waist', '#w_note', '#wsel', '[data-wnav="-1"]', '[data-wnav="1"]'])
      expect((await page.locator(`#v-week ${selector}`).boundingBox()).height, selector).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('due weekly card remains neutral, full-width and opens the due week by touch', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ settings: { start: addDays(today(), -6), days: 14 } }));
    const card = page.locator('.weekly-checkin-card');
    await expect(card).toContainText('Woche 1 · 0 von 5 Wochenwerten erfasst');
    const button = card.getByRole('button', { name: 'Wochen-Check-in öffnen' });
    const box = await button.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThan(220);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await button.tap();
    await expect(page.locator('#wsel')).toHaveValue('1');
  });

  test('experiment overview and data-basis rows fit after charts and before comparison', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ days: { [today()]: { w: 80, c: 30, k: 1 } } }));
    await page.locator('nav button[data-tab="trend"]').tap();
    await expect(page.locator('#experimentOverview')).toBeVisible();
    await expect(page.locator('#dataBasis')).toBeVisible();
    const width = page.viewportSize().width;
    for (const selector of ['#experimentOverview .overview-stat', '#dataBasis .quality-row']) {
      const boxes = await page.locator(selector).evaluateAll(nodes => nodes.map(node => {
        const box = node.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }));
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(box.left, selector).toBeGreaterThanOrEqual(-1);
        expect(box.right, selector).toBeLessThanOrEqual(width + 1);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await expect(page.locator('#v-trend .chart').first()).toBeVisible();
    const order = await page.locator('#v-trend > *').evaluateAll(nodes => nodes.map(node => node.id||node.querySelector('h2')?.textContent));
    expect(order.slice(0,5)).toEqual(['fixedCharts','experimentSummary','experimentOverview','historicalComparison','dataBasis']);
    await expect(page.locator('#cmpA')).toBeVisible();
    await expect(page.locator('#cmpB')).toBeVisible();
    await page.locator('#cmpA').selectOption('w');
    await expect(page.locator('#cmpChart')).toContainText('Gewicht');
  });

  test('experiment summary rows wrap on phone width and leave charts reachable', async ({ page }) => {
    const start = addDays(today(), -20);
    const days = Object.fromEntries([0, 7, 14].map((offset, i) =>
      [addDays(start, offset), { sys: 130 - i * 2, dia: 82 - i, w: 82 - i }]));
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...blankState().settings, start, days: 28 }, days }));
    await page.locator('nav button[data-tab="trend"]').tap();
    const summary = page.locator('#experimentSummary');
    await expect(summary).toBeVisible();
    await expect(summary.locator('[data-summary="sys"]')).toBeVisible();
    const width = page.viewportSize().width;
    const boxes = await summary.locator('.summary-row').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right };
    }));
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(-1);
      expect(box.right).toBeLessThanOrEqual(width + 1);
    }
    const heading = summary.locator('[data-summary="sys"] h3');
    await heading.evaluate(el => { el.style.maxWidth = '130px'; });
    expect(await heading.evaluate(el => el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    const order = await page.locator('#v-trend > *').evaluateAll(nodes => nodes.map(node => node.id || node.querySelector('h2')?.textContent));
    expect(order.slice(0,5)).toEqual(['fixedCharts','experimentSummary','experimentOverview','historicalComparison','dataBasis']);
    await expect(page.locator('#v-trend .chart').first()).toBeVisible();
    await expect(page.locator('#cmpA')).toBeVisible();
    await expect(page.locator('#cmpB')).toBeVisible();
    await page.locator('#cmpA').selectOption('w');
    await expect(page.locator('#cmpChart')).toContainText('Gewicht');
  });

  test('historical comparison stacks period sides and keeps Verlauf reachable on phone width', async ({ page }) => {
    const start = addDays(today(), -30);
    const days = Object.fromEntries([0, 7, 14].map((offset, i) =>
      [addDays(start, offset), { sys: 130 - i * 2, w: 82 - i }]));
    const archive = blankState({ settings: { ...blankState().settings, start, days: 28 }, days });
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...blankState().settings, start, days: 35 }, days,
      archive: [{ label: `Archiv-${'A'.repeat(160)}`, archivedAt: addDays(start, 20), data: archive }] }));
    await page.locator('nav button[data-tab="trend"]').tap();
    const panel = page.locator('#historicalComparison');
    await expect(panel).toBeVisible();
    await expect(panel.locator('#historicalArchive')).toBeVisible();
    await expect(panel.locator('[data-compare="sys"]')).toBeVisible();
    const width = page.viewportSize().width;
    for (const selector of ['#historicalArchive', '#historicalComparisonContent .sub', '.period-compare-row', '.period-side']) {
      const boxes = await panel.locator(selector).evaluateAll(nodes => nodes.map(node => {
        const box = node.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }));
      expect(boxes.length, selector).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(box.left, selector).toBeGreaterThanOrEqual(-1);
        expect(box.right, selector).toBeLessThanOrEqual(width + 1);
      }
    }
    const context = panel.locator('#historicalComparisonContent .sub').first();
    expect(await context.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    const sides = await panel.locator('[data-compare="sys"] .period-side').evaluateAll(nodes =>
      nodes.map(node => ({ y: node.getBoundingClientRect().y, bottom: node.getBoundingClientRect().bottom })));
    expect(sides[1].y).toBeGreaterThanOrEqual(sides[0].bottom - 1);
    await expect(panel.locator('[data-compare="sys"] .comparison-value-track')).toHaveCount(2);
    await expect(panel).toContainText('130 → 126 mmHg');
    const trackBoxes = await panel.locator('.comparison-value-track').evaluateAll(nodes => nodes.map(node => {
      const track = node.getBoundingClientRect(), card = node.closest('.period-side').getBoundingClientRect();
      return { trackLeft: track.left, trackRight: track.right, cardLeft: card.left, cardRight: card.right };
    }));
    for (const box of trackBoxes) {
      expect(box.trackLeft).toBeGreaterThanOrEqual(box.cardLeft - 1);
      expect(box.trackRight).toBeLessThanOrEqual(box.cardRight + 1);
    }
    expect(await panel.evaluate(el => getComputedStyle(el).overflowX)).not.toBe('auto');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    const order = await page.locator('#v-trend > *').evaluateAll(nodes => nodes.map(node => node.id || node.querySelector('h2')?.textContent));
    expect(order.slice(0,5)).toEqual(['fixedCharts','experimentSummary','experimentOverview','historicalComparison','dataBasis']);
    await expect(page.locator('#v-trend .chart').first()).toBeVisible();
    await expect(page.locator('#cmpA')).toBeVisible();
    await expect(page.locator('#cmpB')).toBeVisible();
  });

  test('fixed charts are drawn at phone width and fit without sideways scrolling', async ({ page }) => {
    const start = addDays(today(), -20), change = addDays(start, 7);
    const meds = [{ id: 'syntheticMed', name: `Synthetic ${'long-name-'.repeat(12)}`,
      dose: '10 mg', category: 'Medikament', startedAt: start, stoppedAt: null }];
    const days = { [start]: { w: 80, g: 90, k: 1, sys: 120, dia: 80, c: 35 },
      [change]: { w: 79, g: 92, k: 1.2, sys: 122, dia: 82, c: 40 } };
    await gotoApp(page);
    await seed(page, blankState({ settings: { ...blankState().settings, start, days: 28, meds }, days,
      weeks: { 1: { rhr: 60, waist: 90 }, 2: { rhr: 61, waist: 89 } },
      doseChanges: [{ date: change, medId: 'syntheticMed', oldDose: '5 mg', newDose: '10 mg' }] }));
    await page.locator('nav button[data-tab="trend"]').tap();
    const figures = page.locator('#v-trend .fixed-charts figure');
    await expect(figures).toHaveCount(7);
    await expect(page.locator('.fixed-charts > h2')).toBeVisible();
    await expect(figures.first().locator('.chart-meta')).toBeVisible();
    await expect(figures.first().locator('.chart-scroll-hint')).toHaveCount(0);
    const widths = await page.locator('.fixed-charts .chart-viewport').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      const svg = node.querySelector('svg').getBoundingClientRect();
      const caption = node.closest('figure').querySelector('figcaption').getBoundingClientRect();
      return { left: box.left, right: box.right, client: node.clientWidth, scroll: node.scrollWidth,
        svg: svg.width, viewBox: node.querySelector('svg').getAttribute('viewBox'), captionLeft: caption.left, captionRight: caption.right,
        tabIndex: node.tabIndex, role: node.getAttribute('role'), label: node.getAttribute('aria-label') };
    }));
    expect(widths).toHaveLength(7);
    const viewportWidth = page.viewportSize().width;
    for (const item of widths) {
      expect(item.left).toBeGreaterThanOrEqual(-1);
      expect(item.right).toBeLessThanOrEqual(viewportWidth + 1);
      expect(item.captionLeft).toBeGreaterThanOrEqual(-1);
      expect(item.captionRight).toBeLessThanOrEqual(viewportWidth + 1);
      // Charts are drawn for the phone width: they fit without sideways scrolling.
      expect(item.svg).toBeLessThanOrEqual(item.client + 1);
      expect(item.scroll).toBeLessThanOrEqual(item.client + 1);
      expect(item.viewBox).toBe('0 0 360 190');
      expect(item.role).toBeNull();
    }
    await expect(figures.first().locator('.chart-delta')).toHaveCount(0); // two weeks: no modeled trend yet
    await expect(figures.nth(3)).toContainText('Diastolisch: 2');
    await expect(figures.nth(3)).toContainText('diastolisch (gestrichelt)');
    for (const panel of ['#experimentOverview', '#experimentSummary', '#historicalComparison', '#dataBasis'])
      await expect(page.locator(panel)).toBeVisible();
    await expect(page.locator('#cmpA')).toBeVisible();
    await expect(page.locator('#cmpB')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBeLessThanOrEqual(2);
  });
});
