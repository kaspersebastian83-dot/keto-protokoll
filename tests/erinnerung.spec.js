// Kept days, the easier start on Heute, and the reminder (erinnerung.js, sw.js).
const { test, expect } = require('@playwright/test');
const { addDays, today, blankState, gotoApp, openTab, seed } = require('./helpers');

const SENDER = 'https://keto-erinnerung.example.workers.dev';
const CODE = '0123456789abcdef0123456789abcdef';
const ADDRESS = `${SENDER}/#${CODE}`;
const KEY = 'B' + 'A'.repeat(86);
const ENDPOINT = 'https://web.push.apple.com/synthetic-1';

const round = (days, settings = {}) => blankState({ settings: { start: addDays(today(), -10), lastBackup: today(), ...settings }, days });
const daysAgo = list => Object.fromEntries(list.map(n => [addDays(today(), -n), { w: 90 }]));
const head = page => page.locator('#nextText b');
const text = page => page.locator('#nextText p');
const row = page => page.locator('#keptDays .kept-row');

test.describe('easier start', () => {
  test('one weight makes the day count, and the other measurements stay planned', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, round(daysAgo([1, 2, 4])));
    await expect(head(page)).toHaveText('Morgen-Check');
    await expect(text(page)).toHaveText('Dein Gewicht reicht, damit der Tag zählt.');
    await expect(row(page)).toHaveAttribute('aria-label', '3 von 7 Tagen mit Eintrag, heute noch offen');

    await page.locator('#morningCheckOpen').click();
    await page.locator('#mc_w').fill('90');
    await page.locator('#mcNext').click();
    await expect(page.locator('#mcSay')).toContainText('Damit zählt der Tag.');
    await page.locator('#mcClose').click();

    await expect(text(page)).toHaveText('Heute zählt schon. 4 Messungen stehen noch an.');
    await expect(page.locator('#morningCheckOpen')).toHaveText('Morgen-Check fortsetzen');
    await expect(page.locator('[data-hint="due"]')).toHaveText('1 von 5');
    await expect(row(page)).toHaveAttribute('aria-label', '4 von 7 Tagen mit Eintrag, heute schon dabei');
  });

  test('a gap of two days or more gets a welcome, a single missed day does not', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, round(daysAgo([2, 3])));
    await expect(head(page)).toHaveText('Morgen-Check');
    await seed(page, round(daysAgo([3, 4])));
    await expect(head(page)).toHaveText('Schön, dass du wieder da bist');
    await expect(text(page)).toHaveText('Dein Gewicht reicht, damit der Tag zählt.');
  });

  test('a new round starts without a welcome back and shows only its own days', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, blankState({ settings: { start: addDays(today(), -4), lastBackup: today() } }));
    await expect(head(page)).toHaveText('Morgen-Check');
    await expect(row(page).locator('i')).toHaveCount(5);
  });

  test('without a planned weight the text does not ask for one', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    const state = round({});
    state.settings.measurementSchedule.w = { mode: 'optional', weekdays: [] };
    await seed(page, state);
    await expect(text(page)).toHaveText('Ein Wert reicht, damit der Tag zählt.');
  });

  test('empty leftovers do not count, a ticked meal and a tablet do', async ({ page }) => {
    await gotoApp(page);
    const kept = await page.evaluate(() => {
      const k = (day, meals) => KetoReminder.dayKept(day, meals);
      return [k(undefined), k({}), k({ note: '', sym: [], meds: {} }), k({ w: null }), k({}, ['b']), k({ meds: { m1: false } }), k({ plan: 'n' })];
    });
    expect(kept).toEqual([false, false, false, false, true, true, true]);
  });

  test('links from the reminder open the scale, and in the evening the short diary', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await seed(page, round({}));
    await page.goto('/essen/index.html');
    await page.goto('/index.html#morgen-check');
    await expect(page.locator('#mc_w')).toBeVisible();
    await expect(page).toHaveURL(/index\.html$/);
    await page.goto('/essen/index.html');
    await page.goto('/index.html#abend');
    await expect(page.locator('#v-day details[data-day="diary"]')).toHaveAttribute('open', '');
  });

  test('a reminder of the stopwatch leads from Heute to the stopwatch', async ({ page }) => {
    await gotoApp(page, { defaultView: true });
    await page.evaluate(() => { openReminder('fasten'); });
    await expect(page).toHaveURL(/\/essen\/index\.html#fasten$/);
    await expect(page.locator('#watch .uhr')).toBeVisible();
  });
});

