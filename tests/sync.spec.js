const { test, expect } = require('@playwright/test');
const { gotoApp, today, addDays, blankState } = require('./helpers');

// Requests must reach the stand-in for Dropbox below, not the service worker.
test.use({ serviceWorkers: 'block' });

// A small stand-in for the Dropbox API: one file with versions, shared by all "devices" of a test.
function fakeDropbox() {
  const box = { file: null, rev: 0, down: false, denied: false, loseNextUploadAnswer: false, uploads: 0, calls: [], codes: {} };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'dropbox-api-result' };
  const json = (route, status, body, extra = {}) => route.fulfill({ status, headers: { ...headers, ...extra }, contentType: 'application/json', body: JSON.stringify(body) });
  box.write = data => { box.file = typeof data === 'string' ? data : JSON.stringify(data); box.rev++; };
  box.data = () => JSON.parse(box.file);
  box.attach = async context => {
    await context.route(/https:\/\/www\.dropbox\.com\/oauth2\/authorize/, route => {
      const q = new URL(route.request().url()).searchParams;
      box.authorize = Object.fromEntries(q);
      const back = new URL(q.get('redirect_uri'));
      back.search = box.refuse ? new URLSearchParams({ error: 'access_denied', state: q.get('state') }) : new URLSearchParams({ code: 'code-1', state: q.get('state') });
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
    });
    await context.route(/https:\/\/(api|content)\.dropboxapi\.com\//, async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-headers': 'authorization,content-type,dropbox-api-arg' } });
      if (box.down) return route.abort();
      box.calls.push(url.pathname);
      if (url.pathname === '/oauth2/token') {
        const body = new URLSearchParams(request.postData());
        box.tokenRequest = Object.fromEntries(body);
        if (box.denied) return json(route, 400, { error: 'invalid_grant' });
        return json(route, 200, { access_token: 'access', expires_in: 14400, ...(body.get('code') ? { refresh_token: 'refresh' } : {}) });
      }
      if (url.pathname.endsWith('/revoke')) return json(route, 200, null);
      if (box.denied) return json(route, 401, { error_summary: 'invalid_access_token/' });
      const missing = () => json(route, 409, { error_summary: 'path/not_found/' });
      if (url.pathname.endsWith('/get_metadata')) return box.file === null ? missing() : json(route, 200, { '.tag': 'file', rev: 'r' + box.rev });
      if (url.pathname.endsWith('/download')) {
        if (box.file === null) return missing();
        return route.fulfill({ status: 200, headers: { ...headers, 'dropbox-api-result': JSON.stringify({ rev: 'r' + box.rev }) }, body: box.file });
      }
      const arg = JSON.parse(request.headers()['dropbox-api-arg']);
      if (box.beforeUpload) { const f = box.beforeUpload; box.beforeUpload = null; f(); }
      const fits = box.file === null ? arg.mode === 'add' : arg.mode.update === 'r' + box.rev;
      if (!fits) return json(route, 409, { error_summary: 'path/conflict/file/' });
      box.write(request.postData()); box.uploads++;
      if (box.loseNextUploadAnswer) { box.loseNextUploadAnswer = false; return route.abort(); }
      return json(route, 200, { rev: 'r' + box.rev });
    });
  };
  return box;
}

const KEY = 'ketoProtokoll_v1';
async function device(browser, box, state) {
  const context = await browser.newContext({ serviceWorkers: 'block', baseURL: test.info().project.use.baseURL });
  await box.attach(context);
  const page = await context.newPage();
  await gotoApp(page);
  if (state) { await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, state]); await page.reload(); }
  return page;
}
const openSettings = page => page.evaluate(() => show('set'));
async function connect(page) {
  await openSettings(page);
  await page.locator('#syncConnect').click();
  await expect(page.locator('#setSync')).toContainText('Zuletzt abgeglichen');
}
async function syncNow(page) { await page.evaluate(() => KetoSync.syncNow()); }
const stored = (page, key = KEY) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
async function enterWeight(page, value) {
  await page.evaluate(() => show('day'));
  await page.evaluate(v => { const el = document.querySelector('#f_w'); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
}
const round = (overrides = {}) => blankState({ ...overrides, settings: { start: addDays(today(), -5), name: 'Test', ...overrides.settings } });

test('off by default: nothing is sent before the user connects', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round());
  await enterWeight(page, '80');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(3000);
  expect(box.calls).toEqual([]);
  await openSettings(page);
  await expect(page.locator('#setSync')).toContainText('Gesundheitsdaten liegen dann auch bei Dropbox');
});

