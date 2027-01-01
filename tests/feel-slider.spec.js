const { test, expect } = require('@playwright/test');
const { gotoApp, seed, blankState, today, addDays } = require('./helpers');

const stored = (page, f) => page.evaluate(([k, f]) => (JSON.parse(localStorage.getItem(k)).days[today()] || {})[f], ['ketoProtokoll_v1', f]);
async function railX(page, f, step) { // x of step 1..5 on the rail
  await page.locator(`[data-feel="${f}"]`).scrollIntoViewIfNeeded();
  const r = await page.locator(`[data-feel="${f}"] .feel-rail`).boundingBox();
  return { x: r.x + r.width * (step - 1) / 4, y: r.y + r.height / 2 };
}

test.describe('Energy and hunger as a colour bar', () => {
  test('starts empty, a tap sets the nearest step and stores a whole number', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const en = page.locator('[data-feel="en"]');
    await expect(en).toHaveAttribute('role', 'slider');
    await expect(en).toHaveAttribute('aria-valuetext', 'nicht erfasst');
    await expect(en).toHaveClass(/empty/);
    await expect(en.locator('.feel-empty')).toBeVisible();
    const p = await railX(page, 'en', 4);
    await page.mouse.click(p.x + 6, p.y); // slightly off: snaps to 4
    await expect(en).toHaveAttribute('aria-valuenow', '4');
    await expect(en.locator('.feel-thumb')).toHaveText('4');
    expect(await stored(page, 'en')).toBe(4);
    await expect(page.locator('[data-feel-clear="en"]')).toBeVisible();
  });

  test('dragging follows the finger and saves once, on release', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const a = await railX(page, 'hu', 1), b = await railX(page, 'hu', 5), mid = await railX(page, 'hu', 3);
    const before = await page.locator('[data-feel="hu"] .feel-rail').boundingBox();
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    const during = await page.locator('[data-feel="hu"] .feel-rail').boundingBox();
    expect(during.width).toBe(before.width); // the bar does not change width once a value appears
    await page.mouse.move(mid.x, mid.y, { steps: 4 });
    await expect(page.locator('[data-feel="hu"]')).toHaveAttribute('aria-valuenow', '3');
    expect(await stored(page, 'hu')).toBeUndefined(); // not saved while dragging
    await page.mouse.move(b.x + 40, b.y, { steps: 4 }); // beyond the end: clamps to 5
    await page.mouse.up();
    await expect(page.locator('[data-feel="hu"]')).toHaveAttribute('aria-valuenow', '5');
    expect(await stored(page, 'hu')).toBe(5);
    expect(await page.evaluate(() => S.days[today()].hu)).toBe(5);
  });

  test('a cancelled touch (page scroll) keeps the previous value', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ days: { [today()]: { en: 2 } } }));
    const en = page.locator('[data-feel="en"]');
    await expect(en).toHaveAttribute('aria-valuenow', '2');
    const p = await railX(page, 'en', 5);
    await en.evaluate((el, x) => {
      const opts = { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: 0, isPrimary: true };
      el.dispatchEvent(new PointerEvent('pointerdown', opts));
      el.dispatchEvent(new PointerEvent('pointercancel', opts));
    }, p.x);
    await expect(en).toHaveAttribute('aria-valuenow', '2');
    expect(await stored(page, 'en')).toBe(2);
  });

  test('keyboard and the clear button work, and the colour runs toward the better end', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState());
    const en = page.locator('[data-feel="en"]');
    await en.focus();
    await page.keyboard.press('ArrowRight');
    await expect(en).toHaveAttribute('aria-valuenow', '1');
    await page.keyboard.press('End');
    await expect(en).toHaveAttribute('aria-valuetext', '5 von 5');
    await page.keyboard.press('ArrowLeft');
    expect(await stored(page, 'en')).toBe(4);
    await page.click('[data-feel-clear="en"]');
    await expect(en).toHaveAttribute('aria-valuetext', 'nicht erfasst');
    expect(await stored(page, 'en')).toBeUndefined();
    await expect(page.locator('[data-feel-clear="en"]')).toBeHidden();
    await expect(en).toBeFocused();
    // Energy: more is better (green on the right). Hunger: less is better (green on the left).
    await expect(en).toHaveClass(/better-high/);
    await expect(page.locator('[data-feel="hu"]')).toHaveClass(/better-low/);
  });

  test('a "Seit Start" tile for energy updates when the bar changes, and focus stays on the bar', async ({ page }) => {
    await gotoApp(page);
    const days = {}; for (let i = 1; i <= 3; i++) days[addDays(today(), -i)] = { en: 2 };
    await seed(page, blankState({ settings: { ...blankState().settings, start: addDays(today(), -3) }, days }));
    await page.evaluate(() => { ui.trends = ['en']; saveUi(); renderDay(); });
    const tile = page.locator('#todayTrends .tt-tile').first();
    await expect(tile.locator('.tt-value')).toHaveText('2 (Skala 1–5)');
    const en = page.locator('[data-feel="en"]');
    await en.focus();
    await page.keyboard.press('End');
    await expect(tile.locator('.tt-value')).toHaveText('5 (Skala 1–5)');
    await expect(en).toBeFocused();
    await page.click('[data-feel-clear="en"]');
    await expect(tile.locator('.tt-value')).toHaveText('2 (Skala 1–5)'); // back to the latest stored value
  });

  test('stored values from the old buttons show up unchanged and other views keep working', async ({ page }) => {
    await gotoApp(page);
    await seed(page, blankState({ days: { [today()]: { en: 3, hu: 1 } } }));
    await expect(page.locator('[data-feel="en"]')).toHaveAttribute('aria-valuenow', '3');
    await expect(page.locator('[data-feel="hu"] .feel-thumb')).toHaveText('1');
    expect(await page.locator('[data-feel="en"] .feel-thumb').evaluate(el => el.style.left)).toBe('50%');
    // The colour layer is clipped at the thumb centre: half of the rail remains uncoloured.
    expect(await page.locator('[data-feel="en"] .feel-color').evaluate(el => el.style.clipPath)).toBe('inset(0px calc(50% + 0px) 0px 0px)');
  });
});