test.describe('reminder', () => {
  test.use({ serviceWorkers: 'block' });

  // A phone that can be asked for push, and a sender that writes down what it is told.
  async function setup(page, mode = {}) {
    const { permission = 'granted', push = true, replies = {} } = mode; // mode.fasting: the sender knows the stopwatch
    const calls = [];
    await page.route(`${SENDER}/**`, async route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const body = request.postDataJSON();
      calls.push({ path, ...body });
      const reply = replies[path]?.(body, calls);
      if (reply === 'abort') return route.abort();
      return route.fulfill({ status: reply || 200, headers, json: path === '/key' ? { key: KEY } : { ok: true, ...(mode.fasting ? { fasting: true } : {}) } });
    });
    await page.addInitScript(({ permission, push, ENDPOINT }) => {
      if (!push) { delete window.PushManager; return; }
      const stored = () => JSON.parse(localStorage.getItem('test_push') || 'null');
      const sub = s => s && { endpoint: s.endpoint, options: { applicationServerKey: new Uint8Array(s.key).buffer }, unsubscribe: async () => { localStorage.removeItem('test_push'); return true; } };
      const pushManager = {
        getSubscription: async () => sub(stored()),
        subscribe: async o => {
          const s = { endpoint: localStorage.getItem('test_endpoint') || ENDPOINT, key: [...o.applicationServerKey], visible: o.userVisibleOnly };
          localStorage.setItem('test_push', JSON.stringify(s)); return sub(s);
        },
      };
      window.PushManager = window.PushManager || function () {};
      const state = () => localStorage.getItem('test_permission') || permission;
      window.Notification = { get permission() { return state(); }, requestPermission: async () => state() };
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ pushManager }), register: async () => {}, addEventListener() {}, controller: null } });
    }, { permission, push, ENDPOINT });
    await gotoApp(page, { defaultView: true });
    await seed(page, round({}));
    return calls;
  }
  async function openPanel(page) {
    await openTab(page, 'set');
    const fold = page.locator('#setRemind details');
    if (await fold.getAttribute('open') === null) await fold.locator('summary').click();
  }
  async function turnOn(page) {
    await openPanel(page);
    await page.locator('#remindAddress').fill(ADDRESS);
    await page.locator('#remindOn').click();
    await expect(page.locator('#remindSay')).toHaveText('Erinnerung ist an');
  }
  const note = page => page.evaluate(async () => (await (await caches.open('keto-erinnerung')).match('/erinnerung-stand.json'))?.json());

  test('is off at first and sends nothing', async ({ page }) => {
    const calls = await setup(page);
    await page.evaluate(() => { const d = getDay(today()); d.w = 90; save(); });
    await openPanel(page);
    await expect(page.locator('#setRemind .fold-hint')).toHaveText('aus');
    await page.waitForTimeout(1000);
    expect(calls).toEqual([]);
  });

  test('turning on signs this device in with the two times, and no health value', async ({ page }) => {
    const calls = await setup(page);
    await openPanel(page);
    await page.locator('#remindMorning').fill('06:30');
    await turnOn(page);
    await expect(page.locator('#setRemind .fold-hint')).toHaveText('06:30 Uhr · 20:00 Uhr');
    expect(calls.map(c => c.path)).toEqual(['/key', '/on']);
    const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(calls[1]).toEqual({ path: '/on', code: CODE, endpoint: ENDPOINT, zone, morning: '06:30', evening: '20:00', kept: null });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('test_push')).visible)).toBe(true);
    expect(await note(page)).toEqual({ kept: null, evening: '20:00' });
  });

  test('the first entry of the day is reported once, and taken back when it is removed', async ({ page }) => {
    const calls = await setup(page);
    await turnOn(page);
    calls.length = 0;
    await page.evaluate(() => { const d = getDay(today()); d.w = 91.2; save(); });
    await expect.poll(() => calls.length).toBe(1);
    expect(calls[0]).toEqual({ path: '/kept', code: CODE, endpoint: ENDPOINT, kept: today() });
    expect(await note(page)).toEqual({ kept: today(), evening: '20:00' });
    await page.evaluate(() => { getDay(today()).g = 99; save(); });
    await page.waitForTimeout(1100);
    expect(calls.length).toBe(1);
    await page.evaluate(() => { delete S.days[today()]; save(); });
    await expect.poll(() => calls.length).toBe(2);
    expect(calls[1].kept).toBe(null);
  });

  test('a meal ticked in Essen counts too', async ({ page }) => {
    const calls = await setup(page);
    await turnOn(page);
    calls.length = 0;
    await page.goto('/essen/index.html');
    await page.locator('[data-meal]').first().check({ force: true });
    await expect.poll(() => calls.map(c => [c.path, c.kept])).toEqual([['/kept', today()]]);
  });

  test('an entry made offline is reported later', async ({ page }) => {
    let online = false;
    const calls = await setup(page, { replies: { '/kept': () => online ? 200 : 'abort' } });
    await turnOn(page);
    await page.evaluate(() => { getDay(today()).w = 90; save(); });
    await expect(page.locator('#remindSay')).toContainText('nicht erreichbar');
    online = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator('#setRemind .fold-hint')).toHaveText('07:00 Uhr · 20:00 Uhr');
    expect(calls.at(-1)).toMatchObject({ path: '/kept', kept: today() });
  });

  test('a changed time is sent at once, and at least one has to stay', async ({ page }) => {
    const calls = await setup(page);
    await turnOn(page);
    await page.locator('#remindEvening').fill('21:15');
    await page.locator('#remindEvening').blur();
    await expect(page.locator('#remindSay')).toHaveText('Uhrzeiten gespeichert');
    expect(calls.at(-1)).toMatchObject({ path: '/on', morning: '07:00', evening: '21:15' });
    await page.evaluate(() => KetoReminder.setTimes({ morning: '', evening: '' })).then(r => expect(r).toMatchObject({ ok: false, kind: 'times' }));
    expect(await page.evaluate(() => KetoReminder.status().evening)).toBe('21:15');
  });

  test('a device the sender has lost signs in again', async ({ page }) => {
    const calls = await setup(page, { replies: { '/kept': (b, all) => all.filter(c => c.path === '/on').length < 2 ? 404 : 200 } });
    await turnOn(page);
    await page.evaluate(() => { getDay(today()).w = 90; save(); });
    await expect.poll(() => calls.map(c => c.path)).toEqual(['/key', '/on', '/kept', '/key', '/on']);
    expect(calls.at(-1).kept).toBe(today());
  });

  test('a subscription the phone replaced is renewed at the next start', async ({ page }) => {
    const calls = await setup(page);
    await turnOn(page);
    await page.evaluate(() => { localStorage.removeItem('test_push'); localStorage.setItem('test_endpoint', 'https://web.push.apple.com/synthetic-2'); });
    calls.length = 0;
    await page.reload();
    await expect.poll(() => calls.map(c => [c.path, c.endpoint])).toEqual([['/key', undefined], ['/on', 'https://web.push.apple.com/synthetic-2']]);
  });

  test('after a journey the sender learns the new time zone', async ({ page }) => {
    const calls = await setup(page);
    await turnOn(page);
    await page.addInitScript(() => {
      const own = Intl.DateTimeFormat.prototype.resolvedOptions;
      Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...own.call(this), timeZone: 'Asia/Tokyo' }; };
    });
    calls.length = 0;
    await page.reload();
    await expect.poll(() => calls.map(c => [c.path, c.zone])).toEqual([['/key', undefined], ['/on', 'Asia/Tokyo']]);
    await page.evaluate(() => KetoReminder.check());
    expect(calls.length).toBe(2);
  });

  test('turning off tells the sender and removes everything here', async ({ page }) => {
    const calls = await setup(page);
    await turnOn(page);
    await page.locator('#remindOff').click();
    await expect(page.locator('#remindSay')).toHaveText('Erinnerung ist aus');
    expect(calls.at(-1)).toEqual({ path: '/off', code: CODE, endpoint: ENDPOINT });
    expect(await page.evaluate(() => [localStorage.getItem('ketoErinnerung_v1'), localStorage.getItem('test_push')])).toEqual([null, null]);
    await expect(page.locator('#remindAddress')).toHaveValue('');
  });

  test('says what is wrong: address, permission, code', async ({ page }) => {
    const calls = await setup(page, { replies: { '/key': () => 403 } });
    await openPanel(page);
    await page.locator('#remindAddress').fill(SENDER);
    await page.locator('#remindOn').click();
    await expect(page.locator('#remindSay')).toContainText('Diese Adresse passt nicht');
    await expect(page.locator('#remindAddress')).toHaveValue(SENDER);
    await page.locator('#remindAddress').fill(ADDRESS);
    await page.locator('#remindOn').click();
    await expect(page.locator('#remindSay')).toContainText('kennt diese Adresse nicht');
    await page.evaluate(() => localStorage.setItem('test_permission', 'denied'));
    calls.length = 0;
    await page.locator('#remindOn').click();
    await expect(page.locator('#remindSay')).toContainText('Mitteilungen sind für diese App ausgeschaltet');
    expect(calls).toEqual([]);
  });

  test('without push support it explains the Home Screen', async ({ page }) => {
    await setup(page, { push: false });
    await openPanel(page);
    await expect(page.locator('#setRemind')).toContainText('Zum Home-Bildschirm');
    await expect(page.locator('#remindOn')).toHaveCount(0);
  });

  test('the address of the sender stays out of the backup', async ({ page }) => {
    await setup(page);
    await turnOn(page);
    const download = page.waitForEvent('download');
    await page.evaluate(() => doExportBackup());
    const fs = require('fs');
    expect(fs.readFileSync(await (await download).path(), 'utf8')).not.toContain(CODE);
  });

  // The stopwatch: the two notifications follow the goal and the times of a fast.
  const H = 36e5;
  const fasts = (page, list, fastGoal = 16) => page.evaluate(s => { localStorage.setItem('ketoEssen_v1', JSON.stringify(s)); }, { version: 1, fasts: list, fastGoal });
  async function openFasting(page) {
    await page.goto('/essen/index.html#fasten');
    await page.locator('#fastPush summary').click();
  }
  const mark = (page, id) => page.locator(`[data-push="${id}"]`);

  test('the switches at the stopwatch tell the sender when the goal is reached, and it moves with goal and start', async ({ page }) => {
    const calls = await setup(page, { fasting: true });
    await turnOn(page);
    const start = Date.now() - 2 * H;
    await fasts(page, [{ id: 'frun', start, goal: 16 }]);
    await openFasting(page);
    await expect(page.locator('#fastPush .fold-hint')).toHaveText('aus');
    await page.waitForTimeout(1000);
    expect(calls.some(c => 'fasting' in c)).toBe(false); // nothing about the fast before it is switched on
    calls.length = 0;
    await mark(page, 'eat').check();
    await expect.poll(() => calls.map(c => [c.path, c.fasting])).toEqual([['/kept', { eat: start + 16 * H, fast: null }]]);
    await expect(page.locator('#fastPush .fold-hint')).toHaveText('an');
    await expect.poll(() => note(page)).toMatchObject({ fasting: [['eat', start + 16 * H]] });
    await page.locator('input[name="goal"][value="12"]').check({ force: true });
    await expect.poll(() => calls.at(-1).fasting).toEqual({ eat: start + 12 * H, fast: null });
    await page.evaluate(() => KetoPlan.moveFast('frun', { start: KetoPlan.fasting().running.start - 36e5 }));
    await expect.poll(() => calls.at(-1).fasting).toEqual({ eat: start + 11 * H, fast: null });
    await mark(page, 'eat').uncheck();
    await expect.poll(() => calls.at(-1).fasting).toEqual({ eat: null, fast: null });
    expect(calls.every(c => Object.keys(c).sort().join() === 'code,endpoint,fasting,kept,path')).toBe(true);
    await expect.poll(async () => Object.keys(await note(page))).toEqual(['kept', 'evening']);
  });

  test('stopping a fast plans the next start at the end of the eating time', async ({ page }) => {
    const calls = await setup(page, { fasting: true });
    await turnOn(page);
    await fasts(page, [{ id: 'frun', start: Date.now() - 17 * H, goal: 16 }]);
    await openFasting(page);
    await mark(page, 'eat').check();
    await mark(page, 'fast').check();
    await expect.poll(() => calls.at(-1).fasting).toEqual({ eat: null, fast: null }); // the goal is behind it
    await page.locator('#fastBtn').click();
    await expect.poll(() => calls.at(-1).fasting.fast).toBeGreaterThan(Date.now() + 7.9 * H);
    const end = await page.evaluate(() => KetoPlan.fasting().last.end);
    expect(calls.at(-1).fasting).toEqual({ eat: null, fast: end + 8 * H });
    await expect(page.locator('#fastPush')).toContainText('Nächste');
  });

  test('a moment that has just passed keeps its words until the push is here', async ({ page }) => {
    await setup(page, { fasting: true });
    await turnOn(page);
    const end = Date.now() - 8 * H - 6e4, at = end + 8 * H;
    await fasts(page, [{ id: 'fa', start: end - 16 * H, end, goal: 16 }]);
    await page.evaluate(() => KetoReminder.setFasting({ fast: true }));
    await expect.poll(() => note(page)).toHaveProperty('fasting');
    const next = (await note(page)).fasting; // the same time tomorrow
    await page.evaluate(async fasting => (await caches.open('keto-erinnerung')).put('/erinnerung-stand.json', new Response(JSON.stringify({ fasting }))), [['fast', at], ['eat', at - 3 * H]]);
    await page.evaluate(() => KetoReminder.check());
    expect((await note(page)).fasting).toEqual([['fast', at], ...next]);
  });

  test('times saved in Einstellungen keep the moments of the stopwatch', async ({ page }) => {
    const calls = await setup(page, { fasting: true });
    await turnOn(page);
    const start = Date.now() - 2 * H;
    await fasts(page, [{ id: 'frun', start, goal: 16 }]);
    await page.evaluate(() => KetoReminder.setFasting({ eat: true, fast: true }));
    await expect.poll(() => calls.at(-1).fasting).toBeTruthy();
    await page.locator('#remindEvening').fill('21:15');
    await page.locator('#remindEvening').blur();
    await expect(page.locator('#remindSay')).toHaveText('Uhrzeiten gespeichert');
    expect(calls.at(-1)).toMatchObject({ path: '/on', evening: '21:15', fasting: { eat: start + 16 * H, fast: null } });
  });

  test('a sender from before the stopwatch is named, and asked again until it is updated', async ({ page }) => {
    const mode = { fasting: false }, calls = await setup(page, mode);
    await turnOn(page);
    await fasts(page, [{ id: 'frun', start: Date.now() - 2 * H, goal: 16 }]);
    await openFasting(page);
    await mark(page, 'eat').check();
    await expect(page.locator('#fastPush')).toContainText('Dein Sender kennt die Stoppuhr noch nicht');
    await expect(page.locator('#fastPush .fold-hint')).toHaveText('Problem');
    expect(Object.keys(await note(page))).toEqual(['kept', 'evening']); // it will not ring, so the words must not wait for it
    mode.fasting = true;
    await page.reload();
    await expect(page.locator('#fastPush .fold-hint')).toHaveText('an');
    await expect.poll(() => note(page)).toHaveProperty('fasting');
    const sent = calls.length;
    await page.evaluate(() => KetoReminder.check());
    expect(calls.length).toBe(sent);
  });

  test('without the reminder the stopwatch leads to Einstellungen', async ({ page }) => {
    const calls = await setup(page);
    await openFasting(page);
    await expect(mark(page, 'eat')).toHaveCount(0);
    await page.locator('#fastPush a').click();
    await expect(page.locator('#setRemind')).toBeVisible();
    expect(calls).toEqual([]);
  });
});