test('signing in needs no secret, clears the code from the address and uploads a loadable backup', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round({ days: { [today()]: { w: 80 } } }));
  await connect(page);
  expect(box.authorize).toMatchObject({ client_id: 'vgkfcbvnnth4g82', response_type: 'code', token_access_type: 'offline', code_challenge_method: 'S256' });
  expect(box.tokenRequest.code_verifier.length).toBeGreaterThan(42);
  expect(box.tokenRequest.client_secret).toBeUndefined();
  expect(new URL(box.authorize.redirect_uri).pathname).toBe('/');
  expect(page.url()).not.toContain('code=');
  expect(box.data().days[today()].w).toBe(80);
  // The file in Dropbox is also a valid backup file.
  page.on('dialog', d => d.accept());
  await page.setInputFiles('#importFile', { name: 'keto-protokoll.json', mimeType: 'application/json', buffer: Buffer.from(box.file) });
  await expect(page.locator('#status')).toHaveText('Backup geladen');
  expect((await stored(page)).abgleich).toBeUndefined();
});

test('a file with fasts is marked as new, even if Heute was not opened since the update', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round({ days: { [today()]: { w: 80 } } }));
  await connect(page);
  // Before the update: old numbers in the file, here and in the last common version.
  box.write({ ...box.data(), dataVersion: 7, abgleich: { ...box.data().abgleich, version: 1 } });
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem(KEY)); s.dataVersion = 7; localStorage.setItem(KEY, JSON.stringify(s)); });
  await page.goto('/essen/index.html#fasten');
  await page.locator('#fastBtn').click();
  await syncNow(page);
  await expect.poll(() => box.data().bereiche?.essen?.fasts?.length).toBe(1);
  expect(box.data().abgleich.version).toBe(2);
  expect(box.data().days[today()].w).toBe(80);
});

test('a refused sign-in is explained and leaves sync off', async ({ browser }) => {
  const box = fakeDropbox(); box.refuse = true;
  const page = await device(browser, box, round());
  await openSettings(page);
  await page.locator('#syncConnect').click();
  await expect(page.locator('#setSync [role=alert]')).toContainText('nicht abgeschlossen');
  await expect(page.locator('#syncConnect')).toBeVisible();
});

test('a second device receives everything, and later changes travel both ways by themselves', async ({ browser }) => {
  const box = fakeDropbox();
  const phone = await device(browser, box, round({ days: { [addDays(today(), -1)]: { w: 81 } } }));
  await phone.evaluate(() => { KetoPlan.update(s => { s.shop.done = ['eier']; }); localStorage.setItem('gymlog.v1', JSON.stringify({ sessions: [{ id: 1, date: '2026-01-01T10:00:00.000Z', type: 'A', mins: 40, entries: {} }], draft: { type: 'B', start: 1, entries: {} } })); });
  await connect(phone);
  expect(box.data().bereiche.gym.draft, 'a running session stays on its device').toBeUndefined();

  const pc = await device(browser, box);
  await connect(pc);
  expect((await stored(pc)).settings.name).toBe('Test');
  expect((await stored(pc)).days[addDays(today(), -1)].w).toBe(81);
  expect((await stored(pc, 'ketoEssen_v1')).shop.done).toEqual(['eier']);
  expect((await stored(pc, 'gymlog.v1')).sessions).toHaveLength(1);

  // Saving is enough; no button is pressed.
  await enterWeight(phone, '80,5');
  await expect.poll(() => box.data().days[today()]?.w, { timeout: 10000 }).toBe(80.5);
  await syncNow(pc);
  await pc.evaluate(() => show('day'));
  await expect(pc.locator('#f_w')).toHaveValue('80,5');
  expect((await stored(phone, 'gymlog.v1')).draft.type).toBe('B');
});

