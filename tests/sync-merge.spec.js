const { test, expect } = require('@playwright/test');
const M = require('../sync-merge.js');
const { blankState } = require('./helpers');

// Pure functions, no page needed. All data is synthetic.
const copy = v => JSON.parse(JSON.stringify(v));
const state = (overrides = {}) => blankState({ ...overrides, settings: { start: '2026-01-01', ...overrides.settings } });
function edit(base, change) { const out = copy(base); change(out); return out; }
const merge = (area, base, local, remote, more = {}) => M.mergeArea(area, { base, local, remote, ...more });

test('values of the same day entered on two devices are combined', () => {
  const base = state({ days: { '2026-01-01': { w: 80 } } });
  const phone = edit(base, s => { s.days['2026-01-02'] = { w: 79.5, sym: ['A'] }; });
  const pc = edit(base, s => { s.days['2026-01-02'] = { g: 90, sym: ['B'] }; s.settings.name = 'Test'; });
  const out = merge('protokoll', base, phone, pc);
  expect(out.days['2026-01-02']).toEqual({ w: 79.5, g: 90, sym: ['A', 'B'] });
  expect(out.settings.name).toBe('Test');
  expect(M.same('protokoll', out, merge('protokoll', base, pc, phone)), 'both devices reach the same result').toBe(true);
});

test('when both changed the same value the later change wins, on either device', () => {
  const base = state({ days: { '2026-01-01': { w: 80 } } });
  const a = edit(base, s => { s.days['2026-01-01'].w = 81; }), b = edit(base, s => { s.days['2026-01-01'].w = 82; });
  expect(merge('protokoll', base, a, b, { localEdited: '2026-01-02T10', remoteEdited: '2026-01-02T09' }).days['2026-01-01'].w).toBe(81);
  expect(merge('protokoll', base, b, a, { localEdited: '2026-01-02T09', remoteEdited: '2026-01-02T10' }).days['2026-01-01'].w).toBe(81);
});

test('a deletion reaches the other device, unless the entry was changed there', () => {
  const base = { sessions: [1, 2].map(id => ({ id, date: `2026-01-0${id}T10:00:00.000Z`, type: 'A', mins: 40, entries: {} })) };
  const without = edit(base, d => { d.sessions.shift(); });
  expect(merge('gym', base, base, without).sessions.map(s => s.id)).toEqual([2]);
  const changed = edit(base, d => { d.sessions[0].mins = 50; });
  expect(merge('gym', base, changed, without).sessions.map(s => s.id)).toEqual([1, 2]);
});

test('without a common version nothing is deleted, and an empty new device never overrides real data', () => {
  const real = state({ days: { '2026-01-01': { w: 80 }, '2026-01-02': { w: 79 } }, weeks: { 1: { waist: 90 } }, settings: { name: 'Test', carbGoal: 30, days: 60 } });
  const blank = blankState({ settings: { start: '2026-02-01' } });
  for (const [local, remote] of [[real, blank], [blank, real]]) {
    const out = merge('protokoll', null, local, remote);
    expect(out.settings).toMatchObject({ start: '2026-01-01', name: 'Test', carbGoal: 30, days: 60 });
    expect(out.days).toEqual(real.days);
    expect(out.weeks).toEqual(real.weeks);
  }
});

test('first contact of two filled devices moves weeks to the kept start date', () => {
  const more = state({ days: { '2026-01-01': { w: 80 }, '2026-01-02': { w: 79 } }, weeks: { 1: { waist: 90 } } });
  const less = blankState({ settings: { start: '2026-01-15' }, days: { '2026-01-16': { w: 78 } }, weeks: { 1: { waist: 88 } } });
  const out = merge('protokoll', null, less, more);
  expect(Object.keys(out.days).sort()).toEqual(['2026-01-01', '2026-01-02', '2026-01-16']);
  expect(out.weeks).toEqual({ 1: { waist: 90 }, 3: { waist: 88 } });
});

test('entries made elsewhere while a new round was started go into the archived round', () => {
  const base = state({ days: { '2026-01-01': { w: 80 } }, weeks: { 1: { waist: 90 } } });
  const phone = edit(base, s => {
    s.archive.push({ archivedAt: '2026-02-01', label: 'Runde 1', data: { settings: copy(base.settings), days: copy(base.days), weeks: copy(base.weeks), labs: [], labDates: base.labDates, doseChanges: [] } });
    s.settings.start = '2026-02-01'; s.days = { '2026-02-01': { w: 75 } }; s.weeks = {};
  });
  const pc = edit(base, s => { s.days['2026-01-31'] = { w: 76 }; s.days['2026-02-02'] = { w: 74 }; s.weeks[4] = { waist: 85 }; });
  for (const out of [merge('protokoll', base, phone, pc), merge('protokoll', base, pc, phone)]) {
    expect(out.settings.start).toBe('2026-02-01');
    expect(out.days).toEqual({ '2026-02-01': { w: 75 }, '2026-02-02': { w: 74 } });
    expect(out.weeks).toEqual({});
    expect(out.archive).toHaveLength(1);
    expect(out.archive[0].data.days['2026-01-31']).toEqual({ w: 76 });
    expect(out.archive[0].data.weeks).toEqual({ 1: { waist: 90 }, 4: { waist: 85 } });
  }
});