test('the next start rolls on to the same time of day when it was let pass', async ({ page }) => {
  await gotoApp(page);
  const next = await page.evaluate(() => {
    const at = (d, h, m = 0) => new Date(2027, 2, d, h, m).getTime();
    const state = { fasts: [{ id: 'fa', start: at(26, 20), end: at(27, 12), goal: 16 }], fastGoal: 16 };
    return [at(27, 13), at(27, 20), at(28, 9), at(28, 20, 5)].map(now => KetoPlan.fastMoments(now, state).fast - at(27, 20)).concat(KetoPlan.fastMoments(at(27, 13), { fasts: [], fastGoal: 16 }).fast, at(28, 20) - at(27, 20), at(29, 20) - at(27, 20));
  });
  const [first, day, two] = [0, next[5], next[6]];
  expect(next.slice(0, 5)).toEqual([first, day, day, two, null]);
});

test.describe('service worker', () => {
  test('chooses words for the time of day and names no value', async () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'sw.js'), 'utf8');
    const self = { addEventListener() {} };
    const reminderText = new Function('self', `${source};return reminderText`)(self);
    const at = time => new Date(`2026-03-05T${time}:00`);
    expect(reminderText({ kept: '2026-03-04', evening: '20:00' }, at('07:00')).to).toBe('morgen-check');
    expect(reminderText({ kept: null, evening: '20:00' }, at('20:00')).to).toBe('abend');
    expect(reminderText({ kept: '2026-03-05', evening: '20:00' }, at('20:00')).title).toBe('Heute zählt schon');
    expect(reminderText({}, at('07:00')).to).toBe('morgen-check');
    expect(reminderText({}, at('19:00')).to).toBe('abend');
  });

  test('a push at the moment of the stopwatch is about the stopwatch, and only once', async () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'sw.js'), 'utf8');
    const fastingDue = new Function('self', `${source};return fastingDue`)({ addEventListener() {} });
    const at = Date.parse('2026-03-05T20:00:00');
    expect(fastingDue({ fasting: [['fast', at]] }, at)).toEqual(['fast', at]);
    expect(fastingDue({ fasting: [['fast', at + 864e5], ['eat', at]] }, at + 100 * 6e4)).toEqual(['eat', at]);
    expect(fastingDue({ fasting: [['eat', at]] }, at - 5 * 6e4)).toBe(undefined);
    expect(fastingDue({ fasting: [['eat', at]] }, at + 3 * 36e5)).toBe(undefined);
    expect(fastingDue({ kept: null, evening: '20:00' }, at)).toBe(undefined);
  });

  test('a tap goes to the page with the stopwatch, else to Heute, else opens it', async () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'sw.js'), 'utf8');
    const home = 'https://app.example/keto/';
    const tap = async (to, urls) => {
      const on = {}, did = [];
      const pages = urls.map(u => ({ url: home + u, focus: async () => {}, postMessage: m => did.push(['message', u, m.to]), navigate: async t => did.push(['navigate', u, t.replace(home, '')]) }));
      const self = { addEventListener: (name, f) => { on[name] = f; }, registration: { scope: home }, clients: { matchAll: async () => pages, openWindow: async t => did.push(['open', t.replace(home, '')]) } };
      new Function('self', source)(self);
      let done; on.notificationclick({ notification: { close() {}, data: { to } }, waitUntil: p => { done = p; } });
      await done; return did;
    };
    expect(await tap('fasten', ['index.html', 'essen/index.html#woche'])).toEqual([['message', 'essen/index.html#woche', 'fasten']]);
    expect(await tap('fasten', ['index.html'])).toEqual([['message', 'index.html', 'fasten']]);
    expect(await tap('fasten', ['gym/index.html'])).toEqual([['navigate', 'gym/index.html', 'essen/index.html#fasten']]);
    expect(await tap('fasten', [])).toEqual([['open', 'essen/index.html#fasten']]);
    expect(await tap('abend', ['essen/index.html'])).toEqual([['navigate', 'essen/index.html', 'index.html#abend']]);
  });

  test('shows a notification for an empty push', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium can deliver a push in a test');
    await context.grantPermissions(['notifications']);
    await gotoApp(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // The headless browser of the checks keeps no list of notifications, so the worker writes down what it shows.
    const worker = context.serviceWorkers()[0];
    await worker.evaluate(() => { self.shown = []; self.registration.showNotification = async (title, options) => { self.shown.push({ title, tag: options.tag, to: options.data.to }); }; });
    const cdp = await context.newCDPSession(page);
    const registration = new Promise(resolve => cdp.on('ServiceWorker.workerRegistrationUpdated', e => e.registrations[0] && resolve(e.registrations[0].registrationId)));
    await cdp.send('ServiceWorker.enable');
    const push = async () => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(page.url()).origin, registrationId: await registration, data: '' });
    await push();
    await expect.poll(() => worker.evaluate(() => self.shown.length)).toBe(1);
    expect((await worker.evaluate(() => self.shown))[0]).toMatchObject({ tag: 'erinnerung', to: expect.stringMatching(/^(morgen-check|abend)$/) });
    // The note the page leaves in the cache changes the words.
    await page.evaluate(async day => (await caches.open('keto-erinnerung')).put('/erinnerung-stand.json', new Response(JSON.stringify({ kept: day, evening: '20:00' }))), today());
    await push();
    await expect.poll(() => worker.evaluate(() => self.shown.at(-1).title)).toBe('Heute zählt schon');
    // At the moment of the stopwatch: first its own words, then the reminder again.
    await page.evaluate(async day => (await caches.open('keto-erinnerung')).put('/erinnerung-stand.json', new Response(JSON.stringify({ kept: day, evening: '20:00', fasting: [['eat', Date.now() - 1000]] }))), today());
    await push();
    await expect.poll(() => worker.evaluate(() => self.shown.at(-1))).toEqual({ title: 'Zeit zu essen', tag: 'fasten', to: 'fasten' });
    await push();
    await expect.poll(() => worker.evaluate(() => self.shown.at(-1).title)).toBe('Heute zählt schon');
  });
});