test('entries made offline on both devices are combined', async ({ browser }) => {
  const box = fakeDropbox();
  const phone = await device(browser, box, round()), pc = await device(browser, box);
  await connect(phone); await connect(pc);
  box.down = true;
  await enterWeight(phone, '80');
  await pc.evaluate(() => { S.days[addDays(today(), -1)] = { g: 95 }; save(); });
  await syncNow(phone);
  expect(await phone.evaluate(() => KetoSync.status())).toMatchObject({ problem: 'offline', urgent: false });
  await phone.evaluate(() => show('day'));
  await expect(phone.locator('#nudge')).toBeHidden();
  box.down = false;
  await syncNow(phone); await syncNow(pc); await syncNow(phone);
  for (const page of [phone, pc]) {
    const s = await stored(page);
    expect(s.days[today()].w).toBe(80);
    expect(s.days[addDays(today(), -1)].g).toBe(95);
  }
  const uploads = box.uploads;
  await syncNow(phone); await syncNow(pc);
  expect(box.uploads, 'devices settle and stop writing').toBe(uploads);
});

test('a file changed during the upload is merged, not overwritten; a lost answer is not counted twice', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round());
  await page.evaluate(() => localStorage.setItem('mahlzeit.v1', JSON.stringify({ saves: 5, log: [], relapses: [], start: '2026-01-01' })));
  await connect(page);
  box.beforeUpload = () => { const d = box.data(); d.days[addDays(today(), -2)] = { w: 82 }; box.write(d); };
  await enterWeight(page, '80');
  await syncNow(page);
  expect(box.data().days).toMatchObject({ [today()]: { w: 80 }, [addDays(today(), -2)]: { w: 82 } });

  const setSaves = n => page.evaluate(n => { const m = JSON.parse(localStorage.getItem('mahlzeit.v1')); m.saves = n; localStorage.setItem('mahlzeit.v1', JSON.stringify(m)); }, n);
  await setSaves(6);
  box.loseNextUploadAnswer = true;
  await syncNow(page);
  await setSaves(7);
  await syncNow(page);
  expect(box.data().bereiche.mahlzeit.saves).toBe(7);
});

test('a lost answer is recognised even after another device has built on that upload', async ({ browser }) => {
  const box = fakeDropbox(), a = await device(browser, box, round()), b = await device(browser, box);
  const saves = (page, n) => page.evaluate(n => localStorage.setItem('mahlzeit.v1', JSON.stringify({ ...JSON.parse(localStorage.getItem('mahlzeit.v1') || '{"log":[],"relapses":[],"start":"2026-01-01"}'), saves: n })), n);
  await saves(a, 5); await connect(a); await connect(b);
  await saves(a, 6); await saves(b, 7);
  box.loseNextUploadAnswer = true;
  await syncNow(a); await syncNow(b);
  expect(box.data().bereiche.mahlzeit.saves).toBe(8);
  await syncNow(a); await syncNow(b);
  expect(box.data().bereiche.mahlzeit.saves).toBe(8);
  expect((await stored(a, 'mahlzeit.v1')).saves).toBe(8);
});

test('damaged data in one area does not hold up the others', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round());
  await connect(page);
  await page.evaluate(() => localStorage.setItem('ketoEssen_v1', JSON.stringify({ version: 1, shop: { own: {} } })));
  const d = box.data(); d.days[today()] = { w: 77 }; box.write(d);
  await syncNow(page);
  expect((await stored(page)).days[today()].w).toBe(77);
});

test('typing is kept when data arrives', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round());
  await connect(page);
  await page.evaluate(() => show('day'));
  await page.locator('#f_w').focus();
  await page.keyboard.type('79');
  const d = box.data(); d.days[today()] = { g: 90 }; box.write(d);
  await syncNow(page);
  await expect(page.locator('#f_w')).toHaveValue('79');
  await page.locator('#f_w').blur();
  expect((await stored(page)).days[today()]).toMatchObject({ w: 79, g: 90 });
});

test('losing many entries asks first; declining brings them back', async ({ browser }) => {
  const days = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [addDays(today(), -i), { w: 80 + i }]));
  const box = fakeDropbox(), page = await device(browser, box, round({ days }));
  await connect(page);
  await page.evaluate(() => { S.days = {}; save(); });
  let question = '';
  page.once('dialog', d => { question = d.message(); d.dismiss(); });
  await syncNow(page);
  expect(question).toContain('5 Tage im Protokoll fehlen auf diesem Gerät');
  expect(Object.keys((await stored(page)).days)).toHaveLength(5);
  expect(Object.keys(box.data().days)).toHaveLength(5);
  await page.evaluate(() => { S.days = {}; save(); });
  page.once('dialog', d => d.accept());
  await syncNow(page);
  expect(box.data().days).toEqual({});
});

