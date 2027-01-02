// One path through the app (1.24.0): Heute names the next step, every part opens the same way
// and hands over to the next one. All data here is synthetic.
const { test, expect } = require('@playwright/test');
const { gotoApp, blankState, seed, openTab } = require('./helpers');

const THURSDAY = new Date(2026, 0, 8, 9, 0), DAY = '2026-01-08';
const FRIDAY = new Date(2026, 0, 9, 9, 0), SATURDAY = new Date(2026, 0, 10, 9, 0);
const MEASURED = { w: 80, g: 90, k: 1, sys1: 120, dia1: 80, sys2: 120, dia2: 80, p: 60 };
const NOTED = { c: 20, en: 3, hu: 2, plan: 'y' };
const put = (page, key, value) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, value]);
const state = (days = {}, settings = {}) => blankState({ settings: { start: '2026-01-05', lastBackup: DAY, ...settings }, days });

test.describe('Heute as a path through the day', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(THURSDAY); });

  test('the next step follows where the user is, and a skipped step does not block the day', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, state());
    const title = page.locator('#nextText b'), act = page.locator('#nextAct button'), mark = id => page.locator(`#v-day .path [data-step="${id}"]`);
    await expect(page.locator('h1')).toHaveText('Heute');
    await expect(page.locator('#v-day .path [data-step]')).toHaveCount(4); // Messungen, Mahlzeiten, Training, Über den Tag
    await expect(title).toHaveText('Morgen-Check');
    await expect(page.locator('#nextText p')).toHaveText('Dein Gewicht reicht, damit der Tag zählt.');
    await expect(act).toHaveText('Morgen-Check starten');
    await expect(mark('due')).toHaveAttribute('data-state', 'next');
    await expect(mark('plan')).toHaveAttribute('data-state', '');

    // Breakfast is ticked although measurements are open: the path moves on to the next meal.
    await page.locator('details[data-day="plan"]>summary').click();
    await page.locator('#dayPlan input').first().check();
    await expect(title).toHaveText(/^Mittag: /);
    await expect(mark('plan')).toHaveAttribute('data-state', 'next');
    await expect(mark('due')).toHaveAttribute('data-state', '');
    await act.click();
    await expect(page.locator('#status')).toHaveText('Mittag abgehakt');
    await expect(page.locator('[data-hint="plan"]')).toHaveText('2 von 4');
    await expect(page.locator('#dayPlan input').nth(1)).toBeChecked();
    await expect(act).toBeFocused(); // the next meal can be ticked from the same place
    await act.click();
    await act.click();
    await expect(mark('plan')).toHaveAttribute('data-state', 'done');
    expect(await page.evaluate(d => S.days[d]?.c, DAY)).toBeUndefined(); // ticking never writes a day value

    await expect(title).toHaveText('Über den Tag');
    await act.click();
    await expect(page.locator('#v-day details[data-day][open]')).toHaveCount(1);
    await expect(page.locator('#f_c')).toBeInViewport();
    await page.locator('#f_c').fill('20');
    await page.locator('#f_c').blur();
    for (const sel of ['[data-feel="en"]', '[data-feel="hu"]', '[data-plan="y"]']) await page.locator(sel).click();
    await expect(mark('diary')).toHaveAttribute('data-state', 'done');
    // Everything later is done, so the open step from the morning comes back.
    await expect(title).toHaveText('Morgen-Check');
    await expect(mark('due')).toHaveAttribute('data-state', 'next');
  });

  test('a finished day says so, and the marks show what is done', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await put(page, 'ketoEssen_v1', { eaten: { [DAY]: ['f', 'm', 'a', 's'] } });
    await seed(page, state({ [DAY]: { ...MEASURED, ...NOTED } }));
    await expect(page.locator('#nextText b')).toHaveText('Für heute ist alles erledigt.');
    await expect(page.locator('#nextText p')).toHaveText('Training: 0 von 2 diese Woche, weiter mit A.');
    await expect(page.locator('#nextAct')).toBeHidden();
    for (const id of ['due', 'plan', 'diary']) await expect(page.locator(`#v-day .path [data-step="${id}"]`)).toHaveAttribute('data-state', 'done');
    await expect(page.locator('#v-day .path [data-step="gym"]')).toHaveAttribute('data-state', '');
    await expect(page.locator('#v-day [data-state="next"]')).toHaveCount(0);
  });

  test('medication comes after the morning check and opens from the button at the top', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, state({ [DAY]: MEASURED }, { meds: [{ id: 'm1', name: 'Testmed A', dose: '10 mg', category: 'Medikament' }] }));
    await expect(page.locator('#v-day .path [data-step]').first()).toHaveAttribute('data-step', 'due');
    await expect(page.locator('#v-day .path [data-step]').nth(1)).toHaveAttribute('data-step', 'meds');
    await expect(page.locator('#nextText b')).toHaveText('Medikamente');
    await page.getByRole('button', { name: 'Medikamente eintragen' }).click();
    await expect(page.locator('details[data-day="meds"]')).toHaveAttribute('open', '');
    await page.locator('[data-med="m1"][data-mv="1"]').click();
    await expect(page.locator('#v-day .path [data-step="meds"]')).toHaveAttribute('data-state', 'done');
    await expect(page.locator('#nextText b')).toHaveText(/^Frühstück: /);
  });

  test('the weekly check-in is the last step of its day and opens its week', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await put(page, 'ketoEssen_v1', { eaten: { [DAY]: ['f', 'm', 'a', 's'] } });
    await seed(page, state({ [DAY]: { ...MEASURED, ...NOTED } }, { start: '2026-01-02' })); // day 7
    await expect(page.locator('#v-day .path [data-step]').last()).toHaveAttribute('data-step', 'week');
    await expect(page.locator('#nextText b')).toHaveText('Wochen-Check-in');
    await expect(page.locator('#v-day .path [data-step="week"]')).toHaveAttribute('data-state', 'next');
    await page.getByRole('button', { name: 'Wochenwerte eintragen' }).click();
    await expect(page.locator('#v-week')).toBeVisible();
    await expect(page.locator('#subtabs [aria-selected="true"]')).toHaveText('Woche');
    expect(await page.evaluate(() => curWeek)).toBe(1);
  });

  test('another day has no next step, and "Heute" in the bar leads back to today', async ({ page }) => {
    await gotoApp(page);
    await seed(page, state());
    await page.locator('[data-nav="-1"]').click();
    await expect(page.locator('h1')).toHaveText('7. Januar');
    await expect(page.locator('#overview,#nextAct,#v-day .path')).toHaveCount(0);
    await expect(page.locator('#f_w')).toBeVisible();
    await page.locator('nav.bar [data-tab="day"]').click();
    await expect(page.locator('h1')).toHaveText('Heute');
    await expect(page.locator('#nextText b')).toHaveText('Morgen-Check');
  });

  test('the path fits a small phone in light and dark without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      await gotoApp(page, { defaultView: true });
      await seed(page, state({ [DAY]: MEASURED }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      const done = page.locator('#v-day .path [data-step="due"] .mark'), open = page.locator('#v-day .path [data-step="diary"] .mark');
      expect(await done.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(await open.evaluate(el => getComputedStyle(el).backgroundColor));
      await expect(page.locator('#nextAct button')).toBeInViewport({ ratio: 1 });
    }
  });
});

