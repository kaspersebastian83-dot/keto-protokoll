// Scale and blood pressure monitor in the morning check (geraete.js). All values are synthetic.
const { test, expect } = require('@playwright/test');
const { gotoApp, blankState, seed, today, addDays } = require('./helpers');

const base = blankState().settings;
const day = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ketoProtokoll_v1')).days[today()] || {});
// Two weeks of values up to yesterday; only the listed measurements are still open today.
function state(open, last = { w: 80, sys: 126, dia: 81, p: 66 }) {
  const days = {};
  for (let i = 1; i <= 14; i++) days[addDays(today(), -i)] = { ...last };
  const done = { w: 80, g: 90, k: 1, p: 60, sys1: 120, dia1: 80, sys2: 120, dia2: 80, sys: 120, dia: 80 };
  for (const id of open) for (const f of id === 'bp' ? ['sys1', 'dia1', 'sys2', 'dia2', 'sys', 'dia'] : [id]) delete done[f];
  days[today()] = done;
  return blankState({ days, settings: { ...base, start: addDays(today(), -14) } });
}
async function open(page, ...ids) {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // the devices rest at once, without swinging in
  await gotoApp(page);
  await seed(page, state(ids));
  await page.locator('#morningCheckOpen, #nextAct button').first().click();
  await expect(page.locator('#morningCheck')).toBeVisible();
}
const lcd = (page) => page.evaluate(() => {
  const L = { '012345': 0, 12: 1, '01346': 2, '01236': 3, 1256: 4, '02356': 5, '023456': 6, '012': 7, '0123456': 8, '012356': 9, 6: '-', '': '' };
  return [...document.querySelector('.g-rows').children].map(g => [...g.querySelector('g').children].map(d => L[[...d.children].map((p, i) => p.classList.contains('on') ? i : '').join('')] ?? '?').join(''));
});
// Drags along the dial, degrees to the right of the needle.
async function turn(page, from, to) {
  const r = await page.locator('.geraet').boundingBox(), k = r.width / 360;
  const at = a => [r.x + (180 + 125 * Math.sin(a * Math.PI / 180)) * k, r.y + (190 - 125 * Math.cos(a * Math.PI / 180)) * k];
  await page.mouse.move(...at(from));
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(...at(from + (to - from) * i / 8));
  await page.waitForTimeout(120); // hold still, so that it does not spin on
  await page.mouse.up();
}

test('the scale rests on the last weight; turning the dial changes the value and the button names it', async ({ page }) => {
  await open(page, 'w');
  await expect(page.locator('#mc_w')).toHaveValue('80,0');
  await expect(page.locator('#mcSay')).toContainText('Zuletzt 80 kg.');
  await expect(page.locator('.g-day').first()).toBeAttached();
  await turn(page, 0, 24); // one kilo is 24 degrees; to the right means less
  await expect(page.locator('#mc_w')).toHaveValue('79,0');
  await expect(page.locator('#mcSay')).toHaveText('1 kg weniger als gestern');
  await expect(page.locator('#mcNext')).toHaveText('79 kg eintragen');
  expect((await day(page)).w).toBeUndefined(); // nothing is stored before the button
  await page.click('.g-pad.more');
  await page.locator('.g-dial').press('ArrowRight');
  await expect(page.locator('#mc_w')).toHaveValue('79,2');
  await page.click('#mcNext');
  expect((await day(page)).w).toBe(79.2);
  await expect(page.locator('#mcSay')).toContainText('7-Tage-Mittel 79,9 kg');
  await expect(page.locator('.mc-week .in')).toHaveCount(7);
});

test('a saved weight can be corrected right there and counts as one measurement', async ({ page }) => {
  await open(page, 'w');
  await page.click('.g-pad.less');
  await page.click('#mcNext');
  expect((await day(page)).w).toBe(79.9);
  await page.click('.g-pad.less');
  await expect(page.locator('#mcNext')).toHaveText('79,8 kg eintragen');
  await page.click('#mcNext');
  expect((await day(page)).w).toBe(79.8);
  await page.click('#mcClose');
  await expect(page.locator('#status')).toHaveText('1 Messung gespeichert');
});

test('typing on the scale keeps every digit and moves the dial', async ({ page }) => {
  await open(page, 'w');
  await page.keyboard.type('81,25'); // digits go to the field without tapping it first
  await expect(page.locator('#mc_w')).toHaveValue('81,25');
  await expect(page.locator('.g-dial')).toHaveAttribute('aria-valuetext', /^81,[23]/);
  await page.keyboard.press('Enter');
  expect((await day(page)).w).toBe(81.25);
});

