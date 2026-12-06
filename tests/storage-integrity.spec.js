const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today } = require('./helpers');

const KEY = 'ketoProtokoll_v1';
const PREFIX = 'ketoProtokoll_corrupt_';
const BROKEN = '{"dataVersion":7,"days":{"2026-01-01":{"w":80'; // synthetic, cut off mid-write
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), KEY);
const copies = (page) => page.evaluate((p) => Object.keys(localStorage).filter(k => k.startsWith(p)).map(k => localStorage.getItem(k)), PREFIX);
async function enterWeight(page, value) {
  await page.fill('#f_w', value);
  await page.locator('#f_w').blur();
}

test.describe('Unreadable stored data', () => {
  test('is kept as a copy, flagged on Heute, downloadable, and never overwritten', async ({ page }) => {
    await gotoApp(page);
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, BROKEN]);
    await page.reload();
    await expect(page.locator('#corruptWarn')).toContainText('Gespeicherte Daten nicht lesbar');
    expect(await copies(page)).toEqual([BROKEN]);
    expect(await stored(page)).toBe(BROKEN); // nothing written yet

    const download = page.waitForEvent('download');
    await page.click('#corruptDownload');
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^keto-protokoll-unlesbar-.*\.json$/);
    expect(require('fs').readFileSync(await file.path(), 'utf8')).toBe(BROKEN);

    await enterWeight(page, '82,4'); // normal use continues on a fresh state
    expect(JSON.parse(await stored(page)).days[today()].w).toBe(82.4);
    expect(await copies(page)).toEqual([BROKEN]);

    await page.reload(); // the warning stays until acknowledged, and is not duplicated
    await expect(page.locator('#corruptWarn')).toBeVisible();
    expect(await copies(page)).toHaveLength(1);
    await page.click('#corruptSeen');
    await expect(page.locator('#corruptWarn')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#corruptWarn')).toHaveCount(0);

    await page.click('nav button[data-tab="set"]'); // still listed in Settings until deleted
    await expect(page.locator('#setBackup')).toContainText('Unlesbarer Datenstand');
    page.once('dialog', dialog => dialog.accept());
    await page.click('[data-corrupt-delete]');
    expect(await copies(page)).toEqual([]);
  });

  test('valid JSON that is not a state object is treated the same way', async ({ page }) => {
    await gotoApp(page);
    await page.evaluate((k) => localStorage.setItem(k, '[1,2,3]'), KEY);
    await page.reload();
    await expect(page.locator('#corruptWarn')).toBeVisible();
    expect(await copies(page)).toEqual(['[1,2,3]']);
  });

  test('when no copy fits, saving is blocked until the original has been downloaded', async ({ page }) => {
    await page.addInitScript((prefix) => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (String(key).startsWith(prefix)) throw new DOMException('full', 'QuotaExceededError');
        return real.call(this, key, value);
      };
    }, PREFIX);
    await gotoApp(page);
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, BROKEN]);
    await page.reload();
    await expect(page.locator('#corruptWarn')).toContainText('Es war kein Platz für eine Kopie');
    await expect(page.locator('#corruptImport')).toHaveCount(0);
    await expect(page.locator('#corruptSeen')).toHaveCount(0);
    await enterWeight(page, '82,4');
    await expect(page.locator('#status')).toHaveText('Speichern gesperrt – erst die unlesbaren Daten herunterladen');
    expect(await stored(page)).toBe(BROKEN);

    const download = page.waitForEvent('download');
    await page.click('#corruptDownload');
    expect(require('fs').readFileSync(await (await download).path(), 'utf8')).toBe(BROKEN);
    await page.fill('#f_g', '95'); // the user holds the original now: saving works, including the earlier weight
    await page.locator('#f_g').blur();
    expect(JSON.parse(await stored(page)).days[today()]).toEqual({ w: 82.4, g: 95 });
  });

  test('a normal start shows no warning and Alles löschen removes kept copies', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await expect(page.locator('#corruptWarn')).toHaveCount(0);
    await page.evaluate((p) => localStorage.setItem(p + '2026-01-01T00:00:00.000Z', 'x'), PREFIX);
    await page.click('nav button[data-tab="set"]');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#reset');
    expect(await copies(page)).toEqual([]);
  });
});