test.describe('Links between the parts', () => {
  test('an address with a view name opens that view, and a reload starts on Heute again', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await gotoApp(page);
    for (const [hash, view, title] of [['verlauf', '#v-trend', 'Verlauf'], ['woche', '#v-week', 'Verlauf'], ['labor', '#v-lab', 'Verlauf'], ['drucken', '#v-print', 'Drucken'], ['einstellungen', '#v-set', 'Einstellungen'], ['heute', '#v-day', 'Heute']]) {
      await page.goto('/index.html#' + hash);
      await expect(page.locator(view)).toBeVisible();
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page).toHaveURL(/\/index\.html$/);
    }
    await page.goto('/index.html#einstellungen');
    await page.reload();
    await expect(page.locator('#v-day')).toBeVisible();
    await page.goto('/index.html#gibtesnicht');
    await expect(page.locator('#v-day')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Verlauf and Einstellungen are reached from another part', async ({ page }) => {
    await page.goto('/essen/index.html');
    await page.locator('nav.bar').getByRole('link', { name: 'Verlauf' }).click();
    await expect(page.locator('#v-trend')).toBeVisible();
    await page.goto('/gym/index.html');
    await page.locator('#moreBtn').click();
    await page.locator('nav.bar').getByRole('link', { name: 'Einstellungen' }).click();
    await expect(page.locator('#v-set')).toBeVisible();
    await expect(page.locator('h1')).toHaveText('Einstellungen');
    await expect(page.locator('#v-set')).toContainText('Keto-Protokoll v'); // rendered to the end
  });

  test('typing in Verlauf is not lost when a view name appears in the address', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    await openTab(page, 'week');
    await page.locator('#v-week textarea').first().fill('Testnotiz');
    await page.evaluate(() => { location.hash = 'woche'; });
    await expect(page).toHaveURL(/\/index\.html$/);
    await expect(page.locator('#v-week')).toBeVisible();
    await page.reload();
    await openTab(page, 'week');
    await expect(page.locator('#v-week textarea').first()).toHaveValue('Testnotiz');
  });
});

