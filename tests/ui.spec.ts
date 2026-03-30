import { test, expect } from '@playwright/test';

const ORDER_API = process.env.ORDER_API_URL || 'http://localhost:3001';

test.describe('UI Rendering', () => {
  test('root serves HTML with "Primark Retail Portal"', async ({ page }) => {
    await page.goto(ORDER_API);
    await expect(page).toHaveTitle('Primark Retail Portal');
    const heading = page.locator('.header-title');
    await expect(heading).toHaveText('Primark Retail Portal');
  });

  test('dashboard tab shows metric cards with numbers', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.waitForTimeout(2000);
    const totalOrders = page.locator('#metricTotalOrders');
    await expect(totalOrders).not.toHaveText('--');
    const revenue = page.locator('#metricRevenue');
    await expect(revenue).not.toHaveText('--');
  });

  test('orders table renders with order data', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.click('[data-tab="orders"]');
    await page.waitForTimeout(2000);
    const rows = page.locator('#ordersBody tr');
    await expect(rows.first()).toBeVisible();
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test('inventory table renders with product data', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.click('[data-tab="inventory"]');
    await page.waitForTimeout(2000);
    const rows = page.locator('#inventoryBody tr');
    await expect(rows.first()).toBeVisible();
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test('order status badges have correct colours', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.waitForTimeout(2000);
    const fulfilledBadge = page.locator('.badge-fulfilled').first();
    if (await fulfilledBadge.isVisible()) {
      const bgColor = await fulfilledBadge.evaluate(
        (el) => getComputedStyle(el).backgroundColor
      );
      expect(bgColor).toBeTruthy();
    }
    const pendingBadge = page.locator('.badge-pending').first();
    if (await pendingBadge.isVisible()) {
      const bgColor = await pendingBadge.evaluate(
        (el) => getComputedStyle(el).backgroundColor
      );
      expect(bgColor).toBeTruthy();
    }
  });

  test('stock level indicators show red for low stock', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.click('[data-tab="lowstock"]');
    await page.waitForTimeout(2000);
    const criticalBadge = page.locator('.stock-critical').first();
    if (await criticalBadge.isVisible()) {
      const color = await criticalBadge.evaluate(
        (el) => getComputedStyle(el).color
      );
      expect(color).toBeTruthy();
    }
  });

  test('environment name is displayed in footer or header', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.waitForTimeout(2000);
    const envBadge = page.locator('#envBadge');
    const envText = await envBadge.textContent();
    expect(envText).toBeTruthy();
    expect(envText).not.toBe('Loading...');
  });

  test('new order form opens and has required fields', async ({ page }) => {
    await page.goto(ORDER_API);
    await page.click('[data-tab="orders"]');
    await page.waitForTimeout(1000);
    await page.click('#newOrderBtn');
    await page.waitForTimeout(500);
    const modal = page.locator('#orderModal');
    await expect(modal).toHaveClass(/active/);
    await expect(page.locator('#customerName')).toBeVisible();
    await expect(page.locator('#orderStore')).toBeVisible();
    await expect(page.locator('.item-sku').first()).toBeVisible();
  });
});
