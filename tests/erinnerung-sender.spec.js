// The sender in erinnerung-sender/, run in Node with a stand-in for Cloudflare's storage.
const { test, expect } = require('@playwright/test');
const { createPublicKey, verify } = require('crypto');
const { readFileSync } = require('fs');
const { join } = require('path');

const SRC = join(__dirname, '..', 'erinnerung-sender', 'src');
const dataUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const load = name => import(dataUrl(readFileSync(join(SRC, name), 'utf8')));
async function loadSender() {
  const inline = name => dataUrl(readFileSync(join(SRC, name), 'utf8'));
  const code = readFileSync(join(SRC, 'index.js'), 'utf8')
    .replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')
    .replace(/'\.\/(\w+\.js)'/g, (_, name) => `'${inline(name)}'`);
  return import(dataUrl(code));
}

const APP = 'https://kaspersebastian83-dot.github.io';
const PHONE = 'https://web.push.apple.com/synthetic-1';
const berlin = text => Date.parse(text);

test.describe.configure({ mode: 'serial' }); // the clock and fetch are replaced

test.describe('sender', () => {
  const realNow = Date.now, realFetch = globalThis.fetch;
  let now, sent, status;
  test.beforeEach(() => {
    now = berlin('2026-03-05T05:00:00Z'); sent = []; status = 201;
    Date.now = () => now;
    globalThis.fetch = async (url, options) => { sent.push({ url, ...options }); return new Response(null, { status }); };
  });
  test.afterEach(() => { Date.now = realNow; globalThis.fetch = realFetch; });

  async function start() {
    const { default: worker, Reminders } = await loadSender();
    const data = new Map(); let alarm = null;
    const storage = { kv: { get: k => structuredClone(data.get(k)), put: (k, v) => data.set(k, structuredClone(v)) }, setAlarm: async t => { alarm = t; }, deleteAlarm: async () => { alarm = null; } };
    const env = { APP_URL: `${APP}/keto-protokoll/` }, object = new Reminders({ storage }, env);
    env.REMINDERS = { idFromName: n => n, get: () => object };
    const call = (path, init) => worker.fetch(new Request(`https://sender.example${path}`, init), env);
    const page = async () => (await call('/')).text();
    const code = (await page()).match(/#(\w+)</)[1];
    const post = async (path, body, origin = APP) => {
      const r = await call(path, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ code, endpoint: PHONE, ...body }) });
      return { status: r.status, body: await r.json() };
    };
    const on = body => post('/on', { zone: 'Europe/Berlin', morning: '07:00', evening: '20:00', kept: null, ...body });
    return { code, page, post, on, alarmAt: () => alarm && new Date(alarm).toISOString(), ring: async time => { now = time ?? alarm; await object.alarm(); } };
  }

  test('reminds in the morning and in the evening while the day is empty', async () => {
    const s = await start();
    expect((await s.on()).status).toBe(200);
    expect(s.alarmAt()).toBe('2026-03-05T06:00:00.000Z');
    await s.ring(); expect(sent.length).toBe(1);
    expect(s.alarmAt()).toBe('2026-03-05T19:00:00.000Z');
    await s.ring(); expect(sent.length).toBe(2);
    expect(s.alarmAt()).toBe('2026-03-06T06:00:00.000Z');
  });

  test('stays quiet on a day with an entry, and starts again the next day', async () => {
    const s = await start();
    await s.on(); await s.ring();
    await s.post('/kept', { kept: '2026-03-05' });
    await s.ring(); expect(sent.length).toBe(1);
    await s.ring(); expect(sent.length).toBe(2);
  });

  test('sends a signed message without any content', async () => {
    const s = await start(); await s.on();
    const { body: { key } } = await s.post('/key');
    expect((await s.post('/test')).status).toBe(200);
    const [{ url, body, headers }] = sent;
    expect([url, body, headers.TTL]).toEqual([PHONE, undefined, '7200']);
    const [, token, k] = headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/), [h, p, signature] = token.split('.');
    expect(k).toBe(key);
    expect(JSON.parse(Buffer.from(p, 'base64url'))).toMatchObject({ aud: 'https://web.push.apple.com', sub: `${APP}/keto-protokoll/` });
    const raw = Buffer.from(key, 'base64url');
    const jwk = { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') };
    expect(verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  test('tries again after a failure, but not for longer than two hours', async () => {
    const s = await start(); await s.on({ evening: '' });
    status = 503;
    await s.ring(); expect(s.alarmAt()).toBe('2026-03-05T06:10:00.000Z');
    for (let i = 0; i < 20 && s.alarmAt() < '2026-03-06'; i++) await s.ring();
    expect(sent.length).toBe(12);
    expect(s.alarmAt()).toBe('2026-03-06T06:00:00.000Z');
  });

  test('a late alarm does not remind in the middle of the day', async () => {
    const s = await start(); await s.on();
    await s.ring(berlin('2026-03-05T11:00:00Z'));
    expect(sent.length).toBe(0);
    expect(s.alarmAt()).toBe('2026-03-05T19:00:00.000Z');
  });

  test('forgets a phone whose app was removed, and then shows the address again', async () => {
    const s = await start(); await s.on();
    expect(await s.page()).not.toContain(s.code);
    status = 410; await s.ring();
    expect(s.alarmAt()).toBe(null);
    expect(await s.page()).toContain(s.code);
    expect((await s.post('/kept', { kept: null })).status).toBe(404);
  });

  test('the stopwatch rings once at its moment, also on a day with an entry', async () => {
    const s = await start(), at = time => berlin(`2026-03-05T${time}:00Z`);
    expect((await s.on({ kept: '2026-03-05', fasting: { eat: at('11:05'), fast: null } })).body).toEqual({ ok: true, fasting: true });
    await s.ring(); expect(sent.length).toBe(0); // 07:00, the day counts already
    expect(s.alarmAt()).toBe('2026-03-05T11:05:00.000Z');
    await s.ring(); expect(sent.length).toBe(1);
    expect(s.alarmAt()).toBe('2026-03-05T19:00:00.000Z');
  });

  test('a moved moment replaces the old one, null takes it back, and an entry alone leaves it', async () => {
    const s = await start(), at = time => berlin(`2026-03-05T${time}:00Z`);
    await s.on({ morning: '', evening: '', fasting: { eat: at('11:05'), fast: null } });
    await s.post('/kept', { kept: null, fasting: { eat: at('09:05'), fast: null } });
    expect(s.alarmAt()).toBe('2026-03-05T09:05:00.000Z');
    await s.post('/kept', { kept: '2026-03-05' });
    expect(s.alarmAt()).toBe('2026-03-05T09:05:00.000Z');
    await s.post('/kept', { kept: '2026-03-05', fasting: { eat: null, fast: at('18:00') } });
    expect(s.alarmAt()).toBe('2026-03-05T18:00:00.000Z');
    await s.post('/kept', { kept: '2026-03-05', fasting: { eat: null, fast: null } });
    expect(s.alarmAt()).toBe(null);
  });

  test('the stopwatch tries again after a failure, and a late moment is dropped', async () => {
    const s = await start(), at = time => berlin(`2026-03-05T${time}:00Z`);
    await s.on({ morning: '', evening: '', fasting: { eat: at('11:00'), fast: null } });
    status = 503; await s.ring(); expect(s.alarmAt()).toBe('2026-03-05T11:10:00.000Z');
    status = 201; await s.ring(); expect(sent.length).toBe(2);
    expect(s.alarmAt()).toBe(null);
    await s.post('/kept', { kept: null, fasting: { eat: null, fast: at('15:00') } });
    await s.ring(at('17:30')); expect(sent.length).toBe(2);
    expect(s.alarmAt()).toBe(null);
  });

  test('turns away other pages, wrong codes, other addresses and bad values', async () => {
    const s = await start();
    expect((await s.post('/key', {}, 'https://example.com')).status).toBe(403);
    expect((await s.post('/key', { code: 'x' })).status).toBe(403);
    for (const endpoint of ['https://example.com/a', 'http://web.push.apple.com/a', 'https://web.push.apple.com.example.com/a', 'https://web.push.apple.com:8443/a', null])
      expect((await s.on({ endpoint })).status, String(endpoint)).toBe(400);
    for (const bad of [{ zone: 'Nowhere/City' }, { morning: '7:00' }, { evening: '24:00' }, { kept: 'yesterday' }, { fasting: null }, { fasting: {} }, { fasting: { eat: '12:00', fast: null } }])
      expect((await s.on(bad)).status, JSON.stringify(bad)).toBe(400);
    for (let i = 0; i < 5; i++) expect((await s.on({ endpoint: `${PHONE}-${i}` })).status).toBe(200);
    expect((await s.on({ endpoint: `${PHONE}-6` })).status).toBe(409);
    expect((await s.on({ endpoint: `${PHONE}-1`, morning: '08:00' })).status).toBe(200);
  });
});

test('times follow the local clock across both clock changes', async () => {
  const { nextAt, localDate } = await load('times.js');
  const next = (from, zone, time) => new Date(nextAt(Date.parse(from), zone, time)).toISOString();
  expect(next('2026-03-28T06:00:00Z', 'Europe/Berlin', '07:00')).toBe('2026-03-29T05:00:00.000Z'); // summer time begins that night
  expect(next('2026-10-24T05:00:00Z', 'Europe/Berlin', '07:00')).toBe('2026-10-25T06:00:00.000Z');
  expect(next('2026-06-01T05:00:00Z', 'Europe/Berlin', '07:00')).toBe('2026-06-02T05:00:00.000Z'); // exactly now means tomorrow
  expect(next('2026-06-01T12:00:00Z', 'Pacific/Auckland', '07:00')).toBe('2026-06-01T19:00:00.000Z');
  expect(next('2026-03-29T00:30:00Z', 'Europe/Berlin', '02:30') > '2026-03-29T00:30').toBe(true); // a time that does not exist that night
  expect(localDate(Date.parse('2026-06-01T22:30:00Z'), 'Europe/Berlin')).toBe('2026-06-02');
});