test.describe('Essen opens with the next meal and leads through the week', () => {
  test('the button at the top ticks one meal after the other', async ({ page }) => {
    await page.clock.setFixedTime(THURSDAY);
    await page.goto('/essen/index.html');
    await expect(page.locator('h1')).toHaveText('Essen');
    await expect(page.locator('.tabs [role="tab"]')).toHaveText(['Woche', 'Einkauf', 'Vorkochen', 'Rezepte', 'Fasten']);
    const title = page.locator('#heroText b'), act = page.locator('#heroAct button');
    await expect(title).toHaveText(/^Frühstück: /);
    await act.click();
    await expect(page.locator('[data-meal="f"]')).toBeChecked();
    await expect(title).toHaveText(/^Mittag: /);
    await expect(act).toBeFocused();
    await page.locator('[data-meal="m"]').check(); // ticking in the list moves the head on as well
    await expect(title).toHaveText(/^Abend: /);
    await act.click();
    await act.click();
    await expect(title).toHaveText('Für heute ist alles gegessen.');
    await expect(page.locator('#heroAct')).toBeHidden();
    await page.locator('.tabs [data-tab="rezepte"]').click();
    await expect(page.locator('#hero,#heroAct')).toHaveCount(2);
    await expect(page.locator('#hero')).toBeHidden();
    await expect(page.locator('#heroAct')).toBeHidden();
  });

  test('before the prep day the week points to the shopping list, and each list hands over to the next step', async ({ page }) => {
    await page.clock.setFixedTime(THURSDAY);
    await page.goto('/essen/index.html');
    await expect(page.locator('#view')).not.toContainText('wird vorgekocht'); // three days ahead: not yet
    await page.clock.setFixedTime(FRIDAY);
    await page.reload();
    await expect(page.locator('#view')).toContainText('Übermorgen wird vorgekocht');
    await page.clock.setFixedTime(SATURDAY);
    await page.reload();
    await expect(page.locator('#view')).toContainText('Morgen wird vorgekocht');
    await expect(page.locator('#view')).toContainText('0 von 27 der Einkaufsliste im Wagen');
    await page.getByRole('button', { name: 'Zur Einkaufsliste' }).click();
    await expect(page.locator('.tabs [aria-selected="true"]')).toHaveText('Einkauf');
    await page.getByRole('link', { name: /Weiter zum Vorkochen/ }).click();
    await expect(page.locator('.tabs [aria-selected="true"]')).toHaveText('Vorkochen');
    await page.locator('[data-prep="0"]').check();
    await page.getByRole('link', { name: 'Weiter zur Woche' }).click();
    await expect(page.locator('.tabs [aria-selected="true"]')).toHaveText('Woche');
    await page.locator('.tabs [data-tab="einkauf"]').click();
    await expect(page.getByRole('link', { name: /Weiter zum Vorkochen/ })).toContainText('1 von 10 Schritten');
    // A complete shopping list needs no reminder.
    await page.evaluate(() => KetoPlan.update(s => { s.shop.done = KetoPlan.shopItems(s).map(i => i.id); }));
    await page.locator('.tabs [data-tab="woche"]').click();
    await expect(page.locator('#view')).not.toContainText('wird vorgekocht');
  });

  test('"Noch hungrig?" leads to Mahlzeit', async ({ page }) => {
    await page.goto('/essen/index.html');
    await page.locator('[data-fold="tips"]>summary').click();
    await page.getByRole('link', { name: /Lust auf Fast Food/ }).click();
    await expect(page).toHaveURL(/\/mahlzeit\/index\.html$/);
  });
});