test.describe('Two open tabs', () => {
  test('a save in one tab appears in the other, and the other keeps what is being typed', async ({ context }) => {
    const first = await context.newPage();
    await gotoApp(first);
    await seed(first, blankState());
    const second = await context.newPage();
    await gotoApp(second);

    await first.fill('#f_w', '82,4'); // typing, not yet saved
    await second.fill('#f_g', '95');
    await second.locator('#f_g').blur();

    await expect(first.locator('#f_g')).toHaveValue('95');
    await expect(first.locator('#f_w')).toHaveValue('82,4');
    await expect(first.locator('#status')).toHaveText('In einem anderen Tab geändert – Daten neu geladen');
    await first.locator('#f_w').blur();
    expect(JSON.parse(await stored(first)).days[today()]).toEqual({ g: 95, w: 82.4 });
  });

  test('typing in a field without an id (medication name) is kept as well', async ({ context }) => {
    const first = await context.newPage();
    await gotoApp(first);
    await seed(first, blankState({ settings: { ...blankState().settings, meds: [
      { id: 'syntheticMed', name: 'Testmed', dose: '1 mg', category: 'Medikament', startedAt: today(), stoppedAt: null }] } }));
    await first.click('nav button[data-tab="set"]');
    const second = await context.newPage();
    await gotoApp(second);

    const name = first.locator('#v-set [data-mi="0"][data-mk="name"]');
    await name.fill('Testmed A'); // typing, not yet saved
    await second.fill('#f_g', '95');
    await second.locator('#f_g').blur();

    await expect(first.locator('#status')).toHaveText('In einem anderen Tab geändert – Daten neu geladen');
    await expect(name).toHaveValue('Testmed A');
    await name.blur();
    const saved = JSON.parse(await stored(first));
    expect(saved.settings.meds[0].name).toBe('Testmed A');
    expect(saved.days[today()]).toEqual({ g: 95 });
  });

  test('a save lock from unreadable data ends when another tab restores readable data', async ({ context }) => {
    await context.addInitScript((prefix) => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (String(key).startsWith(prefix)) throw new DOMException('full', 'QuotaExceededError');
        return real.call(this, key, value);
      };
    }, PREFIX);
    const first = await context.newPage();
    await gotoApp(first);
    await first.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, BROKEN]);
    await first.reload();
    await expect(first.locator('#corruptWarn')).toContainText('Es war kein Platz für eine Kopie');
    // Another tab replaces the unreadable data with a readable state.
    const second = await context.newPage();
    await second.goto('/index.html');
    await second.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(blankState({ days: { [today()]: { g: 95 } } }))]);
    await expect(first.locator('#corruptWarn')).toHaveCount(0);
    await enterWeight(first, '82,4');
    expect(JSON.parse(await stored(first)).days[today()]).toEqual({ g: 95, w: 82.4 });
  });

  test('a missed change is never overwritten: the save is refused and the newer data loaded', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    // A write this tab did not hear about (no storage event in the writing tab itself).
    await page.evaluate(([k, d]) => { const s = JSON.parse(localStorage.getItem(k)); s.days[d] = { g: 99 }; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, today()]);
    await enterWeight(page, '82,4');
    await expect(page.locator('#status')).toContainText('In einem anderen Tab geändert');
    expect(JSON.parse(await stored(page)).days[today()]).toEqual({ g: 99 });
    await expect(page.locator('#f_g')).toHaveValue('99');
    await enterWeight(page, '82,4'); // works normally against the loaded data
    expect(JSON.parse(await stored(page)).days[today()]).toEqual({ g: 99, w: 82.4 });
  });
});
