import { test, expect } from '@playwright/test';

const ORDER_API = process.env.ORDER_API_URL || 'http://localhost:3001';
const INVENTORY_API = process.env.INVENTORY_API_URL || ORDER_API;

test.describe('Order API', () => {
  test('health endpoint returns healthy with database connected', async ({ request }) => {
    const res = await request.get(`${ORDER_API}/api/health`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.service).toBe('order-api');
    expect(body.dependencies.database.status).toBe('connected');
  });

  test('GET /api/orders returns array with 5+ seeded orders', async ({ request }) => {
    const res = await request.get(`${ORDER_API}/api/orders`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.orders.length).toBeGreaterThanOrEqual(5);
    expect(body.total).toBeGreaterThanOrEqual(5);
  });

  test('GET /api/orders?status=fulfilled returns only fulfilled orders', async ({ request }) => {
    const res = await request.get(`${ORDER_API}/api/orders?status=fulfilled`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.orders.length).toBeGreaterThanOrEqual(1);
    for (const order of body.orders) {
      expect(order.status).toBe('fulfilled');
    }
  });

  test('GET /api/orders/ORD-10001 returns order with items array', async ({ request }) => {
    const res = await request.get(`${ORDER_API}/api/orders/ORD-10001`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.id).toBe('ORD-10001');
    expect(body.customer_name).toBe('Sarah Mitchell');
    expect(Array.isArray(body.items)).toBeTruthy();
    expect(body.items.length).toBeGreaterThanOrEqual(1);
  });

  test('POST /api/orders creates order and returns 201 with generated ID', async ({ request }) => {
    const res = await request.post(`${ORDER_API}/api/orders`, {
      data: {
        customer_name: 'Test Customer',
        customer_email: 'test@example.com',
        store: 'Primark Birmingham',
        items: [
          { sku: 'PM-SCK-MIX-5', quantity: 1 },
        ],
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.id).toMatch(/^ORD-\d+$/);
    expect(body.customer_name).toBe('Test Customer');
    expect(body.total_amount).toBeGreaterThan(0);
  });

  test('GET /api/orders/stats/summary returns totalOrders and totalRevenue', async ({ request }) => {
    const res = await request.get(`${ORDER_API}/api/orders/stats/summary`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(typeof body.totalOrders).toBe('number');
    expect(typeof body.totalRevenue).toBe('number');
    expect(body.totalOrders).toBeGreaterThanOrEqual(5);
    expect(body.totalRevenue).toBeGreaterThan(0);
    expect(Array.isArray(body.byStatus)).toBeTruthy();
  });
});

test.describe('Inventory API', () => {
  test('health endpoint returns healthy', async ({ request }) => {
    const res = await request.get(`${INVENTORY_API}/api/health`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.dependencies.database.status).toBe('connected');
  });

  test('GET /api/inventory returns 12 items', async ({ request }) => {
    const res = await request.get(`${INVENTORY_API}/api/inventory`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.inventory.length).toBe(12);
    expect(body.total).toBe(12);
  });

  test('GET /api/inventory/PM-TEE-BLK-M returns correct product', async ({ request }) => {
    const res = await request.get(`${INVENTORY_API}/api/inventory/PM-TEE-BLK-M`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.sku).toBe('PM-TEE-BLK-M');
    expect(body.product_name).toContain('Primark Essential Tee');
    expect(body.category).toBe('Tops');
    expect(Array.isArray(body.stockEvents)).toBeTruthy();
  });

  test('GET /api/inventory/low-stock returns items below reorder level', async ({ request }) => {
    const res = await request.get(`${INVENTORY_API}/api/inventory/low-stock`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.inventory.length).toBeGreaterThanOrEqual(1);
    for (const item of body.inventory) {
      expect(item.stock_quantity).toBeLessThan(item.reorder_level);
    }
  });

  test('GET /api/inventory/stats/summary returns total items and stock value', async ({ request }) => {
    const res = await request.get(`${INVENTORY_API}/api/inventory/stats/summary`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.totalItems).toBe(12);
    expect(body.totalStockValue).toBeGreaterThan(0);
    expect(typeof body.lowStockCount).toBe('number');
    expect(Array.isArray(body.categories)).toBeTruthy();
  });

  test('PUT /api/inventory/PM-TEE-BLK-M/stock updates quantity', async ({ request }) => {
    // Get current stock
    const before = await request.get(`${INVENTORY_API}/api/inventory/PM-TEE-BLK-M`);
    const beforeBody = await before.json();
    const originalQty = beforeBody.stock_quantity;

    // Update stock
    const res = await request.put(`${INVENTORY_API}/api/inventory/PM-TEE-BLK-M/stock`, {
      data: { quantity: originalQty + 10, event_type: 'restocked' },
    });
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.stock_quantity).toBe(originalQty + 10);

    // Restore original
    await request.put(`${INVENTORY_API}/api/inventory/PM-TEE-BLK-M/stock`, {
      data: { quantity: originalQty, event_type: 'stock_adjusted' },
    });
  });
});