test('the scale without an earlier weight stays empty and saves nothing by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoApp(page);
  await seed(page, blankState());
  await page.click('#morningCheckOpen');
  await expect(page.locator('#mc_w')).toHaveValue('');
  await expect(page.locator('#mcNext')).toHaveText('Weiter');
  await page.click('#mcNext');
  await expect(page.locator('#mcTitle')).toHaveText('Blutzucker');
  expect(await day(page)).toEqual({});
});

test('the monitor shows the last values, moves by keys and swipes, and stores both readings with the pulse', async ({ page }) => {
  await open(page, 'bp', 'p');
  await expect(page.locator('#mcStep')).toHaveText('Schritt 1 von 2');
  expect(await lcd(page)).toEqual(['126', '81', '66']);
  await page.getByRole('button', { name: 'Systolisch 1 weniger' }).click();
  const r = await page.locator('.g-swipe').nth(1).boundingBox();
  await page.mouse.move(r.x + 40, r.y + 20);
  await page.mouse.down();
  await page.mouse.move(r.x + 40, r.y + 30); // picks the number up
  await page.mouse.move(r.x + 40, r.y + 46, { steps: 4 }); // 8 pixels are 1 mmHg
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Puls 1 mehr' }).click();
  await expect(page.locator('#mcNext')).toHaveText('125/79, Puls 67 eintragen');
  expect(await lcd(page)).toEqual(['125', '79', '67']);
  await page.click('#mcNext');
  expect(await day(page)).toMatchObject({ sys1: 125, dia1: 79, p: 67 });
  await expect(page.locator('#mcNext')).toHaveText('2. Messung jetzt');
  await expect(page.locator('.g-key').first()).toBeDisabled();
  await page.click('#mcNext');
  await expect(page.locator('#mcSay')).toContainText('1. Messung 125/79, Puls 67');
  await page.locator('.g-swipe').first().click();
  await page.keyboard.type('1217562'); // each complete number leads to the next one
  await expect(page.locator('#mcNext')).toHaveText('121/75, Puls 62 eintragen');
  await page.click('#mcNext');
  expect(await day(page)).toMatchObject({ sys1: 125, dia1: 79, sys2: 121, dia2: 75, sys: 123, dia: 77, p: 62 });
  expect(await lcd(page)).toEqual(['123', '77', '62']);
  await expect(page.locator('#mcSay')).toContainText('aus 125/79 und 121/75');
});

test('values the monitor only suggests need a second confirmation', async ({ page }) => {
  await open(page, 'bp');
  await expect(page.locator('#mc_p')).toHaveCount(0); // the pulse is already there, so it is not asked again
  await page.click('#mcNext');
  await expect(page.locator('#mcWarn')).toHaveText('Noch vom letzten Mal: Systolisch und Diastolisch. Nochmal bestätigen übernimmt den Wert.');
  expect((await day(page)).sys1).toBeUndefined();
  await page.click('#mcNext');
  expect(await day(page)).toMatchObject({ sys1: 126, dia1: 81, p: 60 });
});

test('a pulse left over from yesterday is named before it is stored', async ({ page }) => {
  await open(page, 'bp', 'p');
  await page.locator('.g-swipe').first().click();
  await page.keyboard.type('12479');
  await page.click('#mcNext');
  await expect(page.locator('#mcWarn')).toHaveText('Noch vom letzten Mal: Puls. Nochmal bestätigen übernimmt den Wert.');
  await expect(page.locator('.g-rows .hint')).toHaveCount(1);
  expect((await day(page)).p).toBeUndefined();
  await page.locator('.g-swipe').nth(2).click();
  await page.keyboard.type('64');
  await page.click('#mcNext');
  expect(await day(page)).toMatchObject({ sys1: 124, dia1: 79, p: 64 });
});

test('pressing the button keeps its text node, so that Safari does not lose the tap', async ({ page }) => {
  await open(page, 'bp', 'p');
  await page.locator('.g-swipe').first().click();
  await page.keyboard.type('12479'); // the pulse field is open now and still empty
  await expect(page.locator('#mcNext')).toHaveText('124/79 eintragen');
  await page.evaluate(() => { window.label = document.querySelector('#mcNext').firstChild; });
  await page.locator('#mcNext').hover();
  await page.mouse.down(); // the field loses the focus and shows the old pulse again
  await expect(page.locator('#mcNext')).toHaveText('124/79, Puls 66 eintragen');
  expect(await page.evaluate(() => window.label === document.querySelector('#mcNext').firstChild)).toBe(true);
  await page.mouse.up();
  await expect(page.locator('#mcWarn')).toContainText('Puls');
});

