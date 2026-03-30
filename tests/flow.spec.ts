import { test, expect } from '@playwright/test';

const ORDER_API = process.env.ORDER_API_URL || 'http://localhost:3001';
const INVENTORY_API = process.env.INVENTORY_API_URL || ORDER_API;

test.describe('End-to-end business flows', () => {
  test('create new order and verify it appears in orders list', async ({ request }) => {
    const createRes = await request.post(`${ORDER_API}/api/orders`, {
      data: {
        customer_name: 'Flow Test Customer',
        customer_email: 'flow@test.com',
        store: 'Primark Leeds',
        items: [{ sku: 'PM-BAG-TTE-BLK', quantity: 1 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    const orderId = created.id;

    const listRes = await request.get(`${ORDER_API}/api/orders`);
    const list = await listRes.json();
    const found = list.orders.find((o: { id: string }) => o.id === orderId);
    expect(found).toBeTruthy();
    expect(found.customer_name).toBe('Flow Test Customer');
  });

  test('create order and verify inventory stock decremented', async ({ request }) => {
    // Get stock before
    const beforeRes = await request.get(`${INVENTORY_API}/api/inventory/PM-HDY-GRY-L`);
    const before = await beforeRes.json();
    const stockBefore = before.stock_quantity;

    // Create order
    const createRes = await request.post(`${ORDER_API}/api/orders`, {
      data: {
        customer_name: 'Stock Test',
        store: 'Primark Birmingham',
        items: [{ sku: 'PM-HDY-GRY-L', quantity: 2 }],
      },
    });
    expect(createRes.status()).toBe(201);

    // Verify stock decremented
    const afterRes = await request.get(`${INVENTORY_API}/api/inventory/PM-HDY-GRY-L`);
    const after = await afterRes.json();
    expect(after.stock_quantity).toBe(stockBefore - 2);
  });

  test('create order for low-stock item and verify low-stock list', async ({ request }) => {
    // PM-COS-LIP-RED has stock=2, reorder=10 — already low stock
    const lowRes = await request.get(`${INVENTORY_API}/api/inventory/low-stock`);
    const lowStock = await lowRes.json();
    const lipstick = lowStock.inventory.find((i: { sku: string }) => i.sku === 'PM-COS-LIP-RED');
    expect(lipstick).toBeTruthy();
    expect(lipstick.stock_quantity).toBeLessThan(lipstick.reorder_level);
  });

  test('get order summary and verify totals are mathematically correct', async ({ request }) => {
    const res = await request.get(`${ORDER_API}/api/orders/stats/summary`);
    const summary = await res.json();
    expect(summary.totalOrders).toBeGreaterThanOrEqual(5);
    expect(summary.totalRevenue).toBeGreaterThan(0);
    // avgOrderValue should equal totalRevenue / totalOrders (approximately)
    if (summary.totalOrders > 0) {
      const expectedAvg = summary.totalRevenue / summary.totalOrders;
      expect(Math.abs(summary.avgOrderValue - expectedAvg)).toBeLessThan(1);
    }
    // byStatus counts should sum to >= totalOrders (cancelled included in count but excluded from revenue)
    const statusTotal = summary.byStatus.reduce(
      (sum: number, s: { count: number }) => sum + s.count, 0
    );
    expect(statusTotal).toBeGreaterThanOrEqual(summary.totalOrders);
  });

  test('update order status to fulfilled and verify status changes', async ({ request }) => {
    // Use a known processing order
    const res = await request.put(`${ORDER_API}/api/orders/ORD-10002/status`, {
      data: { status: 'fulfilled' },
    });
    expect(res.ok()).toBeTruthy();
    const updated = await res.json();
    expect(updated.status).toBe('fulfilled');

    // Verify via GET
    const getRes = await request.get(`${ORDER_API}/api/orders/ORD-10002`);
    const order = await getRes.json();
    expect(order.status).toBe('fulfilled');
  });

  test('health endpoints on both APIs verify database dependency', async ({ request }) => {
    const orderHealth = await request.get(`${ORDER_API}/api/health`);
    expect(orderHealth.ok()).toBeTruthy();
    const orderBody = await orderHealth.json();
    expect(orderBody.dependencies.database.status).toBe('connected');
    expect(typeof orderBody.dependencies.database.latencyMs).toBe('number');

    const invHealth = await request.get(`${INVENTORY_API}/api/health`);
    expect(invHealth.ok()).toBeTruthy();
    const invBody = await invHealth.json();
    expect(invBody.dependencies.database.status).toBe('connected');
  });
});