test('lists with keys: medications, dose changes and dated limits from both devices are kept', () => {
  const base = state({ settings: { meds: [{ id: 'a', name: 'Testmed A', dose: '10 mg', startedAt: null, stoppedAt: null }] } });
  const one = edit(base, s => { s.settings.meds[0].dose = '20 mg'; s.doseChanges.push({ date: '2026-01-05', medId: 'a', oldDose: '10 mg', newDose: '20 mg' }); });
  const two = edit(base, s => { s.settings.meds.push({ id: 'b', name: 'Testmed B', dose: '1', startedAt: null, stoppedAt: null }); s.settings.carbGoalHistory.push({ date: '2026-01-06', value: 25 }); });
  const out = merge('protokoll', base, one, two);
  expect(out.settings.meds.map(m => [m.id, m.dose])).toEqual([['a', '20 mg'], ['b', '1']]);
  expect(out.doseChanges).toHaveLength(1);
  expect(out.settings.carbGoalHistory).toHaveLength(2);
});

test('Mahlzeit totals add up what both devices counted since the last sync', () => {
  const base = { saves: 5, kcalAvoided: 1000, euroSaved: 20.5, record: 4, relapses: ['2026-01-01'], log: [], start: '2026-01-01' };
  const a = { ...base, saves: 6, euroSaved: 30.6, record: 6, log: [{ d: '2026-01-03', h: 9, k: 'stop' }] };
  const b = { ...base, saves: 7, euroSaved: 25.5, record: 5, relapses: ['2026-01-01', '2026-01-02'], log: [{ d: '2026-01-02', h: 9, k: 'stop' }] };
  expect(merge('mahlzeit', base, a, b)).toEqual({ ...base, saves: 8, euroSaved: 35.6, record: 6, relapses: ['2026-01-01', '2026-01-02'], log: [...b.log, ...a.log] });
  expect(merge('mahlzeit', null, a, b).saves, 'no common version: do not count twice').toBe(7);
  // The same total on both sides still means two separate increases.
  const same = { ...base, saves: 6, kcalAvoided: 1200 };
  expect(merge('mahlzeit', base, same, copy(same))).toMatchObject({ saves: 7, kcalAvoided: 1400 });
});

test('shopping: ticks and prices combine, and clearing the list clears it everywhere', () => {
  const base = { version: 1, eaten: {}, prep: [0], shop: { done: ['eier'], prices: { eier: 199 }, own: [], budget: null } };
  const a = edit(base, s => { s.shop.done = ['eier', 'feta']; s.prep = [0, 2]; }), b = edit(base, s => { s.shop.done = []; s.shop.prices.feta = 149; });
  const out = merge('essen', base, a, b);
  expect(out.shop.done).toEqual(['feta']);
  expect(out.shop.prices).toEqual({ eier: 199, feta: 149 });
  expect(out.prep).toEqual([0, 2]);
});

test('damaged parts of an area are recognised before merging', () => {
  for (const shop of [{ own: {} }, { own: [null] }, { prices: [] }, { done: 'x' }]) expect(M.valid('essen', { version: 1, shop }), JSON.stringify(shop)).toBe(false);
  expect(M.valid('essen', { version: 1 })).toBe(true);
  expect(M.valid('mahlzeit', { log: [null] })).toBe(false);
});

test('losing much at once is reported; a new round is not a loss; a running gym session is not sent', () => {
  const days = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2026-01-${String(i + 1).padStart(2, '0')}`, { w: 80 }]));
  const base = state({ days });
  expect(M.plan('protokoll', { base, local: edit(base, s => { s.days = {}; }), remote: base }).there).toBe(12);
  expect(M.plan('protokoll', { base, local: base, remote: edit(base, s => { s.days = {}; }) }).here).toBe(12);
  const round = edit(base, s => { s.archive.push({ archivedAt: '2026-02-01', label: 'x', data: { settings: s.settings, days, weeks: {} } }); s.days = {}; });
  expect(M.plan('protokoll', { base, local: round, remote: base }).there).toBe(0);
  expect(M.clean('gym', { sessions: [], draft: { type: 'A' } })).toEqual({ sessions: [] });
  expect(M.same('protokoll', M.clean('protokoll', { ...base, days: { ...days, '2026-01-20': {} } }), base), 'a day only looked at is no change').toBe(true);
});
