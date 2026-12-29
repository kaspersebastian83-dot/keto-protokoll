// The liquid glass look (1.25.0): the lens in the bar, dragging it, and solid surfaces for people who need them.
const { test, expect } = require('@playwright/test');
const { gotoApp } = require('./helpers');

// How far the lens is from the middle of an entry in the bar.
const offBy = (page, name) => page.evaluate(n => {
  const mid = el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
  const item = [...document.querySelectorAll('nav.bar>a,nav.bar>button')].find(el => el.textContent.trim() === n);
  return Math.abs(mid(document.querySelector('nav.bar>.lens')) - mid(item));
}, name);
const middle = async locator => { const b = await locator.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function drag(page, from, to) {
  const bar = page.locator('nav.bar'), item = name => bar.locator(':scope>a,:scope>button').filter({ hasText: name });
  const a = await middle(item(from)), b = await middle(item(to));
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 6 }); await page.mouse.up();
}

test.beforeEach(({ page }) => page.setViewportSize({ width: 390, height: 844 }));

test('the lens lies over the open part, on every page and after a change of width', async ({ page }) => {
  for (const [url, name] of [['/index.html', 'Heute'], ['/essen/index.html', 'Essen'], ['/gym/index.html', 'Training'], ['/mahlzeit/index.html', 'Mehr']]) {
    await page.goto(url);
    await expect.poll(() => offBy(page, name), { message: name }).toBeLessThan(1.5);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(() => offBy(page, 'Mehr')).toBeLessThan(1.5);
});

test('the lens is decoration: no extra names, links or stored health data', async ({ page }) => {
  await gotoApp(page);
  await expect(page.locator('nav.bar .lens')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('nav.bar .lens')).toHaveText('');
  expect(await page.evaluate(() => Object.entries(sessionStorage))).toEqual([['leiste', '0']]);
});

test('dragging the lens opens the part it is dropped on', async ({ page }) => {
  await gotoApp(page);
  await drag(page, 'Heute', 'Verlauf');
  await expect(page.locator('nav.bar [aria-current="page"]')).toHaveText('Verlauf');
  await expect(page.locator('#v-trend')).toBeVisible();
  await expect.poll(() => offBy(page, 'Verlauf')).toBeLessThan(1.5);
  await drag(page, 'Verlauf', 'Mehr');
  await expect(page.locator('#moreMenu')).toBeVisible();
  await expect.poll(() => offBy(page, 'Verlauf')).toBeLessThan(1.5); // the menu is open, the part is still Verlauf
  await page.keyboard.press('Escape');
  await drag(page, 'Verlauf', 'Essen');
  await expect(page).toHaveURL(/essen\/index\.html$/);
});

test('a drag that returns to the open part changes nothing, and the next tap works', async ({ page }) => {
  await gotoApp(page);
  const [x, y] = await middle(page.locator('nav.bar [data-part="heute"]'));
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y, { steps: 4 }); await page.mouse.move(x, y, { steps: 4 }); await page.mouse.up();
  await expect(page.locator('nav.bar [aria-current="page"]')).toHaveText('Heute');
  await expect.poll(() => offBy(page, 'Heute')).toBeLessThan(1.5);
  await page.locator('nav.bar [data-tab="trend"]').click();
  await expect(page.locator('nav.bar [aria-current="page"]')).toHaveText('Verlauf');
});

test('the lens of the tabs follows the selected tab', async ({ page }) => {
  await page.goto('/essen/index.html');
  for (const name of ['Rezepte', 'Einkauf']) {
    const tab = page.getByRole('tab', { name });
    await tab.click();
    await expect.poll(() => tab.evaluate(el => {
      const cs = getComputedStyle(el.parentElement, '::after');
      return Math.abs(new DOMMatrix(cs.transform).e - el.offsetLeft) + Math.abs(parseFloat(cs.width) - el.offsetWidth);
    })).toBeLessThan(1.5);
  }
});

test('glass turns into solid surfaces when more contrast is wanted', async ({ page }) => {
  await gotoApp(page);
  const pane = () => page.evaluate(() => { const cs = getComputedStyle(document.querySelector('nav.bar'), '::before'); return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter }; });
  expect((await pane()).blur).toContain('blur');
  await page.emulateMedia({ contrast: 'more' });
  expect(await pane()).toEqual({ bg: 'rgb(255, 255, 255)', blur: 'none' });
});