test('an implausible reading typed on the monitor is kept after one confirmation', async ({ page }) => {
  await open(page, 'bp');
  await page.locator('.g-swipe').first().click();
  await page.keyboard.type('7081');
  await page.click('#mcNext');
  await expect(page.locator('#mcWarn')).toContainText('Tippfehler?');
  await page.click('#mcNext');
  expect(await day(page)).toMatchObject({ sys1: 70, dia1: 81 });
});

test('the minute between the readings counts down and leads to the second one', async ({ page }) => {
  await page.clock.install();
  await open(page, 'bp');
  await page.locator('.g-key').first().click();
  await page.locator('.g-key').nth(2).click();
  await page.click('#mcNext');
  await expect(page.locator('.g-title')).toHaveText('Pause');
  expect((await lcd(page))[1]).toMatch(/^(60|59)$/);
  await page.clock.fastForward(61000);
  await expect(page.locator('#mcTitle')).toHaveText('Blutdruck · 2. Messung');
  await expect(page.locator('.g-title')).toHaveText('2. Messung');
});

test('the sound is a choice of this device and never part of the health data', async ({ page }) => {
  await open(page, 'w');
  await expect(page.locator('#mcSound')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#mcSound');
  await page.reload();
  await page.locator('#morningCheckOpen, #nextAct button').first().click();
  await expect(page.locator('#mcSound')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('ketoProtokoll_v1'))).not.toContain('"ton"');
});

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' }); // its cache would still deliver the file
  test('without geraete.js the morning check falls back to plain fields', async ({ page }) => {
    await page.context().route('**/geraete.js', r => r.abort());
    await open(page, 'w', 'bp', 'p');
    await expect(page.locator('#mcStep')).toHaveText('Schritt 1 von 4');
    await page.fill('#mc_w', '79');
    await page.click('#mcNext');
    await page.fill('#mc_sys1', '120');
    await page.fill('#mc_dia1', '80');
    await page.click('#mcNext');
    expect(await day(page)).toMatchObject({ w: 79, sys1: 120, dia1: 80 });
  });
});

test('on a small phone the device and its button fit without scrolling', async ({ page }) => {
  for (const size of [{ width: 390, height: 664 }, { width: 375, height: 600 }]) {
    await page.setViewportSize(size);
    await open(page, 'w', 'bp', 'p');
    const fits = () => page.evaluate(() => { const d = document.querySelector('#morningCheck'); return document.querySelector('#mcNext').getBoundingClientRect().bottom <= innerHeight && d.scrollWidth <= d.clientWidth; });
    expect(await fits()).toBe(true);
    await page.click('#mcSkip');
    expect(await fits()).toBe(true);
    await page.keyboard.press('Escape');
  }
});

test('a dial still spinning stores exactly the weight the button names', async ({ page }) => {
  await gotoApp(page); // with motion
  await seed(page, state(['w']));
  await page.locator('#morningCheckOpen, #nextAct button').first().click();
  const r = await page.locator('.geraet').boundingBox(), k = r.width / 360;
  const flick = async () => {
    await page.mouse.move(r.x + 160 * k, r.y + 90 * k);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) { await page.mouse.move(r.x + (160 + i * 6) * k, r.y + 90 * k); await page.waitForTimeout(10); }
    await page.mouse.up();
  };
  await flick();
  const atRelease = await page.locator('#mc_w').inputValue();
  await expect.poll(() => page.locator('#mc_w').inputValue()).not.toBe(atRelease); // it spins on
  // Tapped in the middle of the spin: button text and stored value are read in one go.
  const [named, saved] = await page.evaluate(() => {
    const text = document.querySelector('#mcNext').textContent;
    document.querySelector('#mcNext').click();
    return [text, S.days[today()].w];
  });
  expect(named).toBe(`${String(saved).replace('.', ',')} kg eintragen`);
  // Left alone, the button follows until the dial rests.
  await flick();
  await page.waitForTimeout(2500);
  expect(await page.locator('#mcNext').textContent()).toBe(`${(await page.locator('#mc_w').inputValue()).replace(/,0$/, '')} kg eintragen`);
});

test('a very high pressure can be typed in full and moved on from there', async ({ page }) => {
  await open(page, 'bp');
  await page.locator('.g-swipe').first().click();
  await page.keyboard.type('260110');
  await expect(page.locator('#mcNext')).toHaveText('260/110 eintragen');
  await page.getByRole('button', { name: 'Systolisch 1 mehr' }).click();
  await expect(page.locator('#mcNext')).toHaveText('261/110 eintragen');
  await page.click('#mcNext');
  await expect(page.locator('#mcWarn')).toContainText('Ungewöhnlicher Wert');
  await page.click('#mcNext');
  expect(await day(page)).toMatchObject({ sys1: 261, dia1: 110 });
});