test('damaged local data is not sent and is replaced from Dropbox', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round({ days: { [today()]: { w: 80 } } }));
  await connect(page);
  const before = box.file;
  await page.evaluate(k => localStorage.setItem(k, '{broken'), KEY);
  await page.reload();
  await page.waitForTimeout(500);
  expect(box.file).toBe(before);
  await page.evaluate(() => save()); // the empty state now replaces the unreadable text
  await syncNow(page);
  expect((await stored(page)).days[today()].w).toBe(80);
  expect(box.data().days[today()].w).toBe(80);
});

for (const [name, content, problem] of [['damaged', '{broken', 'unreadable'], ['from a newer app version', { ...round(), dataVersion: 99, abgleich: { version: 1 } }, 'newer'], ['in a newer file version', { ...round(), abgleich: { version: 3 } }, 'newer']]) {
  test(`a file that is ${name} is left alone and reported on Heute`, async ({ browser }) => {
    const box = fakeDropbox(), page = await device(browser, box, round({ days: { [today()]: { w: 80 } } }));
    await connect(page);
    box.write(content); const file = box.file;
    await syncNow(page);
    expect(await page.evaluate(() => KetoSync.status().problem)).toBe(problem);
    expect(box.file).toBe(file);
    expect((await stored(page)).days[today()].w).toBe(80);
    await page.evaluate(() => show('day'));
    await expect(page.locator('#nudge')).toContainText('Abgleich mit Dropbox');
  });
}

test('a withdrawn sign-in asks to connect again', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round());
  await connect(page);
  box.denied = true;
  await syncNow(page);
  await openSettings(page);
  await expect(page.locator('#syncConnect')).toHaveText('Neu verbinden');
  box.denied = false;
  await connect(page);
});

test('disconnecting and deleting everything stay on this device', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round({ days: { [today()]: { w: 80 } } }));
  await connect(page);
  page.on('dialog', d => d.accept());
  await page.locator('#syncOff').click();
  await expect(page.locator('#syncConnect')).toBeVisible();
  await expect.poll(() => box.calls.at(-1)).toContain('revoke');
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ketoSync')))).toEqual([]);
  expect((await stored(page)).days[today()].w).toBe(80);

  await connect(page);
  await page.locator('#reset').click();
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => KetoSync.status().connected)).toBe(false);
  expect(box.data().days[today()].w).toBe(80);
});

test('the other areas sync on their own pages', async ({ browser }) => {
  const box = fakeDropbox(), page = await device(browser, box, round());
  await connect(page);
  await page.goto('/essen/index.html#einkauf');
  await page.locator('[data-item="eier"]').check();
  await expect.poll(() => box.data().bereiche.essen?.shop.done, { timeout: 10000 }).toEqual(['eier']);
  let d = box.data(); d.bereiche.essen.shop.done = ['eier', 'feta']; d.bereiche.gym = { sessions: [{ id: 7, date: new Date().toISOString(), type: 'A', mins: 42, entries: {} }] }; box.write(d);
  await syncNow(page);
  await expect(page.locator('[data-item="feta"]')).toBeChecked();

  await page.goto('/gym/index.html');
  await page.locator('[data-act="tab"][data-t="history"]').click();
  await expect(page.locator('#view')).toContainText('42 min');
  d = box.data(); d.bereiche.gym.sessions[0].mins = 43; d.bereiche.mahlzeit = { saves: 3, log: [], relapses: [today()], start: '2026-01-01' }; box.write(d);
  await syncNow(page);
  await expect(page.locator('#view')).toContainText('43 min');

  await page.goto('/mahlzeit/index.html');
  await expect(page.locator('#greet')).toContainText('Heute schon geschwächelt');
});

test('recent sync counts as a backup; the data versions of the two scripts match', async ({ browser }) => {
  const days = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [addDays(today(), -i), { w: 80 }]));
  const box = fakeDropbox(), page = await device(browser, box, round({ days }));
  expect(await page.evaluate(() => backupUrgency())).toBe('critical');
  await connect(page);
  expect(await page.evaluate(() => backupUrgency())).toBe('none');
  expect(await page.evaluate(() => KetoSync.DATA_VERSION === DATA_VERSION)).toBe(true);
});
