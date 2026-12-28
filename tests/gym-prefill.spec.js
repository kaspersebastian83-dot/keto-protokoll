// Weights in Training: taken from the last session, and typed once per exercise. All data here is synthetic.
const { test, expect } = require('@playwright/test');

const session = goblet => ({ sessions: [{ id: 1, date: '2026-01-06T10:00:00.000Z', type: 'A', mins: 40, entries: { goblet } }], draft: null });
const weights = page => page.locator('input[data-ex="goblet"][data-k="w"]').evaluateAll(els => els.map(e => e.value));
const weight = (page, i) => page.locator(`#set-goblet-${i} input[data-k="w"]`);
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('gymlog.v1')));

async function start(page, data) {
  await page.goto('/gym/index.html');
  if (data) {
    await page.evaluate(d => localStorage.setItem('gymlog.v1', JSON.stringify(d)), data);
    await page.reload();
  }
  await page.locator('[data-act="start"][data-type="A"]').click();
}

test('a weight typed once fills the exercise and is there again next session', async ({ page }) => {
  await start(page);
  await weight(page, 0).pressSequentially('22.5');
  expect(await weights(page)).toEqual(['22.5', '22.5', '22.5']);
  for (const i of [0, 1, 2]) await page.locator(`#set-goblet-${i} .chk`).click();
  await page.locator('[data-act="finish"]').click();
  expect((await stored(page)).sessions[0].entries.goblet.map(s => s.w)).toEqual([22.5, 22.5, 22.5]);
  await page.locator('[data-t="today"]').click();
  await page.locator('[data-act="start"][data-type="A"]').click();
  expect(await weights(page)).toEqual(['22.5', '22.5', '22.5']);
});

test('a changed weight moves on to later open sets with the same weight only', async ({ page }) => {
  await start(page, session([{ w: 20, r: 10 }, { w: 20, r: 10 }, { w: 25, r: 8 }]));
  expect(await weights(page)).toEqual(['20', '20', '25']);
  // Passing through 2 and 25 while typing must not catch the third set.
  await weight(page, 0).press('End');
  await weight(page, 0).press('Backspace');
  await weight(page, 0).pressSequentially('5');
  await weight(page, 0).press('Backspace');
  await weight(page, 0).pressSequentially('2');
  expect(await weights(page)).toEqual(['22', '22', '25']);
  expect((await stored(page)).draft.entries.goblet.map(s => s.w)).toEqual(['22', '22', 25]);
});

test('ticked and earlier sets keep their weight', async ({ page }) => {
  await start(page, session([{ w: 20, r: 10 }, { w: 20, r: 10 }, { w: 20, r: 10 }]));
  await page.locator('#set-goblet-2 .chk').click();
  await weight(page, 1).fill('30');
  expect(await weights(page)).toEqual(['20', '30', '20']);
});

test('a set saved without a weight takes the weight of its neighbour', async ({ page }) => {
  await start(page, session([{ w: 0, r: 10 }, { w: 20, r: 10 }, { w: 0, r: 9 }]));
  expect(await weights(page)).toEqual(['20', '20', '20']);
});

test('an exercise saved without any weight starts empty, not at 0', async ({ page }) => {
  await start(page, session([{ w: 0, r: 10 }, { w: 0, r: 10 }]));
  expect(await weights(page)).toEqual(['', '', '']);
});
