// The sender behind the reminder of Keto-Protokoll. It runs in the user's own Cloudflare account.
//
// It keeps, for each device: the push address, the time zone, the two times, the last day with an entry
// and, if switched on, the next moments of the fasting stopwatch. It never receives a health value.
// Everything lives in one Durable Object, whose alarm rings at the next time.
import { DurableObject } from 'cloudflare:workers';
import { localDate, nextAt, validZone } from './times.js';
import { createKeys, sendPush, validEndpoint } from './push.js';
import { page } from './page.js';

const MAX_DEVICES = 5, MAX_BODY = 4096;
const LATE_MS = 2 * 3600e3; // a reminder that could not be sent by then is dropped
const RETRY_MS = 10 * 60e3;
const SLOTS = ['morning', 'evening']; // every day at a fixed time, while the day is empty
const MOMENTS = ['eat', 'fast']; // once, at the moment the app worked out from its stopwatch
const PATHS = ['/key', '/on', '/kept', '/test', '/off'];

const validTime = time => time === '' || (typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time));
const validDay = day => day === null || (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day));
const validMoment = at => at === null || (Number.isSafeInteger(at) && at > 0);
// Older versions of the app do not send `fasting` at all.
const validFasting = fasting => fasting === undefined || (!!fasting && MOMENTS.every(slot => validMoment(fasting[slot])));
const answer = (status, body) => ({ status, body });

export default {
  async fetch(request, env) {
    const url = new URL(request.url), app = new URL(env.APP_URL).origin;
    const reminders = env.REMINDERS.get(env.REMINDERS.idFromName('all'));
    if (url.pathname === '/' && request.method === 'GET') {
      const code = await reminders.codeForPage();
      return new Response(page(code && `${url.origin}/#${code}`), { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      } });
    }
    if (!PATHS.includes(url.pathname)) return new Response('Not found', { status: 404 });
    const cors = { 'Access-Control-Allow-Origin': app, Vary: 'Origin' };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    const reply = ({ status, body }) => Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
    if (request.method !== 'POST') return reply(answer(405, { error: 'method' }));
    if (request.headers.get('Origin') !== app) return reply(answer(403, { error: 'origin' }));
    if (Number(request.headers.get('Content-Length')) > MAX_BODY) return reply(answer(413, { error: 'size' }));
    let body;
    try { body = JSON.parse((await request.text()).slice(0, MAX_BODY)); } catch { /* answered below */ }
    if (!body || typeof body !== 'object') return reply(answer(400, { error: 'body' }));
    return reply(await reminders.handle(url.pathname.slice(1), body));
  },
};

export class Reminders extends DurableObject {
  get store() { return this.ctx.storage.kv; }

  // The code and the signing key are made on the first visit, so there is nothing to set up by hand.
  code() {
    let code = this.store.get('code');
    if (!code) {
      code = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
      this.store.put('code', code);
    }
    return code;
  }
  async keys() {
    if (!this.store.get('keys')) {
      const keys = await createKeys();
      if (!this.store.get('keys')) this.store.put('keys', keys);
    }
    return this.store.get('keys');
  }
  get devices() { return this.store.get('devices') || {}; }

  // The page shows the code only while no device is signed in. Later visitors learn nothing.
  codeForPage() { return Object.keys(this.devices).length ? null : this.code(); }

  async handle(action, body) {
    if (body.code !== this.code()) return answer(403, { error: 'code' });
    if (action === 'key') return answer(200, { key: (await this.keys()).publicKey });
    const { endpoint } = body, now = Date.now();
    if (!validEndpoint(endpoint)) return answer(400, { error: 'endpoint' });
    const devices = this.devices, device = devices[endpoint], { fasting } = body;
    if (!validFasting(fasting)) return answer(400, { error: 'values' });
    if (action === 'on') {
      const { zone, morning, evening, kept } = body;
      if (!validZone(zone) || !validTime(morning) || !validTime(evening) || !validDay(kept)) return answer(400, { error: 'values' });
      if (!device && Object.keys(devices).length >= MAX_DEVICES) return answer(409, { error: 'full' });
      const next = Object.fromEntries(SLOTS.filter(slot => body[slot]).map(slot => [slot, { at: nextAt(now, zone, body[slot]) }]));
      devices[endpoint] = { zone, morning, evening, kept, next };
      this.plan(devices[endpoint], fasting, now);
    } else if (action === 'off') {
      delete devices[endpoint];
    } else {
      if (!device) return answer(404, { error: 'unknown' });
      if (action === 'kept') {
        if (!validDay(body.kept)) return answer(400, { error: 'values' });
        device.kept = body.kept;
        this.plan(device, fasting, now);
      } else {
        const status = await this.push(endpoint);
        if (status === 404 || status === 410) { await this.forget(endpoint); return answer(404, { error: 'unknown' }); }
        return status >= 200 && status < 300 ? answer(200, { ok: true }) : answer(502, { error: 'push', status });
      }
    }
    await this.save(devices);
    return answer(200, { ok: true, fasting: true }); // tells the app that this sender knows the stopwatch
  }

  // A new moment replaces the one before; `null` takes it back.
  plan(device, fasting, now) {
    if (!fasting) return;
    for (const slot of MOMENTS) {
      if (fasting[slot] > now) device.next[slot] = { at: fasting[slot] };
      else delete device.next[slot];
    }
  }

  async save(devices) {
    this.store.put('devices', devices);
    const times = Object.values(devices).flatMap(d => Object.values(d.next).map(n => n.at));
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }
  async forget(endpoint) {
    const devices = this.devices;
    delete devices[endpoint];
    await this.save(devices);
  }
  async push(endpoint) {
    try {
      return await sendPush(endpoint, await this.keys(), { subject: this.env.APP_URL, ttl: LATE_MS / 1000 });
    } catch (e) {
      console.warn('push failed', e.message);
      return 0;
    }
  }

  async alarm() {
    const now = Date.now(), due = [];
    for (const [endpoint, device] of Object.entries(this.devices)) {
      const open = device.kept !== localDate(now, device.zone); // nothing entered yet today
      for (const [slot, { at, since = at }] of Object.entries(device.next)) {
        if (at <= now) due.push({ endpoint, slot, send: (open || MOMENTS.includes(slot)) && now - since < LATE_MS });
      }
    }
    for (const item of due) item.status = item.send ? await this.push(item.endpoint) : 200;
    // Read again: while sending, a device may have changed its times or signed out.
    const devices = this.devices;
    for (const { endpoint, slot, status } of due) {
      const device = devices[endpoint], planned = device?.next[slot];
      if (!planned || planned.at > now) continue;
      if (status === 404 || status === 410) delete devices[endpoint]; // the app was removed from that phone
      else if (status === 0 || status === 429 || status >= 500) device.next[slot] = { at: now + RETRY_MS, since: planned.since ?? planned.at };
      else {
        if (status >= 300) console.warn('push refused', status);
        if (MOMENTS.includes(slot)) delete device.next[slot];
        else device.next[slot] = { at: nextAt(now, device.zone, device[slot]) };
      }
    }
    await this.save(devices);
  }
}