test.describe('Training speaks German like the rest', () => {
  test('start, running session, progress and data carry no English labels', async ({ page }) => {
    await page.goto('/gym/index.html');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.locator('h1')).toHaveText('Training');
    const tabs = page.locator('#tabs [role="tab"]');
    await expect(tabs).toHaveText(['Einheit', 'Fortschritt', 'Daten']);
    await expect(page.locator('#heroText b')).toHaveText('Einheit A ist dran');
    const english = /\b(session|start|sets?|reps?|rest|today|history|data|export|import|delete|finish|discard|weight|week)\b/i;
    const text = async () => (await page.locator('#app').innerText()).replace(/Goblet Squat|Split Squat|Pallof Press|Face Pulls/g, '');
    expect(await text()).not.toMatch(english);
    await page.getByRole('button', { name: 'Einheit A starten', exact: true }).click();
    await page.locator('[data-act="tick"]').first().click();
    await expect(page.locator('#restbar')).toContainText('Pause');
    expect(await text()).not.toMatch(english);
    await page.locator('#restbar').click();
    for (const name of ['Fortschritt', 'Daten']) {
      await tabs.filter({ hasText: name }).click();
      await expect(tabs.filter({ hasText: name })).toHaveAttribute('aria-selected', 'true');
      expect(await text()).not.toMatch(english);
    }
  });

  test('weights are shown with a decimal comma', async ({ page }) => {
    await page.goto('/gym/index.html');
    await put(page, 'gymlog.v1', { sessions: [{ id: 1, date: '2026-01-06T10:00:00.000Z', type: 'B', mins: 40, entries: { goblet: [{ w: 22.5, r: 10 }, { w: 22.5, r: 10 }, { w: 22.5, r: 10 }] } }], draft: null });
    await page.reload();
    await page.getByRole('button', { name: 'Einheit A starten', exact: true }).click();
    const first = page.locator('[data-exc="goblet"]');
    await expect(first).toContainText('Zuletzt: 22,5 kg × 10, 10, 10');
    await expect(first.locator('.hint')).toHaveText('Letztes Mal alle Wiederholungen geschafft. Tippen für 25 kg.');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gymlog.v1')).sessions[0].entries.goblet[0].w)).toBe(22.5); // stored values stay numbers
  });
});

test('Mahlzeit shows the order bar only once something is in the cart, above the bar of the app', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/mahlzeit/index.html');
  const order = page.locator('.toolbar'), bar = page.locator('nav.bar');
  await expect(bar).toBeVisible();
  await expect(order).toBeHidden();
  await page.locator('.quickadd').first().click();
  await expect(order).toBeVisible();
  const a = await order.boundingBox(), b = await bar.boundingBox();
  expect(a.y + a.height).toBeLessThanOrEqual(b.y);
  await page.locator('#navstats').click(); // the stats stay reachable with an empty cart
  await expect(page.locator('#statssheet')).toBeVisible();
});

test.describe('The main parts stand out in the bar', () => {
  for (const scheme of ['light', 'dark']) {
    test(`names in the bar are as dark as the text, and the open part is tinted (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 320, height: 640 });
      for (const [url, here] of [['/index.html', 'Heute'], ['/essen/index.html', 'Essen'], ['/gym/index.html', 'Training'], ['/mahlzeit/index.html', 'Mehr']]) {
        await page.goto(url);
        await expect(page.locator('nav.bar>a,nav.bar>button')).toHaveCount(5);
        await page.waitForTimeout(700); // the tinted lens slides over from the part before
        const bar = await page.evaluate(() => {
          const text = getComputedStyle(document.documentElement).getPropertyValue('--text').trim().toLowerCase();
          const hex = c => '#' + c.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
          const lens = document.querySelector('nav.bar>.lens'), l = lens.getBoundingClientRect();
          const here = getComputedStyle(document.documentElement).getPropertyValue('--here').trim().toLowerCase();
          return [...document.querySelectorAll('nav.bar>a,nav.bar>button')].map(el => {
            const r = el.getBoundingClientRect(), cs = getComputedStyle(el), on = el.matches('[aria-current="page"],.on');
            return { name: el.textContent.trim(), on, asText: hex(cs.color) === text, size: parseFloat(cs.fontSize), weight: +cs.fontWeight,
              tinted: hex(getComputedStyle(lens).backgroundColor) === here && Math.abs(l.left - r.left) < 1.5 && Math.abs(l.width - r.width) < 1.5, cut: el.scrollWidth > el.clientWidth + 1 };
          });
        });
        expect(bar.filter(b => b.on).map(b => b.name)).toEqual([here]);
        for (const b of bar) {
          expect(b.cut, b.name + ' fits').toBe(false);
          expect(b.size).toBeGreaterThanOrEqual(11.5);
          expect(b.weight).toBeGreaterThanOrEqual(600);
          expect(b.asText, b.name + ' in text colour').toBe(!b.on);
          expect(b.tinted).toBe(b.on);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      }
    });
  }
});
